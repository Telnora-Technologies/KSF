package usecase

// Conversation memory, without AI: the Assistant keeps the last few things the Admin was talking
// about (the operation, the person, the team, the period, and the last look-up) for a short while,
// so "and traffic only?", "what about yesterday?", "ask them for a routine check" or "reset his
// password" work without repeating the operation or the name.
//
// It is kept on the server, in memory, per Admin, and forgotten after 30 minutes or when the
// Assistant is opened afresh. Nothing about it is written to the database. It only ever FILLS an
// answer that is still missing; the answer goes through the same checks as a typed one, an action
// still shows its full summary, and it still waits for Yes.

import (
	"strings"
	"sync"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

const (
	memoryTTL      = 30 * time.Minute
	memoryMaxUsers = 500
)

type convoMemory struct {
	updated          time.Time
	operation        string
	person           string
	role             string
	period           string
	lastLookup       string
	lastLookupFields fields
}

// convoKey is whose conversation it is: the person AND the hat (the role they are acting as). Two devices of the
// same person on different hats each keep their own memory and their own banked plans, so they never wipe each
// other's, and nothing remembered under one hat is ever used under another.
type convoKey struct {
	ID  uint
	Hat string
}

func keyOf(actor userModel.Users) convoKey {
	return convoKey{ID: actor.ID, Hat: string(actor.ActingRole)}
}

var memoryStore = struct {
	sync.Mutex
	byUser map[convoKey]*convoMemory
}{byUser: map[convoKey]*convoMemory{}}

func recall(key convoKey) (convoMemory, bool) {
	memoryStore.Lock()
	defer memoryStore.Unlock()
	m, ok := memoryStore.byUser[key]
	if !ok || time.Since(m.updated) > memoryTTL {
		delete(memoryStore.byUser, key)
		return convoMemory{}, false
	}
	cp := *m
	cp.lastLookupFields = fields{}
	for k, v := range m.lastLookupFields {
		cp.lastLookupFields[k] = v
	}
	return cp, true
}

// forget clears everything remembered about a person, under every hat (memory and banked plans).
func forget(userID uint) {
	memoryStore.Lock()
	for k := range memoryStore.byUser {
		if k.ID == userID {
			delete(memoryStore.byUser, k)
		}
	}
	memoryStore.Unlock()
	planStore.Lock()
	for k := range planStore.byUser {
		if k.ID == userID {
			delete(planStore.byUser, k)
		}
	}
	planStore.Unlock()
}

// forgetFor clears the memory and the banked plans of this person under THIS hat only.
func forgetFor(actor userModel.Users) {
	key := keyOf(actor)
	memoryStore.Lock()
	delete(memoryStore.byUser, key)
	memoryStore.Unlock()
	planStore.Lock()
	delete(planStore.byUser, key)
	planStore.Unlock()
}

// remember notes what an action or look-up has settled so far. completedLookup is true when a
// look-up was just answered (its answers are kept whole, for "and traffic only?").
func remember(key convoKey, fl *flowDef, f fields, completedLookup bool) {
	if key.ID == 0 {
		return
	}
	memoryStore.Lock()
	defer memoryStore.Unlock()
	m := memoryStore.byUser[key]
	if m == nil || time.Since(m.updated) > memoryTTL {
		if len(memoryStore.byUser) >= memoryMaxUsers {
			for id, old := range memoryStore.byUser { // drop the stale ones first
				if time.Since(old.updated) > memoryTTL {
					delete(memoryStore.byUser, id)
				}
			}
			if len(memoryStore.byUser) >= memoryMaxUsers {
				return
			}
		}
		m = &convoMemory{}
		memoryStore.byUser[key] = m
	}
	m.updated = time.Now()
	set := func(dst *string, key string) {
		if v := f[key]; v != "" && v != model.Skip {
			*dst = v
		}
	}
	set(&m.operation, "operation")
	set(&m.person, "person")
	set(&m.role, "role")
	set(&m.period, "period")
	if completedLookup {
		m.lastLookup = fl.ID
		m.lastLookupFields = fields{}
		for k, v := range f {
			m.lastLookupFields[k] = v
		}
	}
}

// ---------------------------------------------------------------- using it

// referenceWords point back at something already talked about.
var referenceWords = toSet("them", "they", "those", "him", "his", "her", "hers", "he", "she", "there", "same")

func refersBack(text string) bool {
	for _, t := range strings.Fields(normalise(text)) {
		if referenceWords[t] {
			return true
		}
	}
	return false
}

// followUpFlow recognises a short follow-up to the last look-up ("and traffic only?", "yesterday",
// "what about Kemi?"): it is one only if it carries something new that look-up can use.
func followUpFlow(db *gorm.DB, mem convoMemory, text string) *flowDef {
	if mem.lastLookup == "" {
		return nil
	}
	toks := strings.Fields(normalise(text))
	if len(toks) == 0 || len(toks) > 8 {
		return nil
	}
	cand := findFlow(mem.lastLookup)
	if cand == nil || cand.Lookup == nil {
		return nil
	}
	probe := fields{}
	if u := understand(db, cand, text, probe); len(u.echo) == 0 && len(u.hints) == 0 {
		return nil
	}
	return cand
}

// fillFromMemory fills the questions the sentence left unanswered from the conversation so far,
// and reports what it filled, for the Admin to see.
func fillFromMemory(db *gorm.DB, fl *flowDef, f fields, mem convoMemory, followUp bool) []string {
	var said []string
	for _, fd := range fl.Fields {
		if _, set := f[fd.Key]; set || !applies(fd, f) {
			continue
		}
		val := ""
		if followUp && mem.lastLookup == fl.ID {
			val = mem.lastLookupFields[fd.Key]
		}
		if val == "" {
			switch fd.Key {
			case "operation":
				val = mem.operation
			case "role":
				val = mem.role
			case "period":
				val = mem.period
			case "person":
				val = mem.person
			case "name": // "where is he?": the name of the person we were talking about
				if fl.ID == "where-is" && mem.person != "" {
					val = personName(db, mem.person)
				}
			}
		}
		if val == "" {
			continue
		}
		var ok bool
		switch fd.Kind {
		case model.KindChoice, model.KindPerson, model.KindYesNo:
			ok, _, _ = apply(db, fd, f, "", val)
		default:
			ok, _, _ = apply(db, fd, f, val, "")
		}
		if ok && f[fd.Key] != model.Skip {
			said = append(said, fieldTitle(fd.Key)+": "+displayValue(db, fd, f))
		}
	}
	return said
}

// sideQuestion answers a look-up asked in the middle of another action, without touching that
// action's answers. It only answers when the question is complete in the sentence.
func sideQuestion(db *gorm.DB, actor userModel.Users, current *flowDef, text string) ([]string, bool) {
	if text == "" {
		return nil, false
	}
	sfl := matchFlow(db, actor, text)
	if sfl == nil || sfl.Lookup == nil || sfl.ID == current.ID {
		return nil, false
	}
	sf := fields{}
	understand(db, sfl, text, sf)
	for _, fd := range sfl.Fields {
		if _, set := sf[fd.Key]; !set && fd.Default != "" && applies(fd, sf) {
			sf[fd.Key] = fd.Default
		}
	}
	if pendingField(sfl, sf) != nil {
		return nil, false
	}
	res, err := sfl.Lookup(db, actor, sf)
	if err != nil {
		return nil, false
	}
	return res.Messages, true
}
