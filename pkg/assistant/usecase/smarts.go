package usecase

// Assistant smarts (still rule-based, NOT AI): corrections in the middle of a task, "go back", "start again",
// "Why?", the "I understood" chips, spoken-word clean-up, and several tasks from one sentence.
//
// Everything here works on the answers the app sends back with every message, and every answer is still
// checked by the field's own rules and by the role rule (flowDef.Who) before anything is carried out.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- spoken clean-up

var (
	fillerRe = regexp.MustCompile(`(?i)(^|\s)(um+|uh+|erm+|er|ah+|hmm+|mm+)([,.]?)(\s|$)`)
	commaRe  = regexp.MustCompile(`(?i)\s*\bcomma\b\s*`)
	colonRe  = regexp.MustCompile(`(?i)\s*\bcolon\b\s*`)
	stopRe   = regexp.MustCompile(`(?i)\s*\bfull stop\b\s*`)
	dashRe   = regexp.MustCompile(`(?i)\s+\b(dash|hyphen)\b\s+`)
	lineRe   = regexp.MustCompile(`(?i)\s*\b(new line|next line|newline)\b\s*`)
	spaceRe  = regexp.MustCompile(`\s{2,}`)
)

var unitWords = map[string]int{"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
	"ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19}
var tensWords = map[string]int{"twenty": 20, "thirty": 30, "forty": 40, "fourty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}

func isNumWord(w string) bool {
	_, u := unitWords[w]
	_, t := tensWords[w]
	return u || t || w == "hundred" || w == "thousand"
}

// spokenToDigits turns runs of number words ("twenty", "two hundred and fifty") into digits. A lone "one" is
// left alone (it is usually "one by one" or "the one"). Words inside an operation's name are never changed.
func spokenToDigits(text string, protect []string) string {
	norm := normalise(text)
	for _, p := range protect {
		if p != "" && strings.Contains(norm, p) {
			return text
		}
	}
	toks := strings.Fields(text)
	var out []string
	for i := 0; i < len(toks); {
		core, tail := splitTail(toks[i])
		lw := strings.ToLower(core)
		if !isNumWord(lw) {
			out = append(out, toks[i])
			i++
			continue
		}
		j, total, cur, words := i, 0, 0, 0
		lastTail := ""
		for j < len(toks) {
			c, t := splitTail(toks[j])
			w := strings.ToLower(c)
			if w == "and" && words > 0 && j+1 < len(toks) {
				if nc, _ := splitTail(toks[j+1]); isNumWord(strings.ToLower(nc)) {
					j++
					continue
				}
			}
			if !isNumWord(w) {
				break
			}
			switch {
			case unitWords[w] > 0 || w == "zero":
				cur += unitWords[w]
			case tensWords[w] > 0:
				cur += tensWords[w]
			case w == "hundred":
				if cur == 0 {
					cur = 1
				}
				cur *= 100
			case w == "thousand":
				if cur == 0 {
					cur = 1
				}
				total += cur * 1000
				cur = 0
			}
			words++
			lastTail = t
			j++
		}
		value := total + cur
		if words == 1 && lw == "one" {
			out = append(out, toks[i])
			i++
			continue
		}
		out = append(out, strconv.Itoa(value)+lastTail)
		i = j
		_ = tail
	}
	return strings.Join(out, " ")
}

func splitTail(tok string) (string, string) {
	end := len(tok)
	for end > 0 && strings.ContainsRune(".,;:!?", rune(tok[end-1])) {
		end--
	}
	return tok[:end], tok[end:]
}

// cleanSpoken tidies what speech-to-text (or a hurried typist) produces: filler words, spoken punctuation
// ("comma", "colon", "dash", "new line" in minutes) and number words ("twenty vests" becomes "20 vests").
func cleanSpoken(db *gorm.DB, flowID, text string) string {
	t := strings.TrimSpace(text)
	if t == "" {
		return t
	}
	for i := 0; i < 3; i++ { // runs of fillers: "um uh"
		n := fillerRe.ReplaceAllString(t, " ")
		if n == t {
			break
		}
		t = strings.TrimSpace(n)
	}
	t = commaRe.ReplaceAllString(t, ", ")
	t = colonRe.ReplaceAllString(t, ": ")
	t = stopRe.ReplaceAllString(t, ". ")
	t = dashRe.ReplaceAllString(t, " - ")
	if flowID == "sec-minutes" {
		t = lineRe.ReplaceAllString(t, " // ")
	}
	var protect []string
	var names []string
	db.Table("operations").Order("id DESC").Limit(100).Pluck("name", &names)
	for _, n := range names {
		nn := normalise(n)
		for _, w := range strings.Fields(nn) {
			if isNumWord(w) {
				protect = append(protect, nn)
				break
			}
		}
	}
	t = spokenToDigits(t, protect)
	return strings.TrimSpace(spaceRe.ReplaceAllString(t, " "))
}

// ---------------------------------------------------------------- commands and corrections

var (
	backRe    = regexp.MustCompile(`^(go back|back|go back one|previous|previous question|undo my last answer|undo that answer)$`)
	restartRe = regexp.MustCompile(`^(start again|restart|begin again|from the start|do it again|redo)$`)
	whyRe     = regexp.MustCompile(`^(why|why that|why this|why not|why do you ask|why do you ask that|why are you asking|why are you asking that|why did you ask that|why is that|explain|explain that|how come|what for|why am i asked this)$`)
	strongCue = regexp.MustCompile(`^(change|changes|edit|update|correct|correction|replace|switch|remove|delete|make it|make the|make that|set the|set it|instead|i meant|i mean|should be|it should be|actually|no|nope|not|add)\b`)
	hardCue   = regexp.MustCompile(`^(change|changes|edit|update|correct|correction|replace|switch)\b`)
	cueStrip  = regexp.MustCompile(`^(please |pls )?(change|changes|edit|update|correct|correction|replace|switch|remove|make it|make the|make that|set the|set it|instead|i meant|i mean|it should be|should be|actually|no|nope|not)\b[ ,]*`)
	listAdd   = regexp.MustCompile(`(?i)^(?:add|include|invite)\s+(.+?)(?:\s+(?:too|also|as well))?$`)
	listDrop  = regexp.MustCompile(`(?i)^(?:remove|drop|take out|take off|leave out)\s+(.+)$`)
	changeTo  = regexp.MustCompile(`(?i)^(?:the |my |its |it's )?([a-z][a-z ]{1,24}?)\s+(?:to|should be|is|as|into)\s+(.+)$`)
	numberRe  = regexp.MustCompile(`\b(\d{1,6})\b`)
	// "not Mia, Tom" and "no, not Mia, Tom"
	notCommaRe = regexp.MustCompile(`(?i)^(?:no,?\s+)?not\s+[^,;]+[,;]\s*(?:but\s+)?(.+)$`)
)

var fieldAliases = map[string][]string{
	"date": {"date", "day"}, "time": {"time", "hour"}, "due": {"due", "deadline", "due date", "date", "by when"},
	"person": {"person", "who", "name", "someone"}, "quantity": {"quantity", "number", "amount", "count", "how many"},
	"item": {"item", "thing", "equipment"}, "operation": {"operation", "op", "event"}, "venue": {"venue", "place", "location"},
	"title": {"title", "name", "subject", "called"}, "note": {"note", "notes", "reason"}, "people": {"people", "guests", "invited", "attendees"},
	"text": {"text", "action", "task", "what"}, "body": {"notice", "text", "message"}, "party": {"from", "sender"},
	"subject": {"subject", "about"}, "lines": {"lines", "minutes", "text"}, "audience": {"audience", "recipients", "who for"},
	"to": {"to", "addressee"}, "template": {"template", "kind"}, "reply": {"reply", "answer"}, "reason": {"reason"},
}

func aliasesFor(key string) []string {
	out := append([]string{}, fieldAliases[key]...)
	out = append(out, strings.ToLower(fieldTitle(key)), strings.ReplaceAll(key, "_", " "))
	return out
}

// answeredKeys are the applicable, answered questions of the task (never the hidden actor_id).
func answeredKeys(fl *flowDef, f fields) []string {
	var out []string
	for _, fd := range fl.Fields {
		if fd.Silent || !applies(fd, f) {
			continue
		}
		if v, ok := f[fd.Key]; ok && v != "" {
			out = append(out, fd.Key)
		}
	}
	return out
}

func fieldByKey(fl *flowDef, key string) (fieldDef, bool) {
	for _, fd := range fl.Fields {
		if fd.Key == key {
			return fd, true
		}
	}
	return fieldDef{}, false
}

func shown(db *gorm.DB, fd fieldDef, f fields) string {
	v := f[fd.Key]
	if v == model.Skip {
		return "none"
	}
	s := displayValue(db, fd, f)
	if r := []rune(s); len(r) > 36 {
		s = string(r[:36]) + "…"
	}
	return s
}

// smartCommand reads a typed message (or a tapped "edit:" chip) as a command about the task in progress.
// handled=false means it is an ordinary answer and the engine should take it as one.
func smartCommand(db *gorm.DB, actor userModel.Users, fl *flowDef, f fields, in model.Request) (model.Response, bool) {
	// A tapped chip: ask that one question again.
	if strings.HasPrefix(in.Choice, "edit:") {
		key := strings.TrimPrefix(in.Choice, "edit:")
		if fd, ok := fieldByKey(fl, key); ok && applies(fd, f) {
			delete(f, key)
			f["noauto_"+key] = "1"
			r := advance(db, actor, fl, f, model.Request{})
			r.Messages = append([]string{"OK, let us change “" + fieldTitle(key) + "”."}, r.Messages...)
			return r, true
		}
		return model.Response{}, false
	}
	text := strings.TrimSpace(in.Answer)
	if text == "" {
		return model.Response{}, false
	}
	norm := normalise(text)
	pending := pendingField(fl, f)
	// A word that is also one of the choices ("cancel" as the action) is an answer, not a command.
	if pending != nil && pending.Kind == model.KindChoice && pending.Options != nil {
		for _, o := range pending.Options(db, f) {
			if strings.EqualFold(o.Label, text) || normalise(o.Label) == norm || o.Value == norm {
				return model.Response{}, false
			}
		}
	}
	resp := model.Response{Messages: []string{}, Flow: fl.ID, Fields: f}
	switch {
	case isExitPhrase(norm):
		return model.Response{Messages: []string{exitMessage}, Done: true, Fields: fields{}, Menu: menu(db, actor)}, true
	case restartRe.MatchString(norm):
		keep := fields{}
		withActor(keep, actor)
		if v := f["plan_next"]; v != "" {
			keep["plan_next"] = v
		}
		for k := range f {
			delete(f, k)
		}
		for k, v := range keep {
			f[k] = v
		}
		r := advance(db, actor, fl, f, model.Request{})
		r.Messages = append([]string{"OK, starting again from the first question."}, r.Messages...)
		return r, true
	case backRe.MatchString(norm):
		keys := answeredKeys(fl, f)
		if len(keys) == 0 {
			resp.Messages = []string{"There is nothing to go back to yet."}
			if pending != nil {
				resp.Ask = askFor(db, *pending, f)
			}
			return resp, true
		}
		last := keys[len(keys)-1]
		delete(f, last)
		f["noauto_"+last] = "1"
		r := advance(db, actor, fl, f, model.Request{})
		r.Messages = append([]string{"OK, going back to “" + fieldTitle(last) + "”."}, r.Messages...)
		return r, true
	case whyRe.MatchString(norm):
		r := advance(db, actor, fl, f, model.Request{})
		r.Messages = append(whyText(db, actor, fl, f, pending), r.Messages...)
		return r, true
	}
	// A correction: only when something has been answered already, and only a clear cue counts.
	if len(answeredKeys(fl, f)) == 0 && !hardCue.MatchString(norm) {
		return model.Response{}, false
	}
	if !strongCue.MatchString(norm) {
		return model.Response{}, false
	}
	changes, askPerson, handled := applyChange(db, actor, fl, f, text, norm)
	if askPerson != nil {
		resp.Messages = append(changes, "I found these people. Tap the right one:")
		resp.Ask = askPerson
		return resp, true
	}
	if !handled {
		if hardCue.MatchString(norm) {
			r := advance(db, actor, fl, f, model.Request{})
			r.Messages = append([]string{"I did not catch what to change. Tell me like this: “change the date to Friday”, or tap one of the boxes above."}, r.Messages...)
			return r, true
		}
		return model.Response{}, false
	}
	r := advance(db, actor, fl, f, model.Request{})
	r.Messages = append(changes, r.Messages...)
	return r, true
}

// applyChange works out what the person wants changed and changes it. It returns the lines to show.
func applyChange(db *gorm.DB, actor userModel.Users, fl *flowDef, f fields, text, norm string) (lines []string, askPerson *model.Ask, handled bool) {
	body := strings.TrimSpace(cueStrip.ReplaceAllString(norm, ""))
	rawBody := strings.TrimSpace(regexp.MustCompile(`(?i)^(please |pls )?(change|changes|edit|update|correct|correction|replace|switch|remove|make it|make the|make that|set the|set it|instead|i meant|i mean|it should be|should be|actually|no|nope|not)\b[ ,]*`).ReplaceAllString(text, ""))
	record := func(fd fieldDef, before string) {
		lines = append(lines, fmt.Sprintf("Changed: %s is now %s%s.", fieldTitle(fd.Key), shown(db, fd, f), was(before)))
		handled = true
	}

	// 1. list words: "add Sam too", "remove Sam" (the names of a meeting, for example)
	if fd, ok := fieldByKey(fl, "people"); ok && f["people"] != "" && f["people"] != model.Skip {
		if m := listDrop.FindStringSubmatch(norm); m != nil {
			if out, did := dropName(f["people"], m[1]); did {
				before := f["people"]
				f["people"] = out
				record(fd, before)
				return
			}
		}
		if m := listAdd.FindStringSubmatch(text); m != nil && !hardCue.MatchString(norm) {
			before := f["people"]
			f["people"] = strings.TrimSpace(before + ", " + strings.TrimSpace(m[1]))
			record(fd, before)
			return
		}
	}

	// 2. "the date to Friday": a question named by its words, then the new value
	if m := changeTo.FindStringSubmatch(rawBody); m != nil {
		label := strings.ToLower(strings.TrimSpace(m[1]))
		for _, fd := range fl.Fields {
			if fd.Silent || !applies(fd, f) {
				continue
			}
			for _, a := range aliasesFor(fd.Key) {
				if label == a || strings.HasSuffix(label, " "+a) {
					before := displayBefore(db, fd, f)
					saved, had := f[fd.Key]
					delete(f, fd.Key)
					// One clear person: no need to tap.
					if fd.Kind == model.KindPerson {
						if found := searchPeople(db, strings.TrimSpace(m[2])); len(found) == 1 {
							f[fd.Key] = found[0].Value
							record(fd, before)
							return
						}
					}
					ok, msg, ask := apply(db, fd, f, strings.TrimSpace(m[2]), "")
					if ok {
						record(fd, before)
						return
					}
					if had {
						f[fd.Key] = saved
					}
					if ask != nil {
						delete(f, fd.Key)
						return append(lines, msg), ask, true
					}
					return []string{msg}, nil, true
				}
			}
		}
	}

	// 3. read the sentence the way the first sentence is read ("not Mia, Tom", "make it Rising Sun")
	if m := notCommaRe.FindStringSubmatch(text); m != nil {
		rawBody = strings.TrimSpace(m[1]) // "not Mia, Tom": only what comes after the comma is new
	}
	scratch := fields{}
	withActor(scratch, actor)
	understand(db, fl, rawBody, scratch)
	if fl.Pre != nil {
		fl.Pre(db, rawBody, scratch)
	}
	for _, fd := range fl.Fields {
		v, ok := scratch[fd.Key]
		if !ok || v == "" || fd.Silent || !applies(fd, f) {
			continue
		}
		if f[fd.Key] == v {
			continue
		}
		before := displayBefore(db, fd, f)
		f[fd.Key] = v
		record(fd, before)
	}
	if handled {
		return
	}

	// 4. a bare number: "make it 20"
	if nums := numberRe.FindAllString(body, -1); len(nums) == 1 {
		for _, key := range []string{"quantity", "count", "people", "radius"} {
			if fd, ok := fieldByKey(fl, key); ok && applies(fd, f) {
				before := displayBefore(db, fd, f)
				saved, had := f[key]
				delete(f, key)
				if good, msg, _ := apply(db, fd, f, nums[0], ""); good {
					record(fd, before)
					return
				} else if had {
					f[key] = saved
					return []string{msg}, nil, true
				}
			}
		}
	}
	return nil, nil, false
}

func displayBefore(db *gorm.DB, fd fieldDef, f fields) string {
	if v, ok := f[fd.Key]; ok && v != "" && v != model.Skip {
		return shown(db, fd, f)
	}
	return ""
}

func was(before string) string {
	if before == "" {
		return ""
	}
	return " (it was " + before + ")"
}

func dropName(list, name string) (string, bool) {
	var keep []string
	did := false
	target := normalise(name)
	for _, p := range secPeopleSep.Split(list, -1) {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if np := normalise(p); np == target || strings.Contains(np, target) || strings.Contains(target, np) || fuzzyEq(np, target) {
			did = true
			continue
		}
		keep = append(keep, p)
	}
	if len(keep) == 0 {
		return list, false
	}
	return strings.Join(keep, ", "), did
}

// ---------------------------------------------------------------- Why?

var defaultWhy = map[string]string{
	"person":    "I need to know exactly who this is for, so it reaches the right account.",
	"operation": "Everything here belongs to an operation, so I need to know which one.",
	"date":      "I need the day so the right records, reminders and checks are used.",
	"due":       "A date lets me remind the person before it is late.",
	"time":      "I need the time so the clash check and reminders are right.",
	"quantity":  "I need the number so I can check it against what is available.",
	"item":      "I need to know which item, so I can check stock and who holds it.",
	"title":     "A title is how people recognise it in lists and records.",
	"note":      "A note is kept in the record so others know the reason.",
	"people":    "I need to know who to invite, so I can check their diaries for clashes.",
	"audience":  "I need to know who should receive it.",
	"lines":     "These lines become the minutes, the decisions and the actions.",
	"decision":  "The record needs your decision; nothing happens until you give it.",
}

func whyText(db *gorm.DB, actor userModel.Users, fl *flowDef, f fields, pending *fieldDef) []string {
	var out []string
	if pending != nil {
		w := pending.Why
		if w == "" {
			w = defaultWhy[pending.Key]
		}
		if w == "" {
			w = "I need it to " + strings.ToLower(strings.TrimRight(fl.Title, "?.")) + "."
		}
		out = append(out, "Why I am asking: "+w)
	} else {
		out = append(out, "Why I show this first: this changes real records or sends real messages, and some things cannot be unsent. Nothing happens until you tap Yes.")
		if fl.Explain != nil {
			for _, l := range fl.Explain(db, f) {
				out = append(out, "• "+l)
			}
		}
		for _, w := range warningLines(db, fl.ID, f) {
			out = append(out, "• I checked this for you: "+strings.TrimPrefix(w, "Warning: "))
		}
	}
	if fl.Who == nil {
		out = append(out, "Who can do this: only the Admin.")
	} else {
		out = append(out, "Who can do this: people whose role allows it. Your role does, so I am offering it. The server checks this again before it acts.")
	}
	return out
}

// ---------------------------------------------------------------- chips

// decorate adds the "I understood" chips and the helper buttons to a response.
func decorate(db *gorm.DB, fl *flowDef, f fields, resp *model.Response) {
	var chips []model.Option
	for _, fd := range fl.Fields {
		if fd.Silent || !applies(fd, f) {
			continue
		}
		v, ok := f[fd.Key]
		if !ok || v == "" {
			continue
		}
		chips = append(chips, model.Option{Value: "edit:" + fd.Key, Label: fieldTitle(fd.Key) + ": " + shown(db, fd, f)})
		if len(chips) == 6 {
			break
		}
	}
	resp.Understood = chips
	switch {
	case resp.NeedsConfirm:
		resp.Extras = []model.Option{{Value: "why", Label: "Why?"}, {Value: "go back", Label: "Go back"}, {Value: "start again", Label: "Start again"}}
	case resp.Ask != nil && len(chips) > 0:
		resp.Extras = []model.Option{{Value: "why", Label: "Why am I asked this?"}, {Value: "go back", Label: "Go back"}}
	case resp.Ask != nil:
		resp.Extras = []model.Option{{Value: "why", Label: "Why am I asked this?"}}
	}
}

// ---------------------------------------------------------------- several tasks from one sentence

var (
	planAlways = regexp.MustCompile(`(?i)\s+(?:and then|and also|and after that|after that|afterwards|then|also)\s+`)
	planAnd    = regexp.MustCompile(`(?i)\s+and\s+`)
	planVerb   = regexp.MustCompile(`(?i)^(?:please\s+)?(?:issue|give|send|write|plan|draft|log|note|remind|add|assign|create|ask|approve|show|find|reset|take|return|schedule|set|put|record|file|notify|announce|call|book|tell|list|check|archive|cancel|reactivate|start|end|recall|suspend|edit|change|mark|close|reopen|withdraw|move|remove|promote|reassign|pay|transfer|reverse|retire)\b`)
)

// splitPlan cuts a sentence into the tasks it asks for. Each part must be a task the person is allowed to do;
// otherwise the sentence is treated as one request.
func splitPlan(db *gorm.DB, actor userModel.Users, text string) []string {
	parts := planAlways.Split(text, -1)
	var all []string
	for _, p := range parts {
		sub := planAnd.Split(p, -1)
		if len(sub) == 1 {
			all = append(all, strings.TrimSpace(p))
			continue
		}
		cur := sub[0]
		for _, s := range sub[1:] {
			if planVerb.MatchString(strings.TrimSpace(s)) {
				all = append(all, strings.TrimSpace(cur))
				cur = s
			} else {
				cur += " and " + s
			}
		}
		all = append(all, strings.TrimSpace(cur))
	}
	if len(all) < 2 || len(all) > 4 {
		return nil
	}
	seen := map[string]bool{}
	for _, part := range all {
		fl := pickFlow(db, actor, part)
		if fl == nil || !allowedFor(db, actor, fl) || seen[fl.ID] {
			return nil
		}
		seen[fl.ID] = true
	}
	return all
}

// pickFlow chooses the task a sentence is about, the same way start does.
func pickFlow(db *gorm.DB, actor userModel.Users, text string) *flowDef {
	if fl := phraseFirst(db, actor, text); fl != nil {
		return fl
	}
	if fl := inventoryFirst(db, actor, text); fl != nil {
		return fl
	}
	if fl := intentFirst(db, actor, text); fl != nil {
		return fl
	}
	if fl := secretaryFirst(db, actor, text); fl != nil {
		return fl
	}
	if fl := matchFlow(db, actor, text); fl != nil {
		return fl
	}
	return inferFlow(db, text)
}

func encodePlan(rest []string) string {
	s := strings.Join(rest, "^^")
	if len(s) > 480 {
		s = s[:480]
	}
	return s
}

// chainNext starts the next task of a plan after the previous one finished. ok=false when nothing is left.
func chainNext(db *gorm.DB, actor userModel.Users, f fields, prev []string) (model.Response, bool) {
	left := strings.TrimSpace(f["plan_next"])
	if left == "" {
		return model.Response{}, false
	}
	parts := strings.Split(left, "^^")
	next := strings.TrimSpace(parts[0])
	if next == "" {
		return model.Response{}, false
	}
	r := start(db, actor, model.Request{Answer: next})
	if r.Flow == "" {
		return model.Response{}, false
	}
	if len(parts) > 1 {
		r.Fields["plan_next"] = encodePlan(parts[1:])
	}
	msgs := append([]string{}, prev...)
	msgs = append(msgs, "Next on your list: "+next)
	r.Messages = append(msgs, r.Messages...)
	return r, true
}

// ---------------------------------------------------------------- the way out of a half-finished task

const exitMessage = "Okay, I stopped. Nothing was changed."

// exitPhrases are the words that stop the task in progress, for every role and every task. They count only when they
// are the WHOLE message: a note that merely contains the word ("stop the generator") is still taken as the answer.
var exitPhrases = []string{
	"cancel", "cancel that", "cancel it", "cancel this", "stop", "stop it", "stop that", "stop this", "abort", "drop it", "leave it", "leave it alone",
	"forget it", "forget that", "forget about it", "never mind", "nevermind", "let it go", "start over", "new question",
}

// exitTypos are slips of the finger on the short words, which are too short for the general typo reading.
var exitTypos = map[string]bool{"stpo": true, "sotp": true, "stopp": true, "stoop": true, "cancle": true, "canel": true, "cancell": true, "cacel": true, "cancl": true, "cancal": true, "cnacel": true, "cancelll": true, "abbort": true, "aboort": true, "nevermnd": true, "forgetit": true, "leaveit": true}

var exitLead = regexp.MustCompile(`^(no |nah |ok |okay |please |just |oh |emm |hmm )+`)

// isExitPhrase says whether a whole message is a way out ("cancel", "stop", "leave it", "forget it", "never mind",
// "abeg stop", "no let it go", "start over", "new question"), typos included.
func isExitPhrase(norm string) bool {
	n := spoken(norm) // Nigerian English and fillers: "abeg stop" is "stop"
	if n == "" {
		return false
	}
	cands := []string{n}
	if s := strings.TrimSpace(exitLead.ReplaceAllString(n, "")); s != "" && s != n {
		cands = append(cands, s)
	}
	for _, c := range cands {
		if exitTypos[c] {
			return true
		}
		for _, p := range exitPhrases {
			if c == p {
				return true
			}
			// a typo in a longer phrase ("nevr mind", "forgt it", "leav it"). Short words are never guessed at: a name
			// such as "Daniel" is two letters away from "cancel", and must stay a name.
			if pl := len([]rune(p)); pl >= 8 && c[0] == p[0] && levenshtein(c, p) <= (pl+4)/6 && levenshtein(c, p) <= 2 {
				return true
			}
		}
	}
	return false
}
