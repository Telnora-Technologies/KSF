package usecase

// Slice C, Secretariat: the corrections and clean-ups the Secretary does on the screens, now also by the
// Assistant. Nothing is ever deleted: a record is "withdrawn with a reason", and the reason is kept.
// Same Who as the other Secretary flows (Secretary or Admin); the server functions check the role again and need
// the real actor, so Execute always uses the actor it is given.

import (
	"fmt"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, sliceCSecretariatFlows()...)
}

func scMeeting(db *gorm.DB, f fields) (secModel.Meeting, bool) {
	var m secModel.Meeting
	id := secIDOf(f, "meeting")
	if id == 0 || db.First(&m, id).Error != nil {
		return m, false
	}
	return m, true
}

func scAction(db *gorm.DB, f fields) (secModel.Action, bool) {
	var a secModel.Action
	id := secIDOf(f, "action")
	if id == 0 || db.First(&a, id).Error != nil {
		return a, false
	}
	return a, true
}

func scOwnerName(db *gorm.DB, a secModel.Action) string {
	if a.OwnerID != 0 {
		return personName(db, idText(a.OwnerID))
	}
	if a.OwnerText != "" {
		return a.OwnerText
	}
	return "nobody yet"
}

// scHeldIDs works out who is recorded as present: the invited accounts only (the server function updates the
// invitation list). names holds anyone typed who is not on the invitation, so the summary can say so.
func scHeldIDs(db *gorm.DB, f fields) (ids []uint, notInvited []string) {
	invited := scPeopleOf(db, secIDOf(f, "meeting"))
	has := map[uint]bool{}
	for _, p := range invited {
		has[p.UserID] = true
	}
	seen := map[uint]bool{}
	add := func(id uint) {
		if has[id] && !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	switch f["who"] {
	case "all":
		for _, p := range invited {
			add(p.UserID)
		}
	case "coming":
		for _, p := range invited {
			if p.Reply == secModel.ReplyComing {
				add(p.UserID)
			}
		}
	case "typed":
		typed, guests := secSplitPeople(f["people"])
		for _, id := range typed {
			if has[id] {
				add(id)
			} else {
				notInvited = append(notInvited, personName(db, idText(id)))
			}
		}
		notInvited = append(notInvited, guests...)
	}
	return ids, notInvited
}

func sliceCSecretariatFlows() []flowDef {
	return []flowDef{
		// ============================================================ meetings
		{
			ID: "sec2-cancel-meeting", Title: "Cancel a planned meeting", Who: secretaryWho,
			Keywords: []string{"cancel a meeting", "cancel the meeting", "call off the meeting", "call off a meeting", "meeting is cancelled", "meeting is off"},
			Fields: []fieldDef{
				{Key: "meeting", Kind: model.KindChoice, Prompt: "Which meeting?", Options: scPlannedMeetingOptions},
				scReasonField("Why is it cancelled? The people invited are told this.", "The reason goes into the notice each invited person receives and stays in the record."),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				m, ok := scMeeting(db, f)
				if !ok {
					return []string{"Cancel that meeting."}
				}
				n := len(scPeopleOf(db, m.ID))
				lines := []string{fmt.Sprintf("Cancel “%s” (%s). Reason: %s", m.Title, scDay(m.StartsAt), f["reason"]),
					fmt.Sprintf("%s with an account will get a notice that it is cancelled, with your reason. Guests without an account are not told.", scCount(n, "invited person", "invited people")),
					"The meeting stays in the record as cancelled."}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				m, _ := scMeeting(db, f)
				n := len(scPeopleOf(db, m.ID))
				if _, err := secUsecase.CancelMeeting(actor, secIDOf(f, "meeting"), f["reason"]); err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. “%s” is cancelled and %s told.", m.Title, scCount(n, "person was", "people were"))}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				m, ok := scMeeting(db, f)
				if !ok {
					return []string{"Problem: I cannot find that meeting any more."}
				}
				if m.Status != secModel.MeetCancelled {
					return []string{"Problem: the meeting still shows as " + m.Status + "."}
				}
				if m.CancelReason != strings.TrimSpace(f["reason"]) {
					return []string{"Problem: the saved reason is different from what you gave."}
				}
				return []string{"“" + m.Title + "” is recorded as cancelled, reason: " + m.CancelReason + "."}
			},
		},
		{
			ID: "sec2-mark-held", Title: "Mark a meeting as held (and who was there)", Who: secretaryWho,
			Keywords: []string{"mark the meeting as held", "mark a meeting as held", "mark meeting held", "the meeting took place", "meeting was held", "meeting has been held"},
			Fields: []fieldDef{
				{Key: "meeting", Kind: model.KindChoice, Prompt: "Which meeting was held?", Options: scHeldCandidateOptions},
				{Key: "who", Kind: model.KindChoice, Prompt: "Who was present?", Why: "Only people on the invitation can be recorded here. For a detailed attendance, use a roll call.",
					Options: fixedOptions(model.Option{Value: "all", Label: "Everyone who was invited"},
						model.Option{Value: "coming", Label: "Only those who said they were coming"},
						model.Option{Value: "typed", Label: "I will type the names"},
						model.Option{Value: "none", Label: "Nobody (record that no one came)"})},
				{Key: "people", Kind: model.KindText, Prompt: "Who was there? Type the names, separated by commas.", Check: checkName(400, "names"), When: func(f fields) bool { return f["who"] == "typed" }},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				m, ok := scMeeting(db, f)
				if !ok {
					return []string{"Mark that meeting as held."}
				}
				ids, not := scHeldIDs(db, f)
				lines := []string{fmt.Sprintf("Mark “%s” (%s) as held, with %s recorded as present.", m.Title, scDay(m.StartsAt), scCount(len(ids), "person", "people"))}
				if len(not) > 0 {
					lines = append(lines, "Note: not on the invitation, so not recorded here: "+strings.Join(not, ", ")+".")
				}
				if len(ids) == 0 && f["who"] != "none" {
					lines = append(lines, "Note: nobody will be recorded as present.")
				}
				if m.Recurrence != "" {
					lines = append(lines, "This meeting repeats ("+m.Recurrence+"): the next one is planned automatically, starting with what is still open from this one.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ids, _ := scHeldIDs(db, f)
				v, err := secUsecase.MarkHeld(actor, secIDOf(f, "meeting"), ids)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. “%s” is marked as held with %s present.", v.Title, scCount(len(ids), "person", "people"))},
					Follow: []model.Option{{Value: "sec-minutes-follow", Label: "Write the minutes", Flow: "sec-minutes"}}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				m, ok := scMeeting(db, f)
				if !ok {
					return []string{"Problem: I cannot find that meeting any more."}
				}
				if m.Status != secModel.MeetHeld {
					return []string{"Problem: the meeting shows as " + m.Status + ", not held."}
				}
				ids, _ := scHeldIDs(db, f)
				var n int64
				db.Model(&secModel.MeetingPerson{}).Where("meeting_id = ? AND user_id <> 0 AND present = ?", m.ID, true).Count(&n)
				if int(n) != len(ids) {
					return []string{fmt.Sprintf("Problem: %d people show as present, not the %d you asked for.", n, len(ids))}
				}
				return []string{fmt.Sprintf("“%s” is recorded as held with %s present.", m.Title, scCount(int(n), "person", "people"))}
			},
		},

		// ============================================================ actions
		{
			ID: "sec2-reassign-action", Title: "Move an open action to someone else", Who: secretaryWho,
			Keywords: []string{"reassign an action", "reassign the action", "reassign action", "move the action to", "move an action to", "transfer the action", "change the owner of", "change who owns", "give the action to someone else"},
			Fields: []fieldDef{
				{Key: "action", Kind: model.KindChoice, Prompt: "Which action?", Options: secOpenActionOptions},
				{Key: "person", Kind: model.KindPerson, Prompt: "Who should take it over? Type a name to search."},
				{Key: "due", Kind: model.KindDate, Prompt: "A new date? (optional)", Optional: true, SkipLabel: "Keep the date", Options: dueOptions,
					Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) },
					Why:   "Changing the date counts as a postponement in the Secretary's patterns (what keeps slipping)."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				a, ok := scAction(db, f)
				if !ok {
					return []string{"Move that action to " + personName(db, f["person"]) + "."}
				}
				lines := []string{fmt.Sprintf("Move the action “%s” from %s to %s.", scShort(a.Text, 80), scOwnerName(db, a), personName(db, f["person"]))}
				if d := answered(f, "due"); d != "" {
					lines = append(lines, "New date: "+prettyDate(d)+".")
					if a.DueDate != "" && a.DueDate != d {
						lines = append(lines, "Note: moving the date counts as one postponement of this action.")
					}
				}
				if a.OwnerID != 0 && idText(a.OwnerID) == f["person"] && answered(f, "due") == "" {
					lines = append(lines, "Note: they already own it, so nothing would change. Give a new date or choose someone else.")
				}
				lines = append(lines, "The new owner is told, and the reminders start again for them.")
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				v, err := secUsecase.Reassign(actor, secIDOf(f, "action"), secIDOf(f, "person"), answered(f, "due"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. “%s” is now with %s.", scShort(v.Text, 60), v.OwnerName)}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				a, ok := scAction(db, f)
				if !ok {
					return []string{"Problem: I cannot find that action any more."}
				}
				if idText(a.OwnerID) != f["person"] {
					return []string{"Problem: the action does not show " + personName(db, f["person"]) + " as its owner."}
				}
				if d := answered(f, "due"); d != "" && a.DueDate != d {
					return []string{"Problem: the action shows the date " + prettyDate(a.DueDate) + ", not " + prettyDate(d) + "."}
				}
				line := "The action is with " + scOwnerName(db, a)
				if a.DueDate != "" {
					line += ", due " + prettyDate(a.DueDate)
				}
				return []string{line + "."}
			},
		},
		{
			ID: "sec2-withdraw-action", Title: "Withdraw an action (with a reason)", Who: secretaryWho,
			Keywords: []string{"withdraw an action", "withdraw the action", "withdraw action", "drop the action", "scrap the action", "cancel the action", "cancel an action"},
			Fields: []fieldDef{
				{Key: "action", Kind: model.KindChoice, Prompt: "Which action?", Options: secOpenActionOptions},
				scReasonField("Why is it withdrawn?", "The action stays in the record, marked withdrawn, with your reason. Nothing is deleted."),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				a, ok := scAction(db, f)
				if !ok {
					return []string{"Withdraw that action. Reason: " + f["reason"]}
				}
				lines := []string{fmt.Sprintf("Withdraw the action “%s” (with %s). Reason: %s", scShort(a.Text, 80), scOwnerName(db, a), f["reason"]),
					"It stays in the record as withdrawn. The owner is not sent a notice about this: tell them yourself if they need to know."}
				var waiting int64
				db.Model(&secModel.Action{}).Where("blocked_by_id = ? AND status = ?", a.ID, secModel.ActionOpen).Count(&waiting)
				if waiting > 0 {
					lines = append(lines, fmt.Sprintf("%s were waiting for it; they are released and told they can start.", scCount(int(waiting), "other action", "other actions")))
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := secUsecase.WithdrawAction(actor, secIDOf(f, "action"), f["reason"]); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The action is withdrawn and kept in the record with your reason."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				a, ok := scAction(db, f)
				if !ok {
					return []string{"Problem: I cannot find that action any more."}
				}
				if a.Status != secModel.ActionWithdrawn || a.Withdrawn != strings.TrimSpace(f["reason"]) {
					return []string{"Problem: the action shows as " + a.Status + ", not withdrawn with your reason."}
				}
				return []string{"The action is recorded as withdrawn, reason: " + a.Withdrawn + "."}
			},
		},

		// ============================================================ minutes
		{
			ID: "sec2-withdraw-minute", Title: "Withdraw filed minutes (with a reason)", Who: secretaryWho,
			Keywords: []string{"withdraw the minutes", "withdraw minutes", "withdraw the minute", "retract the minutes", "cancel the minutes", "scrap the minutes"},
			Fields: []fieldDef{
				{Key: "minute", Kind: model.KindChoice, Prompt: "Which minutes?", Options: scFiledMinuteOptions},
				scReasonField("Why are they withdrawn?", "The minutes stay in the record, marked withdrawn, with your reason. Nothing is deleted."),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var m secModel.Minute
				if id := secIDOf(f, "minute"); id == 0 || db.First(&m, id).Error != nil {
					return []string{"Withdraw those minutes. Reason: " + f["reason"]}
				}
				return []string{fmt.Sprintf("Withdraw the minutes %s “%s”. Reason: %s", m.RefCode, scShort(m.Title, 60), f["reason"]),
					"They stay in the record as withdrawn.",
					"Note: the decisions and actions that came out of them are NOT withdrawn. Withdraw those separately if they are wrong too."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := secUsecase.WithdrawMinute(actor, secIDOf(f, "minute"), f["reason"]); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The minutes are withdrawn and kept in the record with your reason."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var m secModel.Minute
				if db.First(&m, secIDOf(f, "minute")).Error != nil {
					return []string{"Problem: I cannot find those minutes any more."}
				}
				if m.Status != secModel.StatusWithdrawn || m.Withdrawn != strings.TrimSpace(f["reason"]) {
					return []string{"Problem: the minutes show as " + m.Status + ", not withdrawn with your reason."}
				}
				return []string{m.RefCode + " is recorded as withdrawn, reason: " + m.Withdrawn + "."}
			},
		},

		// ============================================================ the letter book (register)
		{
			ID: "sec2-update-register", Title: "Update a letter in the register (pass it on, answered, closed)", Who: secretaryWho,
			Keywords: []string{"update the register", "update a register entry", "update the letter book", "pass the letter to", "pass the incoming letter", "mark the letter answered", "mark the letter as answered", "mark the letter closed", "remind who has the letter"},
			Fields: []fieldDef{
				{Key: "entry", Kind: model.KindChoice, Prompt: "Which letter in the register?", Options: scRegisterOptions},
				{Key: "change", Kind: model.KindChoice, Prompt: "What do you want to do?",
					Options: fixedOptions(model.Option{Value: "with", Label: "Pass it to a person to deal with"},
						model.Option{Value: "answered", Label: "Mark it as answered"},
						model.Option{Value: "closed", Label: "Mark it as closed"},
						model.Option{Value: "remind", Label: "Remind the person who has it"})},
				{Key: "person", Kind: model.KindPerson, Prompt: "Who should deal with it? Type a name to search.", When: func(f fields) bool { return f["change"] == "with" }},
				{Key: "due", Kind: model.KindDate, Prompt: "Reply by when? (optional)", Optional: true, SkipLabel: "No date", Options: dueOptions,
					Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) },
					When:  func(f fields) bool { return f["change"] == "with" }},
				{Key: "notes", Kind: model.KindText, Prompt: "A short note for the record? (optional)", Optional: true, SkipLabel: "No note", Check: checkName(400, "note"),
					When: func(f fields) bool { return f["change"] != "remind" }},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var e secModel.RegisterEntry
				if id := secIDOf(f, "entry"); id == 0 || db.First(&e, id).Error != nil {
					return []string{"Update that letter."}
				}
				head := fmt.Sprintf("%s from %s: “%s” (now %s).", e.RefCode, e.Party, scShort(e.Subject, 60), e.Status)
				if e.PhotoURL != nil && *e.PhotoURL != "" {
					head += " A photo of the letter is attached."
				}
				switch f["change"] {
				case "with":
					l := fmt.Sprintf("Pass %s to %s to deal with.", head, personName(db, f["person"]))
					if d := answered(f, "due"); d != "" {
						l += " Reply by " + prettyDate(d) + "."
					}
					return []string{l, "They get a notice. The letter will show as “with” them."}
				case "remind":
					if e.WithUserID == 0 {
						return []string{head, "Note: this letter is not with anyone yet, so there is nobody to remind. Pass it to a person first."}
					}
					return []string{"Remind " + personName(db, idText(e.WithUserID)) + " about " + head, "They get a reminder notice. The letter itself does not change."}
				}
				return []string{"Mark " + head + " as " + f["change"] + ".", "The letter stays in the register."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				id := secIDOf(f, "entry")
				switch f["change"] {
				case "with":
					v, err := secUsecase.UpdateRegister(actor, id, secModel.RegWith, secIDOf(f, "person"), answered(f, "due"), answered(f, "notes"))
					if err != nil {
						return result{}, err
					}
					return result{Messages: []string{fmt.Sprintf("Done. %s is now with %s.", v.RefCode, personName(db, f["person"]))}}, nil
				case "remind":
					if err := secUsecase.RemindWith(actor, id); err != nil {
						return result{}, err
					}
					return result{Messages: []string{"Done. The person who has the letter was reminded."}}, nil
				}
				v, err := secUsecase.UpdateRegister(actor, id, f["change"], 0, "", answered(f, "notes"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. %s is marked as %s.", v.RefCode, v.Status)}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var e secModel.RegisterEntry
				if db.First(&e, secIDOf(f, "entry")).Error != nil {
					return []string{"Problem: I cannot find that letter in the register any more."}
				}
				switch f["change"] {
				case "with":
					if idText(e.WithUserID) != f["person"] || e.Status != secModel.RegWith {
						return []string{"Problem: the register does not show the letter as being with " + personName(db, f["person"]) + "."}
					}
					if d := answered(f, "due"); d != "" && e.ReplyDue != d {
						return []string{"Problem: the reply date shows " + prettyDate(e.ReplyDue) + ", not " + prettyDate(d) + "."}
					}
					return []string{e.RefCode + " is with " + personName(db, f["person"]) + "."}
				case "remind":
					return []string{"The reminder went to " + personName(db, idText(e.WithUserID)) + "; the letter is still " + e.Status + "."}
				}
				if e.Status != f["change"] {
					return []string{"Problem: the register shows the letter as " + e.Status + ", not " + f["change"] + "."}
				}
				return []string{e.RefCode + " is recorded as " + e.Status + "."}
			},
		},
		{
			ID: "sec2-withdraw-register", Title: "Withdraw a register entry (with a reason)", Who: secretaryWho,
			Keywords: []string{"withdraw a register entry", "withdraw the register entry", "withdraw from the register", "withdraw the incoming letter", "withdraw a logged letter", "remove a register entry"},
			Fields: []fieldDef{
				{Key: "entry", Kind: model.KindChoice, Prompt: "Which letter in the register?", Options: scRegisterOptions},
				scReasonField("Why is it withdrawn? (for example logged twice)", "The entry stays in the book, marked withdrawn, with your reason. Its number is not reused."),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var e secModel.RegisterEntry
				if id := secIDOf(f, "entry"); id == 0 || db.First(&e, id).Error != nil {
					return []string{"Withdraw that register entry. Reason: " + f["reason"]}
				}
				return []string{fmt.Sprintf("Withdraw %s from %s: “%s”. Reason: %s", e.RefCode, e.Party, scShort(e.Subject, 60), f["reason"]),
					"It stays in the register as withdrawn and no longer shows in the lists."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := secUsecase.WithdrawRegister(actor, secIDOf(f, "entry"), f["reason"]); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The entry is withdrawn and kept in the register with your reason."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var e secModel.RegisterEntry
				if db.First(&e, secIDOf(f, "entry")).Error != nil {
					return []string{"Problem: I cannot find that entry any more."}
				}
				if e.Withdrawn != strings.TrimSpace(f["reason"]) {
					return []string{"Problem: the entry is not marked withdrawn with your reason."}
				}
				return []string{e.RefCode + " is recorded as withdrawn, reason: " + e.Withdrawn + "."}
			},
		},

		// ============================================================ matters
		{
			ID: "sec2-matter-link", Title: "Link a record to a matter", Who: secretaryWho,
			Keywords: []string{"link to a matter", "link this to a matter", "link a record to a matter", "add to the matter", "put it in the matter", "attach to the matter", "link the meeting to the matter", "link the letter to the matter"},
			Fields: []fieldDef{
				{Key: "kind", Kind: model.KindChoice, Prompt: "What kind of record?",
					Options: fixedOptions(model.Option{Value: "meeting", Label: "A meeting"}, model.Option{Value: "action", Label: "An action"},
						model.Option{Value: "document", Label: "A letter or memo I wrote"}, model.Option{Value: "register", Label: "A letter in the register"})},
				{Key: "record", Kind: model.KindChoice, Prompt: "Which one?", Options: scRecordOptions},
				{Key: "matter", Kind: model.KindChoice, Prompt: "Link it to which matter?", Why: "A matter gathers every meeting, decision, action and letter about one subject in one place.",
					Options: func(db *gorm.DB, f fields) []model.Option {
						return append(scOpenMatterOptions(db, f), model.Option{Value: "0", Label: "No matter (take it out of its matter)"})
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				what := scKindWords(f["kind"])
				if f["matter"] == "0" {
					return []string{"Take the " + what + " out of its matter, so it belongs to none.", "Nothing else about it changes."}
				}
				var m secModel.Matter
				db.First(&m, secIDOf(f, "matter"))
				return []string{fmt.Sprintf("Link the %s to the matter “%s”.", what, m.Title), "It will then show in that matter's history. Nothing else about it changes."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := secUsecase.LinkRecord(actor, secIDOf(f, "matter"), f["kind"], secIDOf(f, "record")); err != nil {
					return result{}, err
				}
				if f["matter"] == "0" {
					return result{Messages: []string{"Done. It is no longer linked to any matter."}}, nil
				}
				return result{Messages: []string{"Done. It is linked to the matter."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				table := scMatterTables[f["kind"]]
				if table == "" {
					return []string{"Problem: I do not know that kind of record."}
				}
				var mid uint
				db.Table(table).Select("matter_id").Where("id = ?", secIDOf(f, "record")).Scan(&mid)
				if mid != secIDOf(f, "matter") {
					return []string{"Problem: the record is linked to matter number " + idText(mid) + ", not the one you chose."}
				}
				if mid == 0 {
					return []string{"The record belongs to no matter now."}
				}
				var m secModel.Matter
				db.First(&m, mid)
				return []string{"The record is linked to the matter “" + m.Title + "”."}
			},
		},
		{
			ID: "sec2-matter-close", Title: "Close a matter", Who: secretaryWho,
			Keywords: []string{"close a matter", "close the matter", "close this matter", "finish the matter", "end the matter", "matter is resolved"},
			Fields: []fieldDef{
				{Key: "matter", Kind: model.KindChoice, Prompt: "Which matter?", Options: scOpenMatterOptions},
				{Key: "closing", Kind: model.KindText, Prompt: "A closing note? (optional, for example how it ended)", Optional: true, SkipLabel: "No note", Check: checkName(250, "note")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var m secModel.Matter
				db.First(&m, secIDOf(f, "matter"))
				l := fmt.Sprintf("Close the matter “%s”.", m.Title)
				if c := answered(f, "closing"); c != "" {
					l += " Note: " + c
				}
				return []string{l, "All its records stay linked and can still be read. New records will no longer join it by themselves."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := secUsecase.CloseMatter(actor, secIDOf(f, "matter"), answered(f, "closing")); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The matter is closed."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var m secModel.Matter
				if db.First(&m, secIDOf(f, "matter")).Error != nil {
					return []string{"Problem: I cannot find that matter any more."}
				}
				if m.Status != secModel.MatterClosed {
					return []string{"Problem: the matter still shows as " + m.Status + "."}
				}
				return []string{"“" + m.Title + "” is recorded as closed."}
			},
		},

		// ============================================================ library
		{
			ID: "sec2-library-add", Title: "Add a document to the library", Who: secretaryWho,
			Keywords: []string{"add to the library", "add a library document", "add a document to the library", "put in the library", "save to the library", "new library document", "new standing document"},
			Fields: []fieldDef{
				{Key: "title", Kind: model.KindText, Prompt: "What is the document called?", Check: checkName(200, "title")},
				{Key: "category", Kind: model.KindText, Prompt: "Which section is it in? (for example Procedures)", Optional: true, SkipLabel: "No section", Check: checkName(60, "section")},
				{Key: "body", Kind: model.KindText, Prompt: "Type the text of the document.", Check: checkName(4000, "text")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{fmt.Sprintf("Add “%s” to the library%s (%d characters of text).", f["title"], func() string {
					if c := answered(f, "category"); c != "" {
						return ", section " + c
					}
					return ""
				}(), len([]rune(f["body"])))}
				var n int64
				db.Model(&secModel.LibraryItem{}).Where("active = ? AND LOWER(title) = ?", true, strings.ToLower(strings.TrimSpace(f["title"]))).Count(&n)
				if n > 0 {
					lines = append(lines, "Note: a library document with this title already exists. To change it, use “revise a library document” so the old version is kept.")
				}
				return append(lines, "Everyone in the force can read library documents. It starts at version 1.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				it, err := secUsecase.AddLibrary(actor, secUsecase.LibraryIn{Title: f["title"], Category: answered(f, "category"), Body: f["body"]})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. “%s” is in the library (version %d).", it.Title, it.Version)}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var it secModel.LibraryItem
				if db.Where("active = ? AND title = ?", true, strings.TrimSpace(f["title"])).Order("id DESC").First(&it).Error != nil {
					return []string{"Problem: I cannot find “" + f["title"] + "” in the library."}
				}
				if strings.TrimSpace(it.Body) != strings.TrimSpace(f["body"]) {
					return []string{"Problem: the saved text is different from what you typed."}
				}
				return []string{"“" + it.Title + "” is in the library as version " + fmt.Sprint(it.Version) + "."}
			},
		},
		{
			ID: "sec2-library-revise", Title: "Revise a library document (new version)", Who: secretaryWho,
			Keywords: []string{"revise the library", "revise a library document", "update the library document", "update a library document", "edit a library document", "revise a standing document", "new version of a library document"},
			Fields: []fieldDef{
				{Key: "item", Kind: model.KindChoice, Prompt: "Which library document?", Options: scLibraryOptions},
				{Key: "body", Kind: model.KindText, Prompt: "Type the new text (it replaces the old text).", Check: checkName(4000, "text")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var it secModel.LibraryItem
				if id := secIDOf(f, "item"); id == 0 || db.First(&it, id).Error != nil {
					return []string{"Revise that library document."}
				}
				return []string{fmt.Sprintf("Replace the text of “%s” (now version %d) with the new text. It becomes version %d.", it.Title, it.Version, it.Version+1),
					"The old version is kept in the history, not deleted."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				it, err := secUsecase.ReviseLibrary(actor, secIDOf(f, "item"), secUsecase.LibraryIn{Body: f["body"]})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. “%s” is now version %d.", it.Title, it.Version)}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var old secModel.LibraryItem
				if db.First(&old, secIDOf(f, "item")).Error != nil {
					return []string{"Problem: I cannot find that library document any more."}
				}
				var cur secModel.LibraryItem
				if db.Where("active = ? AND title = ?", true, old.Title).Order("version DESC").First(&cur).Error != nil {
					return []string{"Problem: I cannot find the new version."}
				}
				if cur.Version != old.Version+1 || strings.TrimSpace(cur.Body) != strings.TrimSpace(f["body"]) || old.Active {
					return []string{"Problem: the library does not show the new text as the current version."}
				}
				return []string{fmt.Sprintf("“%s” is at version %d; version %d is kept in the history.", cur.Title, cur.Version, old.Version)}
			},
		},

		// ============================================================ letters (documents)
		{
			ID: "sec2-submit-document", Title: "Send a draft letter for approval", Who: secretaryWho,
			Keywords: []string{"submit a draft", "submit the draft", "submit the letter", "send the draft for approval", "send the letter for approval", "send my draft for approval", "submit for approval", "send for approval"},
			Fields:   []fieldDef{{Key: "doc", Kind: model.KindChoice, Prompt: "Which draft?", Options: scDraftOptions}},
			Summary: func(db *gorm.DB, f fields) []string {
				var d secModel.Document
				if id := secIDOf(f, "doc"); id == 0 || db.First(&d, id).Error != nil {
					return []string{"Send that draft for approval."}
				}
				head := fmt.Sprintf("the %s “%s”", d.Kind, scShort(d.Subject, 60))
				var lines []string
				if scIsAdminID(db, actorOf(f).ID) || d.Kind == secModel.KindCircular {
					lines = append(lines, "Seal "+head+" now: it is numbered and sent at once, with no further approval.")
					if d.Kind == secModel.KindCircular {
						lines = append(lines, "A circular goes out to its people as a notice.")
					}
				} else {
					lines = append(lines, "Send "+head+" to the Admin for approval. Only the Admin can approve it; it is not sent until then.")
				}
				if strings.TrimSpace(d.Body) == "" {
					lines = append(lines, "Warning: it has no text yet, so it will be refused.")
				} else if strings.Contains(d.Body, "[") && scBracketRe.MatchString(d.Body) {
					lines = append(lines, "Warning: some blanks (words in square brackets) are not filled in yet, so it will be refused.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				_, msg, err := secUsecase.SubmitDocument(actor, secIDOf(f, "doc"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + msg}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var d secModel.Document
				if db.First(&d, secIDOf(f, "doc")).Error != nil {
					return []string{"Problem: I cannot find that document any more."}
				}
				switch d.Status {
				case secModel.DocAwaiting:
					return []string{"The " + d.Kind + " is now waiting for the Admin's approval."}
				case secModel.DocSealed:
					return []string{"The " + d.Kind + " is sealed as " + d.RefCode + "."}
				}
				return []string{"Problem: the " + d.Kind + " still shows as " + d.Status + "."}
			},
		},
		{
			ID: "sec2-withdraw-document", Title: "Withdraw a draft or submitted letter (with a reason)", Who: secretaryWho,
			Keywords: []string{"withdraw a letter", "withdraw the letter", "withdraw a draft", "withdraw the draft", "withdraw a memo", "withdraw the memo", "withdraw a circular", "withdraw the document"},
			Fields: []fieldDef{
				{Key: "doc", Kind: model.KindChoice, Prompt: "Which letter?", Options: scWithdrawableDocOptions},
				scReasonField("Why is it withdrawn?", "The letter stays in the record, marked withdrawn, with your reason. Nothing is deleted."),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var d secModel.Document
				if id := secIDOf(f, "doc"); id == 0 || db.First(&d, id).Error != nil {
					return []string{"Withdraw that letter. Reason: " + f["reason"]}
				}
				lines := []string{fmt.Sprintf("Withdraw the %s “%s” (%s). Reason: %s", d.Kind, scShort(d.Subject, 60), d.Status, f["reason"]),
					"It stays in the record as withdrawn."}
				if d.Status == secModel.DocAwaiting {
					lines = append(lines, "It is waiting for the Admin's approval: it will no longer be waiting there.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := secUsecase.WithdrawDocument(actor, secIDOf(f, "doc"), f["reason"]); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The letter is withdrawn and kept in the record with your reason."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var d secModel.Document
				if db.First(&d, secIDOf(f, "doc")).Error != nil {
					return []string{"Problem: I cannot find that document any more."}
				}
				if d.Status != secModel.DocWithdrawn || d.Withdrawn != strings.TrimSpace(f["reason"]) {
					return []string{"Problem: the " + d.Kind + " shows as " + d.Status + ", not withdrawn with your reason."}
				}
				return []string{"The " + d.Kind + " is recorded as withdrawn, reason: " + d.Withdrawn + "."}
			},
		},
	}
}
