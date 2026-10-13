package usecase

// The Secretary's Assistant. Same engine and rules as the others: one question at a time, a summary with the
// things to watch, Yes, and the same server functions the screens use. Secretary and Admin only for the
// paperwork; everyone gets four small flows about what is addressed to them (their actions, invitations,
// notices). The Secretary answers to the Admin: only the Admin approves a letter.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func secretaryWho(_ *gorm.DB, a userModel.Users) bool { return secUsecase.IsSecretary(a) }
func adminOnlyWho(_ *gorm.DB, a userModel.Users) bool { return secUsecase.IsAdmin(a) }
func everyoneWho(_ *gorm.DB, _ userModel.Users) bool  { return true }

func init() {
	flows = append(flows, secretariatFlows()...)
}

// ---------------------------------------------------------------- option lists

func secNoticeOptions(db *gorm.DB, f fields) []model.Option {
	var ns []secModel.Notice
	db.Where("withdrawn = ''").Order("created_at DESC").Limit(10).Find(&ns)
	out := make([]model.Option, 0, len(ns))
	for _, n := range ns {
		out = append(out, model.Option{Value: idText(n.ID), Label: n.Title})
	}
	return out
}

func secAwaitingOptions(db *gorm.DB, f fields) []model.Option {
	var ds []secModel.Document
	db.Where("status = ?", secModel.DocAwaiting).Order("id").Limit(15).Find(&ds)
	out := make([]model.Option, 0, len(ds))
	for _, d := range ds {
		out = append(out, model.Option{Value: idText(d.ID), Label: d.Kind + ": " + d.Subject})
	}
	return out
}

func secTemplateOptions(db *gorm.DB, f fields) []model.Option {
	out := []model.Option{}
	for _, t := range secUsecase.Templates() {
		out = append(out, model.Option{Value: t.Key, Label: t.Name})
	}
	return out
}

func secNeedsOp(f fields) bool {
	for _, t := range secUsecase.Templates() {
		if t.Key == f["template"] {
			return t.NeedsOp
		}
	}
	return false
}

func secMyInvitationOptions(db *gorm.DB, f fields) []model.Option {
	meetings, _ := secUsecase.MyInvitations(actorOf(f))
	out := []model.Option{}
	for _, m := range meetings {
		out = append(out, model.Option{Value: idText(m.ID), Label: fmt.Sprintf("%s (%s)", m.Title, whenText(m.StartsAt))})
	}
	return out
}

func secMyActionOptions(db *gorm.DB, f fields) []model.Option {
	as, _ := secUsecase.MyActions(actorOf(f))
	out := []model.Option{}
	for _, a := range as {
		if a.Status == secModel.ActionOpen {
			out = append(out, model.Option{Value: idText(a.ID), Label: a.Text})
		}
	}
	return out
}

func secAudienceOptions(db *gorm.DB, f fields) []model.Option {
	out := []model.Option{{Value: "all", Label: "Everyone"}}
	var ops []struct {
		ID   uint
		Name string
	}
	db.Raw(`SELECT id, name FROM operations WHERE status IN ('active','scheduled') ORDER BY name LIMIT 12`).Scan(&ops)
	for _, o := range ops {
		out = append(out, model.Option{Value: "operation:" + idText(o.ID), Label: "The people on " + o.Name})
	}
	return out
}

// secPeople turns typed names ("Mia, Tom Obi, Pastor Dave") into account ids and guest names.
var secPeopleSep = regexp.MustCompile(`\s*(,|;|\band\b)\s*`)

func secSplitPeople(text string) (ids []uint, guests []string) {
	for _, n := range secPeopleSep.Split(text, -1) {
		n = strings.TrimSpace(n)
		if n == "" {
			continue
		}
		found := secUsecase.FindPeople(n)
		if len(found) > 0 {
			ids = append(ids, found[0].ID)
		} else {
			guests = append(guests, n)
		}
	}
	return ids, guests
}

func secIDOf(f fields, key string) uint { id, _ := num(f[key]); return id }

// ---------------------------------------------------------------- the flows

func secretariatFlows() []flowDef {
	anyOp := operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled, opModel.OperationStatusCompleted)
	return []flowDef{
		// ============================================================ actions
		{
			ID: "sec-minutes", Title: "Write the minutes of a meeting", Who: secretaryWho,
			Keywords: []string{"write the minutes", "write minutes", "take minutes", "minutes of", "file the minutes", "record the meeting", "minutes"},
			Fields: []fieldDef{
				{Key: "title", Kind: model.KindText, Prompt: "What was the meeting called? (or give a title: line below)", Optional: true, SkipLabel: "Use the title I type below", Check: checkName(160, "title")},
				{Key: "lines", Kind: model.KindText, Prompt: "Type what happened, one line each, joined with // : present: Mia, Tom // discussed: venue // decided: use the Lekki gate // action: Mia - confirm radios - Friday",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						v = strings.TrimSpace(strings.ReplaceAll(v, "//", "\n"))
						if v == "" {
							return "", errors.New("Type at least one line, like: decided: use the Lekki gate")
						}
						return v, nil
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				res, err := secUsecase.PreviewMinutes(actorOf(f).ID, secUsecase.MinutesIn{Title: answered(f, "title"), Lines: f["lines"]})
				if err != nil {
					return []string{"I cannot file these yet: " + err.Error()}
				}
				p := res.Parsed
				lines := []string{fmt.Sprintf("File minutes with %d present, %d decision(s) and %d action(s).", len(p.Present)+len(p.Guests), len(p.Decisions), len(p.Actions))}
				for _, a := range p.Actions {
					who := a.OwnerName
					if who == "" {
						who = "nobody yet"
					}
					lines = append(lines, "Action: "+who+": "+a.Text+secDue(a.Due))
				}
				for _, w := range p.Warnings {
					lines = append(lines, "Note: "+w)
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := secUsecase.BuildMinutes(actor, secUsecase.MinutesIn{Title: answered(f, "title"), Lines: f["lines"]})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + res.Message, "The people who were given actions were told."},
					Follow: []model.Option{{Value: "sec-open-follow", Label: "Show the open actions", Flow: "sec-open-actions"}}}, nil
			},
		},
		{
			ID: "sec-add-action", Title: "Give someone an action", Who: secretaryWho,
			Keywords: []string{"give an action", "assign an action", "new action", "add an action", "action for", "ask someone to", "remind someone to"},
			Fields: []fieldDef{
				{Key: "person", Kind: model.KindPerson, Prompt: "Who should do it? Type a name to search."},
				{Key: "text", Kind: model.KindText, Prompt: "What must they do?", Check: checkName(500, "action")},
				{Key: "due", Kind: model.KindDate, Prompt: "By when? (optional)", Optional: true, SkipLabel: "No date", Options: dueOptions,
					Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) }},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				l := fmt.Sprintf("Give %s the action: %s", personName(db, f["person"]), f["text"])
				if d := answered(f, "due"); d != "" {
					l += " (by " + prettyDate(d) + ")"
				}
				return []string{l, "They get a notice, a nudge the day before, and a chase if it is late. The Admin is told if it goes badly overdue."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				a, err := secUsecase.AddAction(actor, secUsecase.ActionIn{Text: f["text"], OwnerID: secIDOf(f, "person"), Due: answered(f, "due")})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + a.OwnerName + " has been given the action."}}, nil
			},
		},
		{
			ID: "sec-plan-meeting", Title: "Plan a meeting", Who: secretaryWho,
			Keywords: []string{"plan a meeting", "schedule a meeting", "set a meeting", "call a meeting", "new meeting", "arrange a meeting", "book a meeting"},
			Fields: []fieldDef{
				{Key: "title", Kind: model.KindText, Prompt: "What is the meeting about? (its title)", Check: checkName(160, "title")},
				{Key: "date", Kind: model.KindDate, Prompt: "Which day?", Options: dueOptions, Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) }},
				{Key: "time", Kind: model.KindTime, Prompt: "At what time? (for example 10:00 or 2 pm)", Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseTime(v) }},
				{Key: "people", Kind: model.KindText, Prompt: "Who should come? Type names separated by commas.", Check: checkName(400, "names")},
				{Key: "venue", Kind: model.KindText, Prompt: "Where? (optional)", Optional: true, SkipLabel: "Venue to be told", Check: checkName(160, "venue")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				ids, guests := secSplitPeople(f["people"])
				when := f["date"] + " " + f["time"]
				lines := []string{fmt.Sprintf("Plan “%s” on %s at %s with %d invited.", f["title"], prettyDate(f["date"]), f["time"], len(ids)+len(guests))}
				if len(guests) > 0 {
					lines = append(lines, "Guests with no account (written in the minutes only): "+strings.Join(guests, ", "))
				}
				if cl, err := secUsecase.PreviewClash(when, 60, ids); err == nil {
					for _, c := range cl.Clashes {
						lines = append(lines, "Note: "+c.Person+" "+c.Why+".")
					}
					if cl.Suggestion != "" {
						lines = append(lines, "The nearest time when nobody clashes: "+cl.Suggestion+".")
					}
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ids, guests := secSplitPeople(f["people"])
				v, _, err := secUsecase.CreateMeeting(actor, secUsecase.MeetingIn{Title: f["title"], StartsAt: f["date"] + " " + f["time"], Venue: answered(f, "venue"),
					PeopleIDs: ids, Guests: guests, Force: true})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. The meeting is planned and %d people were invited. They will tap Coming or Cannot come.", len(v.People))}}, nil
			},
		},
		{
			ID: "sec-send-notice", Title: "Send a notice to people", Who: secretaryWho,
			Keywords: []string{"send a notice", "send notice", "circular", "notify everyone", "announce", "announcement", "send a circular"},
			Fields: []fieldDef{
				{Key: "title", Kind: model.KindText, Prompt: "What is the notice called?", Check: checkName(200, "title")},
				{Key: "body", Kind: model.KindText, Prompt: "Type the notice.", Check: checkName(2000, "notice")},
				{Key: "audience", Kind: model.KindChoice, Prompt: "Who is it for?", Options: secAudienceOptions},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{fmt.Sprintf("Send the notice “%s”.", f["title"]), "You will see who has read it, and can remind only the ones who have not."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				n, msg, err := secUsecase.SendNotice(actor, f["title"], f["body"], f["audience"])
				if err != nil {
					return result{}, err
				}
				_ = n
				return result{Messages: []string{"Done. " + msg}}, nil
			},
		},
		{
			ID: "sec-draft-letter", Title: "Draft a letter or memo", Who: secretaryWho,
			Keywords: []string{"draft a letter", "write a letter", "letter to", "write to", "draft a memo", "new letter", "prepare a letter", "operation order"},
			Fields: []fieldDef{
				{Key: "template", Kind: model.KindChoice, Prompt: "Which kind of letter?", Options: secTemplateOptions},
				{Key: "operation", Kind: model.KindChoice, Prompt: "About which operation?", Options: anyOp, When: secNeedsOp},
				{Key: "to", Kind: model.KindText, Prompt: "Who is it to? (name or office)", Optional: true, SkipLabel: "Fill it in later", Check: checkName(200, "name")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				l := "Draft a " + f["template"] + " letter"
				if f["operation"] != "" {
					l += " for " + opName(db, f["operation"])
				}
				return []string{l + ". I fill it from the records; you finish and send it for approval.", "Only the Admin can approve a letter."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				d, err := secUsecase.DraftDocument(actor, secUsecase.DocIn{Template: f["template"], OperationID: opID(f), To: answered(f, "to")})
				if err != nil {
					return result{}, err
				}
				msgs := []string{"Done. A draft is saved: " + d.Subject + "."}
				if len(d.Missing) > 0 {
					msgs = append(msgs, "Blanks still to fill: "+strings.Join(d.Missing, ", ")+". Open Letters to finish it.")
				} else {
					msgs = append(msgs, "Open Letters to read it and send it for approval.")
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "sec-approve", Title: "Approve a letter", Who: adminOnlyWho,
			Keywords: []string{"approve a letter", "approve the letter", "letters waiting", "letter for approval", "approve letter", "sign the letter", "send back the letter"},
			Fields: []fieldDef{
				{Key: "doc", Kind: model.KindChoice, Prompt: "Which letter?", Options: secAwaitingOptions},
				{Key: "decision", Kind: model.KindChoice, Prompt: "What do you decide?", Options: fixedOptions(model.Option{Value: "approve", Label: "Approve it (it is numbered and sent)"}, model.Option{Value: "back", Label: "Send it back with a note"})},
				{Key: "note", Kind: model.KindText, Prompt: "What should change?", When: func(f fields) bool { return f["decision"] == "back" }, Check: checkName(250, "note")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				if f["decision"] == "back" {
					return []string{"Send the letter back to the Secretary: " + f["note"]}
				}
				return []string{"Approve the letter. It gets its reference number and is sealed; a circular goes out to its people."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				id := secIDOf(f, "doc")
				if f["decision"] == "back" {
					if err := secUsecase.ReturnDocument(actor, id, f["note"]); err != nil {
						return result{}, err
					}
					return result{Messages: []string{"Done. It was sent back to the Secretary."}}, nil
				}
				_, msg, err := secUsecase.ApproveDocument(actor, id)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + msg}}, nil
			},
		},
		{
			ID: "sec-log-letter", Title: "Log a letter we received", Who: secretaryWho,
			Keywords: []string{"log a letter", "received a letter", "we received a letter", "incoming letter", "enter a letter", "register a letter", "letter from"},
			Fields: []fieldDef{
				{Key: "party", Kind: model.KindText, Prompt: "Who is the letter from?", Check: checkName(160, "name")},
				{Key: "subject", Kind: model.KindText, Prompt: "What is it about?", Check: checkName(200, "subject")},
				{Key: "person", Kind: model.KindPerson, Prompt: "Who should deal with it? (optional)", Optional: true, SkipLabel: "Nobody yet"},
				{Key: "due", Kind: model.KindDate, Prompt: "Reply by when? (optional)", Optional: true, SkipLabel: "No date", Options: dueOptions,
					Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) }},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				l := fmt.Sprintf("Enter the letter from %s about “%s” in the register.", f["party"], f["subject"])
				if p := answered(f, "person"); p != "" {
					l += " Pass it to " + personName(db, p) + "."
				}
				return []string{l, "It gets the next incoming number."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				e, err := secUsecase.LogIncoming(actor, secUsecase.RegisterIn{Party: f["party"], Subject: f["subject"], WithUserID: secIDOf(f, "person"), ReplyDue: answered(f, "due")})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. Entered as " + e.RefCode + "."}}, nil
			},
		},
		{
			ID: "sec-remind-unread", Title: "Remind the people who have not read a notice", Who: secretaryWho,
			Keywords: []string{"remind unread", "remind them to read", "remind the ones", "chase the notice", "have not read", "remind about the notice"},
			Fields:   []fieldDef{{Key: "notice", Kind: model.KindChoice, Prompt: "Which notice?", Options: secNoticeOptions}},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Remind only the people who have not opened that notice yet (not the ones who have)."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				n, err := secUsecase.RemindUnread(actor, secIDOf(f, "notice"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. I reminded %d people.", n)}}, nil
			},
		},

		// ============================================================ look-ups
		{
			ID: "sec-brief", Title: "My desk today (morning view)", Who: secretaryWho,
			Keywords: []string{"morning view", "my desk", "brief me", "what is on today", "whats on today", "my day secretary", "secretary view", "what needs my attention secretary"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				lines, fixes := secretaryOpening(actor)
				if len(lines) == 0 {
					lines = []string{"Nothing needs your attention right now."}
				}
				return result{Messages: lines, Follow: fixes}, nil
			},
		},
		{
			ID: "sec-open-actions", Title: "What actions are still open?", Who: secretaryWho,
			Keywords: []string{"open actions", "still open", "overdue actions", "what is overdue", "actions overdue", "pending actions", "outstanding actions", "what actions are open"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				as, err := secUsecase.ListActions(actor, secUsecase.ActionFilter{})
				if err != nil {
					return result{}, err
				}
				if len(as) == 0 {
					return result{Messages: []string{"No action is open. Everything given out has been done."}}, nil
				}
				msgs := []string{fmt.Sprintf("%d action(s) are open:", len(as))}
				for i, a := range as {
					if i >= 15 {
						msgs = append(msgs, fmt.Sprintf("…and %d more (see Actions).", len(as)-15))
						break
					}
					line := fmt.Sprintf("• %s: %s%s", a.OwnerName, a.Text, secDue(a.DueDate))
					if a.Overdue {
						line += fmt.Sprintf("  (OVERDUE %d day(s))", a.DaysOverdue)
					}
					msgs = append(msgs, line)
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "sec-find", Title: "Look something up in the records", Who: everyoneWho,
			Keywords: []string{"what did we decide", "what was decided", "look up in the records", "search the records", "find in the records", "in the minutes", "who was at the", "decided about"},
			Fields:   []fieldDef{{Key: "q", Kind: model.KindText, Prompt: "What are you looking for? (for example: Lekki gate)", Check: checkName(200, "question")}},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				f["q"] = text
				return nil
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				hits, msg := secUsecase.Search(actor, f["q"])
				if len(hits) == 0 {
					return result{Messages: []string{msg}}, nil
				}
				msgs := []string{fmt.Sprintf("I found %d match(es):", len(hits))}
				for i, h := range hits {
					if i >= 6 {
						break
					}
					line := "• " + h.Title
					if h.Ref != "" {
						line += " (" + h.Ref + ")"
					}
					if h.Snippet != "" {
						line += ": " + h.Snippet
					}
					msgs = append(msgs, line)
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "sec-who-read", Title: "Who has not read a notice?", Who: secretaryWho,
			Keywords: []string{"who has not read", "who hasnt read", "who have not read", "unread notice", "read receipts", "who read the notice", "who has read"},
			Fields:   []fieldDef{{Key: "notice", Kind: model.KindChoice, Prompt: "Which notice?", Options: secNoticeOptions}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				r, err := secUsecase.NoticeReaders(actor, secIDOf(f, "notice"))
				if err != nil {
					return result{}, err
				}
				msgs := []string{fmt.Sprintf("“%s”: %d of %d have read it.", r.Notice.Title, len(r.Read), r.Total)}
				if len(r.Unread) > 0 {
					names := r.Unread
					more := ""
					if len(names) > 20 {
						more, names = fmt.Sprintf(" and %d more", len(names)-20), names[:20]
					}
					msgs = append(msgs, "Not read yet: "+strings.Join(names, ", ")+more+".")
					return result{Messages: msgs, Follow: []model.Option{{Value: "sec-remind", Label: "Remind them", Flow: "sec-remind-unread", Fields: map[string]string{"notice": idText(r.Notice.ID)}}}}, nil
				}
				return result{Messages: append(msgs, "Everyone has read it.")}, nil
			},
		},
		{
			ID: "sec-waiting", Title: "Which letters are waiting for a reply?", Who: secretaryWho,
			Keywords: []string{"waiting for a reply", "replies awaited", "unanswered letters", "letters waiting", "letters unanswered", "no reply", "awaiting reply"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				es, err := secUsecase.ListRegister(actor, "", "", true, "")
				if err != nil {
					return result{}, err
				}
				if len(es) == 0 {
					return result{Messages: []string{"No letter is waiting for a reply."}}, nil
				}
				msgs := []string{fmt.Sprintf("%d letter(s) are waiting:", len(es))}
				for i, e := range es {
					if i >= 12 {
						break
					}
					line := fmt.Sprintf("• %s from %s: %s", e.RefCode, e.Party, e.Subject)
					if e.WithName != "" {
						line += " (with " + e.WithName + ")"
					}
					if e.PhotoURL != nil && *e.PhotoURL != "" {
						line += " (photo attached)"
					}
					if e.ReplyLate {
						line += "  REPLY OVERDUE"
					}
					msgs = append(msgs, line)
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "sec-op-file", Title: "The file of an operation", Who: secretaryWho,
			Keywords: []string{"operation file", "file of the operation", "file for the operation", "show the file", "operation pack", "file on"},
			Fields:   []fieldDef{{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: anyOp}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				of, err := secUsecase.OperationFile(actor, opID(f))
				if err != nil {
					return result{}, err
				}
				msgs := []string{fmt.Sprintf("%s file: %d people, %d checked in, %d incident(s), %d routine checks (%d with an issue).", of.Name, len(of.Roster), len(of.Attendance), len(of.Incidents), of.ChecksOK+of.ChecksBad, of.ChecksBad)}
				if len(of.StillOut) > 0 {
					parts := []string{}
					for _, h := range of.StillOut {
						parts = append(parts, fmt.Sprintf("%d %s", h.N, h.Item))
					}
					msgs = append(msgs, "Equipment still out: "+strings.Join(parts, ", ")+".")
				}
				msgs = append(msgs, "Open Operation File to read and print the whole pack.")
				return result{Messages: msgs}, nil
			},
		},

		// ============================================================ for everyone
		{
			ID: "sec-my-actions", Title: "What actions have I been given?", Who: everyoneWho,
			Keywords: []string{"my actions", "what must i do", "what have i been given", "my tasks", "actions for me", "my to do"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				as, err := secUsecase.MyActions(actorOf(f))
				if err != nil {
					return result{}, err
				}
				var open []secUsecase.ActionView
				for _, a := range as {
					if a.Status == secModel.ActionOpen {
						open = append(open, a)
					}
				}
				if len(open) == 0 {
					return result{Messages: []string{"You have no open action."}}, nil
				}
				msgs := []string{fmt.Sprintf("You have %d open action(s):", len(open))}
				for _, a := range open {
					line := "• " + a.Text + secDue(a.DueDate)
					if a.Overdue {
						line += "  (OVERDUE)"
					}
					msgs = append(msgs, line)
				}
				return result{Messages: msgs, Follow: []model.Option{{Value: "sec-done-follow", Label: "I have finished one", Flow: "sec-done"}}}, nil
			},
		},
		{
			ID: "sec-done", Title: "I have finished an action", Who: everyoneWho,
			Keywords: []string{"i have finished", "i finished", "action done", "mark done", "i have done", "completed my action", "done with"},
			Fields: []fieldDef{
				{Key: "action", Kind: model.KindChoice, Prompt: "Which action is done?", Options: secMyActionOptions},
				optNote("note", "A short note? (optional)"),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Mark that action as done. The Secretary is told."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if _, err := secUsecase.MarkDone(actor, secIDOf(f, "action"), answered(f, "note")); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. Thank you: it is marked as finished."}}, nil
			},
		},
		{
			ID: "sec-my-invites", Title: "Which meetings am I invited to?", Who: everyoneWho,
			Keywords: []string{"my meetings", "am i invited", "meeting invitation", "invitations", "meetings for me", "which meetings", "next meeting"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ms, err := secUsecase.MyInvitations(actorOf(f))
				if err != nil {
					return result{}, err
				}
				if len(ms) == 0 {
					return result{Messages: []string{"You have no meeting coming up."}}, nil
				}
				msgs := []string{fmt.Sprintf("You are invited to %d meeting(s):", len(ms))}
				var follow []model.Option
				for _, m := range ms {
					state := map[string]string{"coming": "you said you are coming", "cannot": "you said you cannot come", "pending": "you have not answered yet"}[m.MyReply]
					msgs = append(msgs, fmt.Sprintf("• %s, %s, %s (%s)", m.Title, whenText(m.StartsAt), orVenue(m.Venue), state))
					if m.MyReply == "pending" || m.MyReply == "" {
						follow = append(follow, model.Option{Value: "sec-reply-" + idText(m.ID), Label: "Answer: " + m.Title, Flow: "sec-reply", Fields: map[string]string{"meeting": idText(m.ID)}})
					}
				}
				return result{Messages: msgs, Follow: follow}, nil
			},
		},
		{
			ID: "sec-reply", Title: "Answer a meeting invitation", Who: everyoneWho,
			Keywords: []string{"i am coming", "i cannot come", "i can not come", "reply to the meeting", "answer the invitation", "i will attend", "i wont be there", "coming to the meeting"},
			Fields: []fieldDef{
				{Key: "meeting", Kind: model.KindChoice, Prompt: "Which meeting?", Options: secMyInvitationOptions},
				{Key: "reply", Kind: model.KindChoice, Prompt: "Will you come?", Options: fixedOptions(model.Option{Value: "coming", Label: "Yes, I am coming"}, model.Option{Value: "cannot", Label: "No, I cannot come"})},
				{Key: "reason", Kind: model.KindText, Prompt: "Why can you not come?", When: func(f fields) bool { return f["reply"] == "cannot" }, Check: checkName(250, "reason")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				if f["reply"] == "cannot" {
					return []string{"Tell the Secretary you cannot come: " + f["reason"]}
				}
				return []string{"Tell the Secretary you are coming."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if _, err := secUsecase.Reply(actor, secIDOf(f, "meeting"), f["reply"], f["reason"]); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The Secretary has your answer."}}, nil
			},
		},
		{
			ID: "sec-my-notices", Title: "Do I have notices to read?", Who: everyoneWho,
			Keywords: []string{"my notices", "notices for me", "any notice", "new notice", "unread notices", "notices to read", "circulars for me"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ns, err := secUsecase.MyNotices(actorOf(f))
				if err != nil {
					return result{}, err
				}
				var unread []secUsecase.NoticeView
				for _, n := range ns {
					if !n.Read {
						unread = append(unread, n)
					}
				}
				if len(unread) == 0 {
					return result{Messages: []string{"You have read all your notices."}}, nil
				}
				msgs := []string{fmt.Sprintf("You have %d notice(s) you have not read:", len(unread))}
				for _, n := range unread {
					msgs = append(msgs, "• "+n.Title)
				}
				return result{Messages: append(msgs, "Open the “For you” card on your home screen to read them.")}, nil
			},
		},
	}
}

func secDue(d string) string {
	if d == "" {
		return ""
	}
	return " (by " + prettyDate(d) + ")"
}

func orVenue(v string) string {
	if v == "" {
		return "venue to be told"
	}
	return v
}

// ---------------------------------------------------------------- opening lines

// secretaryOpening: what is on the Secretary's (or Admin's) desk, with a tap to deal with it.
func secretaryOpening(actor userModel.Users) ([]string, []model.Option) {
	b, err := secUsecase.MorningView(actor)
	if err != nil {
		return nil, nil
	}
	var lines []string
	var fixes []model.Option
	if n := len(b.MeetingsToday); n > 0 {
		lines = append(lines, fmt.Sprintf("• %d meeting(s) today.", n))
	}
	if n := len(b.ActionsOverdue); n > 0 {
		lines = append(lines, fmt.Sprintf("• %d action(s) are overdue.", n))
		fixes = append(fixes, model.Option{Value: "fix-open", Label: "Show the open actions", Flow: "sec-open-actions"})
	}
	if n := len(b.NoOwner); n > 0 {
		lines = append(lines, fmt.Sprintf("• %d action(s) have no owner.", n))
	}
	if n := len(b.Awaiting); n > 0 {
		lines = append(lines, fmt.Sprintf("• %d letter(s) wait for the Admin's approval.", n))
		if secUsecase.IsAdmin(actor) {
			fixes = append(fixes, model.Option{Value: "fix-approve", Label: "Approve the letters", Flow: "sec-approve"})
		}
	}
	if n := len(b.Waiting); n > 0 {
		lines = append(lines, fmt.Sprintf("• %d letter(s) are waiting for a reply.", n))
		fixes = append(fixes, model.Option{Value: "fix-waiting", Label: "Show the letters waiting", Flow: "sec-waiting"})
	}
	if n := len(b.UnreadNotices); n > 0 {
		lines = append(lines, fmt.Sprintf("• %d notice(s) still have people who have not read them.", n))
		fixes = append(fixes, model.Option{Value: "fix-unread", Label: "Remind the ones who have not read", Flow: "sec-remind-unread"})
	}
	for _, s := range b.Starting {
		lines = append(lines, "• "+s+".")
	}
	for _, n := range b.Notes {
		if !strings.Contains(strings.Join(lines, " "), n) {
			lines = append(lines, "• "+n)
		}
	}
	return lines, fixes
}

// personalOpening: what is addressed to this person (actions, invitations, notices), with a tap to answer.
func personalOpening(actor userModel.Users) ([]string, []model.Option) {
	s := secUsecase.Summary(actor)
	var lines []string
	var fixes []model.Option
	if s.OpenActions > 0 {
		l := fmt.Sprintf("• You have %d open action(s)", s.OpenActions)
		if s.Overdue > 0 {
			l += " (" + strconv.Itoa(s.Overdue) + " overdue)"
		}
		lines = append(lines, l+".")
		fixes = append(fixes, model.Option{Value: "fix-my-actions", Label: "Show my actions", Flow: "sec-my-actions"})
	}
	if s.Unanswered > 0 {
		lines = append(lines, fmt.Sprintf("• %d meeting invitation(s) wait for your answer.", s.Unanswered))
		fixes = append(fixes, model.Option{Value: "fix-my-invites", Label: "Answer my invitations", Flow: "sec-my-invites"})
	}
	if s.UnreadNotices > 0 {
		lines = append(lines, fmt.Sprintf("• %d notice(s) you have not read.", s.UnreadNotices))
		fixes = append(fixes, model.Option{Value: "fix-my-notices", Label: "Show my notices", Flow: "sec-my-notices"})
	}
	return lines, fixes
}

// secretaryFirst picks a flow for sentences that belong to the Secretary's desk before the general matching
// (so "minutes of Tuesday" or "what did we decide about the gate" are not taken for something else).
var (
	secMinutesRe = regexp.MustCompile(`\b(minutes|minute the meeting)\b`)
	secDecideRe  = regexp.MustCompile(`\b(what did we decide|what was decided|what have we decided|decided about|decision about|what was agreed)\b`)
	secLetterRe  = regexp.MustCompile(`\b(draft|write|prepare|compose)\b.*\b(letter|memo)\b|\bletter to\b`)
	secMeetRe    = regexp.MustCompile(`\b(plan|schedule|set up|set|call|arrange|book)\b.*\bmeeting\b`)
	secReadRe    = regexp.MustCompile(`\b(who has not read|who hasnt read|who have not read|who has read|read receipts)\b`)
	secDeskRe    = regexp.MustCompile(`\b(morning view|my desk|brief me)\b`)
	secOverdueRe = regexp.MustCompile(`\b(overdue|open|outstanding|pending) actions?\b|\bwhat is still open\b`)
	secMyActRe   = regexp.MustCompile(`\b(my actions|what must i do|my tasks|actions for me)\b`)
	secReplyRe   = regexp.MustCompile(`\b(i am coming|i cannot come|i can not come|i will not come|coming to the meeting)\b`)
	secApproveRe = regexp.MustCompile(`\bapprove\b.*\b(letter|memo|circular)\b|\bletters? (waiting|for approval)\b`)
)

func secretaryFirst(db *gorm.DB, actor userModel.Users, text string) *flowDef {
	n := normalise(text)
	pick := func(id string) *flowDef {
		if fl := findFlow(id); fl != nil && allowedFor(db, actor, fl) {
			return fl
		}
		return nil
	}
	switch {
	case secReplyRe.MatchString(n):
		return pick("sec-reply")
	case secMyActRe.MatchString(n):
		return pick("sec-my-actions")
	case secDecideRe.MatchString(n):
		return pick("sec-find")
	}
	if !secUsecase.IsSecretary(actor) {
		return nil
	}
	switch {
	case secApproveRe.MatchString(n):
		return pick("sec-approve")
	case secReadRe.MatchString(n) && !strings.Contains(n, "broadcast"):
		return pick("sec-who-read")
	case secMinutesRe.MatchString(n):
		return pick("sec-minutes")
	case secLetterRe.MatchString(n):
		return pick("sec-draft-letter")
	case secMeetRe.MatchString(n):
		return pick("sec-plan-meeting")
	case secDeskRe.MatchString(n):
		return pick("sec-brief")
	case secOverdueRe.MatchString(n):
		return pick("sec-open-actions")
	}
	return nil
}
