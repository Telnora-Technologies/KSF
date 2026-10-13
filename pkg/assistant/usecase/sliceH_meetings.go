package usecase

// Slice H, changing a planned meeting from the Assistant: move it, rename it, change the agenda or place, add a
// person, take a person off. The people who are still invited are told when the time or place changes.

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
	flows = append(flows, sliceHMeetingFlows()...)
}

func scEditIs(v string) func(f fields) bool { return func(f fields) bool { return f["change"] == v } }

// scMeetingPeopleOptions lists the people on the chosen meeting (the value is the invitation line).
func scMeetingPeopleOptions(db *gorm.DB, f fields) []model.Option {
	var ps []secModel.MeetingPerson
	db.Where("meeting_id = ?", secIDOf(f, "meeting")).Order("id").Limit(40).Find(&ps)
	out := make([]model.Option, 0, len(ps))
	for _, p := range ps {
		out = append(out, model.Option{Value: idText(p.ID), Label: scPersonLine(db, p)})
	}
	return out
}

func scInvitationOf(db *gorm.DB, f fields) (secModel.MeetingPerson, bool) {
	var p secModel.MeetingPerson
	id, _ := num(f["person"])
	if id == 0 || db.Where("id = ? AND meeting_id = ?", id, secIDOf(f, "meeting")).First(&p).Error != nil {
		return p, false
	}
	return p, true
}

func scPersonLine(db *gorm.DB, p secModel.MeetingPerson) string {
	if p.UserID != 0 {
		return personName(db, idText(p.UserID))
	}
	return p.GuestName + " (guest)"
}

// scEditStart is the new start of a change of time, in the form the meeting store reads (Nigerian time).
func scEditStart(f fields) string { return f["date"] + " " + f["time"] }

func strPtr(s string) *string { return &s }

func sliceHMeetingFlows() []flowDef {
	return []flowDef{
		{
			ID: "sec2-edit-meeting", Title: "Change a planned meeting (time, title, agenda, place, who is invited)", Who: secretaryWho,
			Keywords: []string{"reschedule the meeting", "reschedule a meeting", "postpone the meeting", "postpone a meeting", "move the meeting", "change the meeting time",
				"change the time of the meeting", "rename the meeting", "edit the meeting", "edit a meeting", "change the meeting", "add to the meeting", "remove from the meeting"},
			Fields: []fieldDef{
				{Key: "meeting", Kind: model.KindChoice, Prompt: "Which meeting?", Options: scPlannedMeetingOptions},
				{Key: "change", Kind: model.KindChoice, Prompt: "What do you want to change?", Options: fixedOptions(
					model.Option{Value: "time", Label: "The day or time"}, model.Option{Value: "title", Label: "The title"},
					model.Option{Value: "agenda", Label: "The agenda"}, model.Option{Value: "venue", Label: "The place"},
					model.Option{Value: "add", Label: "Add a person"}, model.Option{Value: "remove", Label: "Take a person off"}),
					Why: "Only a meeting that has not happened yet can be changed."},
				{Key: "date", Kind: model.KindDate, Prompt: "Which day is it moved to?", Options: dueOptions, When: scEditIs("time"),
					Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) }},
				{Key: "time", Kind: model.KindTime, Prompt: "At what time? (for example 10:00 or 2 pm)", When: scEditIs("time"),
					Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseTime(v) }},
				{Key: "title", Kind: model.KindText, Prompt: "What is the new title?", When: scEditIs("title"), Check: checkName(160, "title")},
				{Key: "agenda", Kind: model.KindText, Prompt: "Type the new agenda.", When: scEditIs("agenda"), Check: checkName(2000, "agenda")},
				{Key: "venue", Kind: model.KindText, Prompt: "Where is it now?", When: scEditIs("venue"), Check: checkName(160, "place")},
				{Key: "names", Kind: model.KindText, Prompt: "Who should be added? Type names separated by commas.", When: scEditIs("add"), Check: checkName(400, "names")},
				{Key: "person", Kind: model.KindChoice, Prompt: "Who should be taken off?", When: scEditIs("remove"), Options: scMeetingPeopleOptions},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				m, ok := scMeeting(db, f)
				if !ok {
					return []string{"Change that meeting."}
				}
				n := len(scPeopleOf(db, m.ID))
				switch f["change"] {
				case "time":
					lines := []string{fmt.Sprintf("Move “%s” from %s to %s at %s.", m.Title, scDay(m.StartsAt), prettyDate(f["date"]), f["time"])}
					lines = append(lines, fmt.Sprintf("%s with an account will be told it moved and must say again if they are coming. The one-hour reminder will still go out.", scCount(n, "invited person", "invited people")))
					dur := 60
					if m.EndsAt != nil {
						dur = int(m.EndsAt.Sub(m.StartsAt).Minutes())
					}
					var ids []uint
					for _, p := range scPeopleOf(db, m.ID) {
						ids = append(ids, p.UserID)
					}
					if cl, err := secUsecase.PreviewEditClash(m.ID, scEditStart(f), dur, ids); err == nil {
						for _, c := range cl.Clashes {
							lines = append(lines, "Note: "+c.Person+" "+c.Why+".")
						}
						if cl.Suggestion != "" {
							lines = append(lines, "The nearest time when nobody clashes: "+cl.Suggestion+".")
						}
					}
					return lines
				case "title":
					return []string{fmt.Sprintf("Rename “%s” to “%s”.", m.Title, f["title"]), "Nobody is messaged for a new title; it shows on their invitation."}
				case "agenda":
					return []string{fmt.Sprintf("Replace the agenda of “%s”.", m.Title), "Nobody is messaged for a new agenda; they see it when they open the meeting."}
				case "venue":
					return []string{fmt.Sprintf("Move “%s” to the place: %s.", m.Title, f["venue"]),
						fmt.Sprintf("%s with an account will be told it moved and must say again if they are coming.", scCount(n, "invited person", "invited people"))}
				case "add":
					ids, guests := secSplitPeople(f["names"])
					l := []string{fmt.Sprintf("Add %s to “%s”. Those with an account get the invitation.", scCount(len(ids)+len(guests), "person", "people"), m.Title)}
					if len(guests) > 0 {
						l = append(l, "Guests with no account (written in the minutes only): "+strings.Join(guests, ", "))
					}
					return l
				case "remove":
					p, ok := scInvitationOf(db, f)
					if !ok {
						return []string{"Take that person off the meeting."}
					}
					return []string{fmt.Sprintf("Take %s off “%s”.", scPersonLine(db, p), m.Title), "They are told they are no longer invited. The change is written in the audit log."}
				}
				return []string{"Change that meeting."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				in := secUsecase.MeetingEditIn{Force: true}
				switch f["change"] {
				case "time":
					in.StartsAt = strPtr(scEditStart(f))
				case "title":
					in.Title = strPtr(f["title"])
				case "agenda":
					in.Agenda = strPtr(f["agenda"])
				case "venue":
					in.Venue = strPtr(f["venue"])
				case "add":
					in.AddPeopleIDs, in.AddGuests = secSplitPeople(f["names"])
				case "remove":
					p, ok := scInvitationOf(db, f)
					if !ok {
						return result{}, fmt.Errorf("that person is no longer on the meeting")
					}
					if p.UserID != 0 {
						in.RemovePeopleIDs = []uint{p.UserID}
					} else {
						in.RemoveGuests = []string{p.GuestName}
					}
				}
				res, err := secUsecase.EditMeeting(actor, secIDOf(f, "meeting"), in)
				if err != nil {
					return result{}, err
				}
				msgs := []string{"Done. " + strings.Join(res.Changes, "; ") + "."}
				if res.Moved {
					msgs = append(msgs, fmt.Sprintf("%s told, and everyone must answer Coming or Cannot come again.", scCount(res.Notified, "person was", "people were")))
				} else if res.Notified > 0 {
					msgs = append(msgs, fmt.Sprintf("%s messaged.", scCount(res.Notified, "person was", "people were")))
				}
				return result{Messages: msgs}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				m, ok := scMeeting(db, f)
				if !ok {
					return []string{"Problem: I cannot find that meeting any more."}
				}
				switch f["change"] {
				case "time":
					want, err := time.ParseInLocation("2006-01-02 15:04", scEditStart(f), secUsecase.WAT)
					if err != nil || !m.StartsAt.Equal(want) {
						return []string{"Problem: the meeting does not show the new time."}
					}
					return []string{"“" + m.Title + "” is now " + scDay(m.StartsAt) + "."}
				case "title":
					if m.Title != strings.TrimSpace(f["title"]) {
						return []string{"Problem: the meeting does not show the new title."}
					}
					return []string{"The meeting is now called “" + m.Title + "”."}
				case "agenda":
					if strings.TrimSpace(m.Agenda) != strings.TrimSpace(f["agenda"]) {
						return []string{"Problem: the meeting does not show the new agenda."}
					}
					return []string{"The agenda of “" + m.Title + "” is updated."}
				case "venue":
					if m.Venue != strings.TrimSpace(f["venue"]) {
						return []string{"Problem: the meeting does not show the new place."}
					}
					return []string{"“" + m.Title + "” is now at " + m.Venue + "."}
				case "add":
					ids, guests := secSplitPeople(f["names"])
					var n int64
					for _, id := range ids {
						var c int64
						db.Model(&secModel.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", m.ID, id).Count(&c)
						n += c
					}
					for _, g := range guests {
						var c int64
						db.Model(&secModel.MeetingPerson{}).Where("meeting_id = ? AND user_id = 0 AND LOWER(guest_name) = ?", m.ID, strings.ToLower(g)).Count(&c)
						n += c
					}
					if int(n) < len(ids)+len(guests) {
						return []string{"Problem: not everyone you named is on the meeting."}
					}
					return []string{"They are on the meeting."}
				case "remove":
					var c int64
					db.Model(&secModel.MeetingPerson{}).Where("id = ?", f["person"]).Count(&c)
					if c != 0 {
						return []string{"Problem: that person is still on the meeting."}
					}
					return []string{"They are no longer on the meeting."}
				}
				return nil
			},
		},
	}
}
