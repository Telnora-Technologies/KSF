package usecase

// Who is invited to a meeting planned by sentence, kept exact.
//
// A name in the sentence is matched to ONE account where it is sure ("Musa Bello"). Where it is not sure the Assistant
// asks, one name after the other: the buttons are the very people the name was matched to, and a single near match is
// never taken without "Did you mean ...?". A name nobody matches is kept as a guest, never dropped.
//
// The account that was matched or tapped travels with the answer as a "pin" (people_ids: "Bola Ade#12|Tom#0", where
// #0 means a guest with no account), so two accounts with the very same name can never swap places when the
// summary and the Yes read the names again.

import (
	"strconv"
	"strings"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/assistant/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	"gorm.io/gorm"
)

// meetingInviteeSlots is how many unsure names are asked about, one after the other.
const meetingInviteeSlots = 4

// inviteeSuffix: "", "_b", "_c", "_d" (an answer's name may only hold letters and underscores).
func inviteeSuffix(k int) string {
	if k == 0 {
		return ""
	}
	return "_" + string(rune('a'+k))
}

// pinOf writes "who exactly" for a name: "Bola Ade#12" (id 0 = a guest with no account).
func pinOf(name, id string) string {
	return strings.NewReplacer("|", " ", "#", " ").Replace(name) + "#" + id
}

// parsePins reads "Bola Ade#12|Tom#0" into name (lower case) -> ids in the order said.
func parsePins(text string) map[string][]uint {
	out := map[string][]uint{}
	for _, e := range strings.Split(text, "|") {
		at := strings.LastIndex(e, "#")
		if at <= 0 {
			continue
		}
		id, err := strconv.ParseUint(strings.TrimSpace(e[at+1:]), 10, 64)
		if err != nil {
			continue
		}
		key := strings.ToLower(strings.TrimSpace(e[:at]))
		out[key] = append(out[key], uint(id))
	}
	return out
}

// secSplitPeopleF is secSplitPeople for the "people" answer of a meeting or a roll call: a name that the Assistant
// already pinned to an exact account (people_ids) keeps that account, so two people with the same name can never swap;
// a name pinned as a guest stays a guest; any other typed name is searched as before.
func secSplitPeopleF(f fields) (ids []uint, guests []string) {
	pins := parsePins(f["people_ids"])
	db := database.GetDB()
	for _, n := range secPeopleSep.Split(f["people"], -1) {
		n = strings.TrimSpace(n)
		if n == "" {
			continue
		}
		key := strings.ToLower(n)
		if q := pins[key]; len(q) > 0 {
			id := q[0]
			pins[key] = q[1:]
			if id == 0 {
				guests = append(guests, n)
				continue
			}
			// the pinned account must still be an active account with this name
			if label, ok := personLabel(db, strconv.FormatUint(uint64(id), 10)); ok && strings.HasPrefix(strings.ToLower(label), key) {
				ids = append(ids, id)
				continue
			}
		}
		if found := secUsecase.FindPeople(n); len(found) > 0 {
			ids = append(ids, found[0].ID)
		} else {
			guests = append(guests, n)
		}
	}
	return ids, guests
}

// meetingInviteeField is the question for one unsure name. The buttons are the very people the name was matched to
// (not a new search), plus "keep as a guest".
func meetingInviteeField(sfx string) fieldDef {
	return fieldDef{Key: "invitee" + sfx, Kind: model.KindChoice, Prompt: "Which one do you mean? Tap the person to invite.",
		When: func(f fields) bool { return f["invitee_ask"] == "1" && f["invitee_name"+sfx] != "" },
		PromptFor: func(db *gorm.DB, f fields) string {
			ids := splitIDs(f["invitee_cands"+sfx])
			name := f["invitee_name"+sfx]
			if len(ids) == 1 {
				if label, ok := personLabel(db, ids[0]); ok {
					return "Did you mean " + label + "? (You said “" + name + "”.)"
				}
			}
			return "More than one person could be “" + name + "”. Tap the one you mean."
		},
		Options: func(db *gorm.DB, f fields) []model.Option {
			name := f["invitee_name"+sfx]
			var out []model.Option
			ids := splitIDs(f["invitee_cands"+sfx])
			for _, id := range ids {
				if label, ok := personLabel(db, id); ok {
					l := label
					if len(ids) == 1 {
						l = "Yes, " + label
					}
					out = append(out, model.Option{Value: id, Label: l})
				}
			}
			if len(ids) == 1 {
				return append(out, model.Option{Value: "guest", Label: "No, keep “" + name + "” as a guest"})
			}
			return append(out, model.Option{Value: "guest", Label: "None of these: keep “" + name + "” as a guest"})
		},
		// A typed name instead of a tap: taken only when it points at exactly one person.
		Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
			if found := searchPeopleFuzzy(db, typed); len(found) == 1 {
				return found[0].Value, true
			}
			return "", false
		}}
}

func splitIDs(text string) []string {
	var out []string
	for _, p := range strings.Split(text, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// meetingPeopleAuto fills "who should come" once every unsure name has been settled: the ones named plainly first,
// then each one chosen (or kept as a guest), each pinned to the exact account that was tapped.
func meetingPeopleAuto(db *gorm.DB, f fields) (string, bool) {
	if f["invitee_ask"] != "1" {
		return "", false
	}
	var names, pins []string
	if rest := strings.TrimSpace(f["people_rest"]); rest != "" {
		names = append(names, rest)
		if f["people_ids_rest"] != "" {
			pins = append(pins, f["people_ids_rest"])
		}
	}
	for k := 0; k < meetingInviteeSlots; k++ {
		sfx := inviteeSuffix(k)
		typed := f["invitee_name"+sfx]
		if typed == "" {
			continue
		}
		pick := f["invitee"+sfx]
		if pick == "" {
			return "", false // still to be asked
		}
		if pick == "guest" {
			names, pins = append(names, typed), append(pins, pinOf(typed, "0"))
			continue
		}
		full := personFullName(db, pick)
		if full == "" {
			return "", false
		}
		names, pins = append(names, full), append(pins, pinOf(full, pick))
	}
	if len(names) == 0 {
		return "", false
	}
	// the pins travel with the answer, so the exact accounts are kept all the way to the summary and the Yes
	f["people_ids"] = strings.Join(pins, "|")
	return strings.Join(names, ", "), true
}
