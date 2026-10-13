package usecase

// Editing a PLANNED meeting: title, time, place, agenda, who is invited. A change of time or place tells everyone
// still invited, asks them to answer again, and lets the one-hour reminder fire again. Nothing is deleted from the
// record: every change is written in the audit log with the old and the new value.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// MeetingEditIn lists only what should change. A field left out (null) stays as it is.
type MeetingEditIn struct {
	Title     *string `json:"title"`
	Venue     *string `json:"venue"`
	Agenda    *string `json:"agenda"`
	StartsAt  *string `json:"starts_at"`        // "2006-01-02 15:04" Nigerian time, or RFC3339
	DurationM *int    `json:"duration_minutes"` // changes the end time
	// Recurrence: "", "weekly" or "monthly".
	Recurrence      *string  `json:"recurrence"`
	AddPeopleIDs    []uint   `json:"add_people_ids"`
	AddGuests       []string `json:"add_guests"`
	RemovePeopleIDs []uint   `json:"remove_people_ids"`
	RemoveGuests    []string `json:"remove_guests"`
	// Force: go ahead although the clash check found clashes (the Secretary decided).
	Force bool `json:"force"`
}

type MeetingEditResult struct {
	Meeting  MeetingView `json:"meeting"`
	Changes  []string    `json:"changes"`  // plain words, old -> new
	Notified int         `json:"notified"` // how many people were messaged
	Moved    bool        `json:"moved"`    // the time or place changed, so replies were reset
	Clash    ClashResult `json:"clash"`    // filled when someone clashes (and the edit was refused unless Force)
	Reminder bool        `json:"reminder"` // the one-hour reminder will fire again
	Resched  int         `json:"reschedules"`
}

func whenText(t time.Time) string { return t.In(WAT).Format("Mon 2 Jan, 3:04 pm") }

// EditMeeting changes a planned meeting. Secretary or Admin (checked here as in every other function).
func EditMeeting(actor userModel.Users, id uint, in MeetingEditIn) (MeetingEditResult, error) {
	var res MeetingEditResult
	if err := requireSecretary(actor); err != nil {
		return res, err
	}
	db := dbh()
	var m model.Meeting
	if err := db.First(&m, id).Error; err != nil {
		return res, errors.New("that meeting was not found")
	}
	if m.Status != model.MeetPlanned {
		return res, errors.New("only a planned meeting can be changed: this one is " + m.Status)
	}

	// ---- work out what would change
	upd := map[string]interface{}{}
	var changes []string
	newVenue := m.Venue
	if in.Title != nil {
		t := trim(*in.Title, 160)
		if t == "" {
			return res, errors.New("the meeting needs a title")
		}
		if t != m.Title {
			changes = append(changes, fmt.Sprintf("title %q -> %q", m.Title, t))
			upd["title"] = t
		}
	}
	if in.Venue != nil {
		v := trim(*in.Venue, 160)
		if v != m.Venue {
			changes = append(changes, fmt.Sprintf("place %s -> %s", quoteOrNone(m.Venue), quoteOrNone(v)))
			upd["venue"], newVenue = v, v
		}
	}
	if in.Agenda != nil {
		a := strings.TrimSpace(*in.Agenda)
		if a != strings.TrimSpace(m.Agenda) {
			changes = append(changes, "agenda changed")
			upd["agenda"] = a
		}
	}
	oldDur := time.Hour
	if m.EndsAt != nil {
		oldDur = m.EndsAt.Sub(m.StartsAt)
	}
	newStart, newDur := m.StartsAt, oldDur
	if in.StartsAt != nil && strings.TrimSpace(*in.StartsAt) != "" {
		t, err := parseWhen(*in.StartsAt)
		if err != nil {
			return res, err
		}
		newStart = t
	}
	if in.DurationM != nil {
		if *in.DurationM <= 0 || *in.DurationM > 24*60 {
			return res, errors.New("the length of the meeting must be between 1 minute and 24 hours")
		}
		newDur = time.Duration(*in.DurationM) * time.Minute
	}
	timeChanged := !newStart.Equal(m.StartsAt) || newDur != oldDur
	if timeChanged {
		if newStart.Before(time.Now().Add(-time.Hour)) {
			return res, errors.New("that time has already passed")
		}
		end := newStart.Add(newDur)
		upd["starts_at"], upd["ends_at"] = newStart, end
		if !newStart.Equal(m.StartsAt) {
			changes = append(changes, fmt.Sprintf("time %s -> %s", whenText(m.StartsAt), whenText(newStart)))
		}
		if newDur != oldDur {
			changes = append(changes, fmt.Sprintf("length %d min -> %d min", int(oldDur.Minutes()), int(newDur.Minutes())))
		}
	}
	if in.Recurrence != nil {
		r := strings.ToLower(strings.TrimSpace(*in.Recurrence))
		if r != "weekly" && r != "monthly" {
			r = ""
		}
		if r != m.Recurrence {
			changes = append(changes, fmt.Sprintf("repeat %s -> %s", quoteOrNone(m.Recurrence), quoteOrNone(r)))
			upd["recurrence"] = r
		}
	}
	placeChanged := newVenue != m.Venue
	moved := timeChanged || placeChanged

	// ---- people
	var people []model.MeetingPerson
	db.Where("meeting_id = ?", id).Find(&people)
	have := map[uint]model.MeetingPerson{}
	guestHave := map[string]model.MeetingPerson{}
	for _, p := range people {
		if p.UserID != 0 {
			have[p.UserID] = p
		} else {
			guestHave[strings.ToLower(p.GuestName)] = p
		}
	}
	var addUsers []uint
	var addGuests []string
	var rmPeople []model.MeetingPerson
	var addNames, rmNames []string
	for _, uid := range dedupe(in.AddPeopleIDs) {
		if _, on := have[uid]; on {
			continue
		}
		var n int64
		db.Model(&userModel.Users{}).Where("id = ?", uid).Count(&n)
		if n == 0 {
			return res, errors.New("one of the people to add was not found")
		}
		addUsers = append(addUsers, uid)
		addNames = append(addNames, personName(db, uid))
	}
	for _, g := range in.AddGuests {
		g = trim(g, 120)
		if g == "" {
			continue
		}
		if _, on := guestHave[strings.ToLower(g)]; on {
			continue
		}
		dup := false
		for _, x := range addGuests {
			if strings.EqualFold(x, g) {
				dup = true
			}
		}
		if !dup {
			addGuests = append(addGuests, g)
			addNames = append(addNames, g+" (guest)")
		}
	}
	for _, uid := range dedupe(in.RemovePeopleIDs) {
		if p, on := have[uid]; on && !containsID(addUsers, uid) {
			rmPeople = append(rmPeople, p)
			rmNames = append(rmNames, personName(db, uid))
		}
	}
	for _, g := range in.RemoveGuests {
		if p, on := guestHave[strings.ToLower(trim(g, 120))]; on {
			rmPeople = append(rmPeople, p)
			rmNames = append(rmNames, p.GuestName+" (guest)")
		}
	}
	if len(addNames) > 0 {
		changes = append(changes, "added "+strings.Join(addNames, ", "))
	}
	if len(rmNames) > 0 {
		changes = append(changes, "removed "+strings.Join(rmNames, ", "))
	}
	if len(changes) == 0 {
		return res, errors.New("nothing to change: that is how the meeting already is")
	}

	// ---- clash check: the final list of invited accounts, when the time moved or someone was added
	rmSet := map[uint]bool{}
	for _, p := range rmPeople {
		rmSet[p.UserID] = true
	}
	var finalUsers []uint
	for uid := range have {
		if !rmSet[uid] {
			finalUsers = append(finalUsers, uid)
		}
	}
	finalUsers = append(finalUsers, addUsers...)
	if timeChanged || len(addUsers) > 0 {
		check := finalUsers
		if !timeChanged {
			check = addUsers
		}
		clash, err := previewClash(newStart.In(WAT).Format("2006-01-02 15:04"), int(newDur.Minutes()), check, id)
		if err != nil {
			return res, err
		}
		res.Clash = clash
		if len(clash.Clashes) > 0 && !in.Force {
			return res, errors.New("some people clash with that time (see the list); choose another time or confirm to go ahead")
		}
	}
	res.Clash.Clashes = nonNilClashes(res.Clash.Clashes)

	// ---- apply
	err := db.Transaction(func(tx *gorm.DB) error {
		if moved {
			upd["remindered"] = false
			upd["reschedules"] = gorm.Expr("reschedules + 1")
		}
		if len(upd) > 0 {
			if err := tx.Model(&model.Meeting{}).Where("id = ?", id).Updates(upd).Error; err != nil {
				return err
			}
		}
		for _, p := range rmPeople {
			if err := tx.Delete(&model.MeetingPerson{}, p.ID).Error; err != nil {
				return err
			}
		}
		for _, uid := range addUsers {
			if err := tx.Create(&model.MeetingPerson{MeetingID: id, UserID: uid, Reply: model.ReplyPending}).Error; err != nil {
				return err
			}
		}
		for _, g := range addGuests {
			if err := tx.Create(&model.MeetingPerson{MeetingID: id, GuestName: g, Reply: model.ReplyComing}).Error; err != nil {
				return err
			}
		}
		if moved {
			// everyone still invited must answer again
			if err := tx.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id <> 0", id).
				Updates(map[string]interface{}{"reply": model.ReplyPending, "reason": "", "apology": false}).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return res, err
	}
	db.First(&m, id)

	// ---- tell people
	if moved {
		where := ""
		if m.Venue != "" {
			where = " at " + m.Venue
		}
		for uid := range have {
			if rmSet[uid] {
				continue
			}
			notify(uid, "Meeting moved: "+m.Title, fmt.Sprintf("Meeting moved: %s is now %s%s. Please say again if you are coming.", m.Title, whenText(m.StartsAt), where), "sec_meeting", id)
			res.Notified++
		}
	}
	for _, uid := range addUsers {
		notify(uid, "You are invited: "+m.Title, fmt.Sprintf("%s, %s. Open the app to say if you are coming.", whenText(m.StartsAt), orDash(m.Venue)), "sec_meeting", id)
		res.Notified++
	}
	for _, p := range rmPeople {
		if p.UserID != 0 {
			notify(p.UserID, "You are no longer invited: "+m.Title, fmt.Sprintf("You are no longer invited to %s (%s).", m.Title, whenText(m.StartsAt)), "sec_meeting", id)
			res.Notified++
		}
	}
	if len(addUsers) > 0 || len(addGuests) > 0 || len(rmPeople) > 0 || in.Title != nil || in.Agenda != nil {
		autoLink(db, "sec_meetings", m.ID, m.Title+" "+m.Agenda)
	}

	audit(actor, fmt.Sprintf("changed the planned meeting %q: %s", m.Title, strings.Join(changes, "; ")))
	res.Meeting = meetingView(db, m, actor.ID)
	res.Changes = changes
	res.Moved = moved
	res.Reminder = moved
	res.Resched = m.Reschedules
	return res, nil
}

func quoteOrNone(s string) string {
	if s == "" {
		return "(none)"
	}
	return fmt.Sprintf("%q", s)
}

func containsID(ids []uint, id uint) bool {
	for _, x := range ids {
		if x == id {
			return true
		}
	}
	return false
}

// PreviewEditClash is the read-only clash check for the Assistant's summary of a change of time: the meeting
// itself is left out, so it never clashes with its own old slot.
func PreviewEditClash(meetingID uint, startsAt string, durationM int, peopleIDs []uint) (ClashResult, error) {
	return previewClash(startsAt, durationM, peopleIDs, meetingID)
}

func nonNilClashes(c []Clash) []Clash {
	if c == nil {
		return []Clash{}
	}
	return c
}
