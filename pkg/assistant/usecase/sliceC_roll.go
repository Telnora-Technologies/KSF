package usecase

// Slice C, attendance corrections (reopen a closed roll call, take someone off an open one, mark everyone) and the
// Admin's one-glance Secretariat desk.

import (
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, sliceCRollFlows()...)
}

func scTomorrow() string { return time.Now().In(secUsecase.WAT).AddDate(0, 0, 1).Format("2006-01-02") }

func scRoll(db *gorm.DB, f fields) (secModel.RollCall, bool) {
	var rc secModel.RollCall
	id := secIDOf(f, "call")
	if id == 0 || db.First(&rc, id).Error != nil {
		return rc, false
	}
	return rc, true
}

func scRollCounts(db *gorm.DB, id uint) (total, unmarked int64) {
	db.Model(&secModel.RollCallEntry{}).Scopes(secModel.NotRemoved).Where("roll_call_id = ?", id).Count(&total)
	db.Model(&secModel.RollCallEntry{}).Scopes(secModel.NotRemoved).Where("roll_call_id = ? AND status = ?", id, secModel.AttUnmarked).Count(&unmarked)
	return
}

func sliceCRollFlows() []flowDef {
	return []flowDef{
		{
			ID: "sec2-roll-reopen", Title: "Reopen a closed roll call (with a reason)", Who: secretaryWho,
			Keywords: []string{"reopen the roll call", "reopen a roll call", "reopen the attendance", "reopen attendance", "open the attendance again", "correct the attendance"},
			Fields: []fieldDef{
				{Key: "call", Kind: model.KindChoice, Prompt: "Which roll call?", Options: scClosedRollOptions},
				scReasonField("Why is it reopened?", "The reason is written in the audit log, so a later change to a closed attendance can always be explained."),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				rc, ok := scRoll(db, f)
				if !ok {
					return []string{"Reopen that roll call. Reason: " + f["reason"]}
				}
				return []string{fmt.Sprintf("Reopen the roll call “%s” (%s). Reason: %s", rc.Title, prettyDate(rc.Day), f["reason"]),
					"You can then mark people again. Close it again when you are done: anyone still unmarked is recorded as absent."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				v, err := secUsecase.ReopenRollCall(actor, secIDOf(f, "call"), f["reason"])
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. “%s” is open again: %d present, %d late, %d absent, %d excused.", v.Title, v.Counts.Present, v.Counts.Late, v.Counts.Absent, v.Counts.Excused)},
					Follow: []model.Option{{Value: "sec-roll-mark-follow", Label: "Mark people", Flow: "sec-roll-mark", Fields: map[string]string{"call": f["call"]}}}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				rc, ok := scRoll(db, f)
				if !ok {
					return []string{"Problem: I cannot find that roll call any more."}
				}
				if rc.Status != secModel.RollOpen {
					return []string{"Problem: the roll call still shows as " + rc.Status + "."}
				}
				return []string{"“" + rc.Title + "” is open again."}
			},
		},
		{
			ID: "sec2-roll-remove", Title: "Take someone off an open roll call", Who: secretaryWho,
			Keywords: []string{"remove from the roll call", "remove from the attendance", "take off the roll call", "take off the attendance", "remove someone from the roll call", "remove a name from the attendance"},
			Fields: []fieldDef{
				{Key: "call", Kind: model.KindChoice, Prompt: "Which roll call?", Options: secOpenRollOptions},
				{Key: "entry", Kind: model.KindChoice, Prompt: "Who should come off?", Options: scRemovableEntryOptions,
					Why: "Only the working list can be changed. People who checked in on their phone cannot be taken off: mark them absent instead."},
				{Key: "reason", Kind: model.KindText, Prompt: "Why are they taken off?", Check: checkName(200, "reason"),
					Why: "Nobody is deleted. They are withdrawn from the list with this reason, and the roll call keeps a record of it."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				rc, _ := scRoll(db, f)
				var e secModel.RollCallEntry
				name := "that person"
				if id := secIDOf(f, "entry"); id != 0 && db.First(&e, id).Error == nil {
					name = scEntryName(db, e)
				}
				return []string{fmt.Sprintf("Take %s off the open roll call “%s”. Reason: %s", name, rc.Title, f["reason"]),
					"They are withdrawn, not deleted: the roll call keeps their name, your name, the reason and the time in its record of removed people, but they are no longer counted and are not recorded as absent. If you meant that they did not come, mark them absent instead."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				v, err := secUsecase.RemoveEntry(actor, secIDOf(f, "call"), secIDOf(f, "entry"), f["reason"])
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. They are withdrawn from the roll call (not deleted; the reason is on record). It now counts %d people.", v.Counts.Total)}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var e secModel.RollCallEntry
				if db.First(&e, secIDOf(f, "entry")).Error != nil {
					return []string{"Problem: I cannot find that line any more."}
				}
				if e.RemovedAt == nil {
					return []string{"Problem: that person is still counted on the roll call."}
				}
				total, _ := scRollCounts(db, secIDOf(f, "call"))
				return []string{fmt.Sprintf("They are marked as removed (reason: %s) and are not counted; %d people remain on the list.", e.RemovedReason, total)}
			},
		},
		{
			ID: "sec2-roll-mark-all", Title: "Mark everyone on a roll call at once", Who: secretaryWho,
			Keywords: []string{"mark everyone present", "mark everybody present", "mark all present", "mark everyone absent", "mark everyone on the roll call", "mark the whole roll call"},
			Fields: []fieldDef{
				{Key: "call", Kind: model.KindChoice, Prompt: "Which roll call?", Options: secOpenRollOptions},
				{Key: "status", Kind: model.KindChoice, Prompt: "Mark them as?", Options: fixedOptions(model.Option{Value: "present", Label: "Present"}, model.Option{Value: "late", Label: "Late"},
					model.Option{Value: "absent", Label: "Absent"}, model.Option{Value: "excused", Label: "Excused (sent apologies)"})},
				{Key: "scope", Kind: model.KindChoice, Prompt: "Which people?", Why: "A quick way to work: mark everyone present, then fix the exceptions one by one.",
					Options: fixedOptions(model.Option{Value: "unmarked", Label: "Only the ones not marked yet"}, model.Option{Value: "everyone", Label: "Everyone, even the ones already marked"})},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				rc, ok := scRoll(db, f)
				if !ok {
					return []string{"Mark everyone as " + f["status"] + "."}
				}
				total, un := scRollCounts(db, rc.ID)
				if f["scope"] == "everyone" {
					lines := []string{fmt.Sprintf("Mark all %d people on “%s” as %s.", total, rc.Title, f["status"])}
					if total-un > 0 {
						lines = append(lines, fmt.Sprintf("Warning: %d of them are already marked, and those marks are replaced.", total-un))
					}
					return lines
				}
				lines := []string{fmt.Sprintf("Mark the %d people not marked yet on “%s” as %s.", un, rc.Title, f["status"]),
					"People already marked keep their mark."}
				if un == 0 {
					lines = append(lines, "Note: everyone is marked already, so nothing would change.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				v, err := secUsecase.MarkAll(actor, secIDOf(f, "call"), f["status"], f["scope"] == "unmarked")
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. Now: %d present, %d late, %d absent, %d excused, %d not marked.", v.Counts.Present, v.Counts.Late, v.Counts.Absent, v.Counts.Excused, v.Counts.Unmarked)}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				id := secIDOf(f, "call")
				var wrong int64
				if f["scope"] == "everyone" {
					db.Model(&secModel.RollCallEntry{}).Scopes(secModel.NotRemoved).Where("roll_call_id = ? AND status <> ?", id, f["status"]).Count(&wrong)
					if wrong > 0 {
						return []string{fmt.Sprintf("Problem: %d people are not marked %s.", wrong, f["status"])}
					}
					return []string{"Everyone on the list shows as " + f["status"] + "."}
				}
				_, un := scRollCounts(db, id)
				if un > 0 {
					return []string{fmt.Sprintf("Problem: %d people are still not marked.", un)}
				}
				return []string{"Nobody is left unmarked."}
			},
		},

		// ============================================================ the Admin's desk
		{
			ID: "sec2-admin-desk", Title: "How is the Secretariat doing? (one glance)", Who: adminOnlyWho,
			Keywords: []string{"secretariat desk", "secretariat status", "how is the secretariat", "secretariat at a glance", "secretariat overview", "secretariat summary", "secretary desk status", "what is on the secretarys desk"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				b, err := secUsecase.MorningView(actor)
				if err != nil {
					return result{}, err
				}
				tomorrow := 0
				for _, m := range b.MeetingsSoon {
					if m.StartsAt.In(secUsecase.WAT).Format("2006-01-02") == scTomorrow() {
						tomorrow++
					}
				}
				// every incoming letter still waiting for a reply (the morning view only lists the late or old ones)
				unanswered, _ := secUsecase.ListRegister(actor, secModel.DirIn, "", true, "")
				late := 0
				for _, w := range unanswered {
					if w.ReplyLate {
						late++
					}
				}
				msgs := []string{"The Secretariat at a glance:"}
				msgs = append(msgs, fmt.Sprintf("• Letters waiting for your approval: %d.", len(b.Awaiting)))
				msgs = append(msgs, fmt.Sprintf("• Actions overdue: %d (and %d have no owner).", len(b.ActionsOverdue), len(b.NoOwner)))
				msgs = append(msgs, fmt.Sprintf("• Meetings today: %d; tomorrow: %d.", len(b.MeetingsToday), tomorrow))
				l := fmt.Sprintf("• Letters in the register still unanswered: %d", len(unanswered))
				if late > 0 {
					l += fmt.Sprintf(" (%d past their reply date)", late)
				}
				msgs = append(msgs, l+".")
				if ps, err := secUsecase.Priorities(actor); err == nil && len(ps) > 0 {
					msgs = append(msgs, "Most pressing first:")
					for i, p := range ps {
						if i >= 3 {
							break
						}
						msgs = append(msgs, fmt.Sprintf("%d. %s (%s)", i+1, p.Title, strings.TrimSpace(p.Why)))
					}
				}
				var follow []model.Option
				if len(b.Awaiting) > 0 {
					follow = append(follow, model.Option{Value: "desk-approve", Label: "Approve the letters", Flow: "sec-approve"})
				}
				if len(b.ActionsOverdue) > 0 {
					follow = append(follow, model.Option{Value: "desk-open", Label: "Show the open actions", Flow: "sec-open-actions"})
				}
				if len(unanswered) > 0 {
					follow = append(follow, model.Option{Value: "desk-waiting", Label: "Show the letters waiting", Flow: "sec-waiting"})
				}
				return result{Messages: msgs, Follow: follow}, nil
			},
		},
	}
}
