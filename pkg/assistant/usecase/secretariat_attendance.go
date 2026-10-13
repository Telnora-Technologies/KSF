package usecase

// The Secretary's attendance flows: take attendance (for an operation, a meeting or any other gathering), mark
// people, close the roll call, and ask who attended. A meeting is NOT an operation: its roll call is kept apart.

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, secretariatAttendanceFlows()...)
}

// opByWords finds the operation whose whole name is in the sentence (typos forgiven); 0 when none.
func opByWords(db *gorm.DB, text string) (uint, string) {
	toks := strings.Fields(normalise(text))
	var rows []struct {
		ID   uint
		Name string
	}
	db.Raw(`SELECT id, name FROM operations WHERE status <> 'archived' ORDER BY id DESC LIMIT 100`).Scan(&rows)
	var best uint
	bestName := ""
	bestLen := 0
	for _, r := range rows {
		pw := strings.Fields(normalise(r.Name))
		if len(pw) == 0 {
			continue
		}
		if _, ok := findPhrase(toks, pw); ok && len(pw) > bestLen {
			best, bestName, bestLen = r.ID, r.Name, len(pw)
		}
	}
	return best, bestName
}

func secOpenRollOptions(db *gorm.DB, f fields) []model.Option {
	var rcs []secModel.RollCall
	db.Where("status = ?", secModel.RollOpen).Order("created_at DESC").Limit(10).Find(&rcs)
	out := make([]model.Option, 0, len(rcs))
	for _, rc := range rcs {
		var n, marked int64
		db.Model(&secModel.RollCallEntry{}).Scopes(secModel.NotRemoved).Where("roll_call_id = ?", rc.ID).Count(&n)
		db.Model(&secModel.RollCallEntry{}).Scopes(secModel.NotRemoved).Where("roll_call_id = ? AND status <> ?", rc.ID, secModel.AttUnmarked).Count(&marked)
		out = append(out, model.Option{Value: idText(rc.ID), Label: fmt.Sprintf("%s (%s, %d of %d marked)", rc.Title, prettyDate(rc.Day), marked, n)})
	}
	return out
}

func secRollMeetingOptions(db *gorm.DB, f fields) []model.Option {
	var ms []secModel.Meeting
	db.Where("status <> ? AND starts_at > ? AND starts_at < ?", secModel.MeetCancelled, time.Now().AddDate(0, 0, -14), time.Now().AddDate(0, 0, 14)).Order("starts_at DESC").Limit(12).Find(&ms)
	out := make([]model.Option, 0, len(ms))
	for _, m := range ms {
		out = append(out, model.Option{Value: idText(m.ID), Label: fmt.Sprintf("%s (%s)", m.Title, whenText(m.StartsAt))})
	}
	return out
}

var (
	markStatusRe = regexp.MustCompile(`(?i)\b(present|here|late|absent|excused|missing)\b`)
	markPeopleRe = regexp.MustCompile(`(?i)^(?:please\s+)?mark\s+(.+?)\s+(?:as\s+)?(?:present|here|late|absent|excused|missing)\b`)
	isStatusRe   = regexp.MustCompile(`(?i)^(.+?)\s+(?:is|are|was|were)\s+(?:all\s+)?(?:present|here|late|absent|excused)\b`)
)

func statusFromText(text string) string {
	if m := markStatusRe.FindStringSubmatch(text); m != nil {
		switch strings.ToLower(m[1]) {
		case "here":
			return secModel.AttPresent
		case "missing":
			return secModel.AttAbsent
		default:
			return strings.ToLower(m[1])
		}
	}
	return ""
}

func secretariatAttendanceFlows() []flowDef {
	anyOp := operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled, opModel.OperationStatusCompleted)
	return []flowDef{
		{
			ID: "sec-roll-start", Title: "Take attendance (roll call)", Who: secretaryWho,
			Keywords: []string{"take attendance", "start a roll call", "take the roll", "roll call", "do the attendance", "open attendance", "attendance for"},
			Fields: []fieldDef{
				{Key: "kind", Kind: model.KindChoice, Prompt: "Attendance for what?", Why: "An operation roll call starts from the check-ins; a meeting or other gathering is kept apart, because a meeting is not an operation.",
					Options: fixedOptions(model.Option{Value: "operation", Label: "An operation"}, model.Option{Value: "meeting", Label: "A meeting"}, model.Option{Value: "other", Label: "Another gathering (service, parade, training)"})},
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: anyOp, When: func(f fields) bool { return f["kind"] == "operation" }},
				{Key: "meeting", Kind: model.KindChoice, Prompt: "Which meeting?", Options: secRollMeetingOptions, When: func(f fields) bool { return f["kind"] == "meeting" }},
				{Key: "title", Kind: model.KindText, Prompt: "What is it called? (for example Sunday service)", Check: checkName(160, "name"), When: func(f fields) bool { return f["kind"] == "other" }},
			},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if id, name := opByWords(db, text); id != 0 {
					f["kind"], f["operation"] = "operation", idText(id)
					return []string{"Operation: " + name}
				}
				n := normalise(text)
				if strings.Contains(n, "meeting") || strings.Contains(n, "briefing") || strings.Contains(n, "session") {
					f["kind"] = "meeting"
					if m := secUsecase.UpcomingMeetingForBrief(text); m != nil {
						f["meeting"] = idText(m.ID)
						return []string{"Meeting: " + m.Title}
					}
				}
				return nil
			},
			Summary: func(db *gorm.DB, f fields) []string {
				switch f["kind"] {
				case "operation":
					a, err := secUsecase.PreviewOperationAttendance(secIDOf(f, "operation"))
					if err != nil {
						return []string{"Open a roll call for that operation."}
					}
					return []string{fmt.Sprintf("Open a roll call for %s. It starts with the %d on the roster; the %d who already checked in on their phones are marked present.", a.Name, a.Roster, a.CheckedIn),
						"I never change the operation's check-in records: the roll call is kept separately."}
				case "meeting":
					return []string{"Open a roll call for that meeting, starting from the people invited. A meeting is not an operation, so it is kept apart from operation check-ins."}
				}
				return []string{"Open a roll call for “" + f["title"] + "”. You add the people as you go."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				in := secUsecase.RollIn{Kind: f["kind"], OperationID: secIDOf(f, "operation"), MeetingID: secIDOf(f, "meeting"), Title: f["title"]}
				rc, err := secUsecase.StartRollCall(actor, in)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. The roll call “%s” is open with %d people: %d present, %d not marked yet.", rc.Title, rc.Counts.Total, rc.Counts.Present, rc.Counts.Unmarked),
					"Open Attendance to tick people, or just tell me, for example “mark Mia present”."}}, nil
			},
			Explain: func(db *gorm.DB, f fields) []string {
				return []string{"Operation roll calls start from the roster and the real check-ins; meetings start from the invitations; other gatherings start empty.",
					"Anyone who has not been marked when you close it is recorded as absent. Nothing is ever deleted: a closed roll call can be reopened with a reason."}
			},
		},
		{
			ID: "sec-roll-mark", Title: "Mark people present, late, absent or excused", Who: secretaryWho,
			Keywords: []string{"mark present", "mark absent", "mark late", "mark excused", "is present", "are present", "was absent", "were absent"},
			Fields: []fieldDef{
				{Key: "call", Kind: model.KindChoice, Prompt: "Which roll call?", Options: secOpenRollOptions},
				{Key: "status", Kind: model.KindChoice, Prompt: "Mark them as?", Options: fixedOptions(model.Option{Value: "present", Label: "Present"}, model.Option{Value: "late", Label: "Late"},
					model.Option{Value: "absent", Label: "Absent"}, model.Option{Value: "excused", Label: "Excused (sent apologies)"})},
				{Key: "people", Kind: model.KindText, Prompt: "Who? Type the names, separated by commas.", Check: checkName(400, "names")},
			},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				var said []string
				if st := statusFromText(text); st != "" {
					f["status"] = st
					said = append(said, "Status: "+st)
				}
				if m := markPeopleRe.FindStringSubmatch(text); m != nil {
					f["people"] = strings.TrimSpace(m[1])
				} else if m := isStatusRe.FindStringSubmatch(text); m != nil {
					f["people"] = strings.TrimSpace(m[1])
				}
				if f["people"] != "" {
					said = append(said, "People: "+f["people"])
				}
				if opts := secOpenRollOptions(db, f); len(opts) == 1 {
					f["call"] = opts[0].Value
				}
				return said
			},
			Summary: func(db *gorm.DB, f fields) []string {
				ids, guests := secSplitPeople(f["people"])
				var names []string
				for _, id := range ids {
					names = append(names, personName(db, idText(id)))
				}
				lines := []string{fmt.Sprintf("Mark %s as %s.", strings.Join(names, ", "), f["status"])}
				if len(guests) > 0 {
					lines = append(lines, "No account found for: "+strings.Join(guests, ", ")+". They are recorded as guests.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ids, guests := secSplitPeople(f["people"])
				callID := secIDOf(f, "call")
				if len(ids) > 0 {
					if _, err := secUsecase.MarkEntries(actor, callID, ids, f["status"], ""); err != nil {
						return result{}, err
					}
				}
				for _, g := range guests {
					if _, err := secUsecase.MarkGuest(actor, callID, g, f["status"]); err != nil {
						return result{}, err
					}
				}
				v, err := secUsecase.GetRollCall(actor, callID)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. Now: %d present, %d late, %d absent, %d excused, %d not marked.", v.Counts.Present, v.Counts.Late, v.Counts.Absent, v.Counts.Excused, v.Counts.Unmarked)}}, nil
			},
		},
		{
			ID: "sec-roll-close", Title: "Close a roll call", Who: secretaryWho,
			Keywords: []string{"close the roll call", "close the attendance", "finish the attendance", "end the roll call", "submit the attendance", "complete the attendance"},
			Fields:   []fieldDef{{Key: "call", Kind: model.KindChoice, Prompt: "Which roll call?", Options: secOpenRollOptions}},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if opts := secOpenRollOptions(db, f); len(opts) == 1 {
					f["call"] = opts[0].Value
				}
				return nil
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var rc secModel.RollCall
				var un int64
				db.First(&rc, secIDOf(f, "call"))
				db.Model(&secModel.RollCallEntry{}).Scopes(secModel.NotRemoved).Where("roll_call_id = ? AND status = ?", rc.ID, secModel.AttUnmarked).Count(&un)
				l := []string{fmt.Sprintf("Close the roll call “%s”.", rc.Title)}
				if un > 0 {
					l = append(l, fmt.Sprintf("Warning: %d people are not marked yet. They will be recorded as absent.", un))
				}
				if rc.MeetingID != 0 {
					l = append(l, "The meeting's own list of who was present is updated from it.")
				}
				return l
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				v, err := secUsecase.CloseRollCall(actor, secIDOf(f, "call"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. Closed: %d present, %d late, %d absent, %d excused.", v.Counts.Present, v.Counts.Late, v.Counts.Absent, v.Counts.Excused)}}, nil
			},
		},
		{
			ID: "sec-attendance-of", Title: "Who attended? (an operation, a meeting or a person)", Who: secretaryWho,
			Keywords: []string{"attendance of", "attendance for", "attendance at", "who attended", "who came to", "how many attended", "attendance record", "who was at"},
			Fields:   []fieldDef{{Key: "q", Kind: model.KindText, Prompt: "Which operation, meeting or person?", Check: checkName(160, "name")}},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				var keep []string
				for _, w := range strings.Fields(normalise(text)) {
					if len(w) >= 3 && !stopTokens[w] && !questionStop[w] && !attendStop[w] {
						keep = append(keep, w)
					}
				}
				if len(keep) > 0 {
					f["q"] = strings.Join(keep, " ")
				}
				return nil
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				q := f["q"]
				if id, _ := opByWords(db, q); id != 0 {
					a, err := secUsecase.OperationAttendance(actor, id)
					if err != nil {
						return result{}, err
					}
					return result{Messages: a.Lines}, nil
				}
				// a roll call of a meeting or gathering with those words in its title
				rcs, err := secUsecase.ListRollCalls(actor, "", 0, "")
				if err != nil {
					return result{}, err
				}
				qw := strings.Fields(normalise(q))
				for _, rc := range rcs {
					title := strings.Fields(normalise(rc.Title))
					hit := 0
					for _, w := range qw {
						if containsWord(title, w) {
							hit++
						}
					}
					if hit > 0 && hit >= len(qw)/2 {
						v, _ := secUsecase.GetRollCall(actor, rc.ID)
						msgs := []string{fmt.Sprintf("%s, %s: %d present, %d late, %d absent, %d excused, %d not marked.", v.Title, prettyDate(v.Day), v.Counts.Present, v.Counts.Late, v.Counts.Absent, v.Counts.Excused, v.Counts.Unmarked)}
						var gone []string
						for _, e := range v.Entries {
							if e.Status == secModel.AttAbsent || e.Status == secModel.AttUnmarked {
								gone = append(gone, e.Name)
							}
						}
						if len(gone) > 0 {
							msgs = append(msgs, "Not there: "+shortList(gone, 15)+".")
						}
						return result{Messages: msgs}, nil
					}
				}
				// a person
				if found := secUsecase.FindPeople(q); len(found) > 0 {
					p := found[0]
					rec, err := secUsecase.AttendanceOf(actor, p.ID)
					if err != nil {
						return result{}, err
					}
					msgs := []string{fmt.Sprintf("%s: %d operation check-in(s); at roll calls %d present, %d late, %d absent, %d excused; at meetings %d present out of %d.",
						rec.Name, rec.OperationsIn, rec.RollCalls.Present, rec.RollCalls.Late, rec.RollCalls.Absent, rec.RollCalls.Excused, rec.Meetings.Present+rec.Meetings.Late, rec.Meetings.Total)}
					for i, e := range rec.Recent {
						if i >= 5 {
							break
						}
						msgs = append(msgs, fmt.Sprintf("• %s: %s (%s)", prettyDate(e.Day), e.Title, e.Status))
					}
					return result{Messages: msgs}, nil
				}
				return result{Messages: []string{"I could not tell which operation, meeting or person you mean. Try the name as it is written."}}, nil
			},
		},
	}
}

var attendStop = map[string]bool{"attendance": true, "attended": true, "attend": true, "came": true, "record": true, "roll": true, "call": true, "how": true, "many": true}
