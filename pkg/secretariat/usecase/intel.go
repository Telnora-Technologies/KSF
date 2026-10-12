package usecase

// Secretariat "intelligence" built from the records, with rules and ordinary queries (no AI): the meeting brief,
// what was decided at the last meeting, who is behind with their actions, and chasing the people who have not
// replied. Every line comes from a real record; nothing is invented. The checks only read; the reminders only send
// to the people the records say are outstanding.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- the meeting brief

type BriefAction struct {
	Text    string `json:"text"`
	Owner   string `json:"owner"`
	Due     string `json:"due,omitempty"`
	Overdue bool   `json:"overdue"`
	Meeting string `json:"meeting,omitempty"`
}

type BriefLetter struct {
	Ref     string `json:"ref"`
	Subject string `json:"subject"`
	Party   string `json:"party"`
	Status  string `json:"status"`
	Waiting int    `json:"waiting_days,omitempty"`
	Late    bool   `json:"reply_late"`
}

type MeetingBriefData struct {
	Meeting    MeetingView   `json:"meeting"`
	Previous   string        `json:"previous_meeting,omitempty"` // title and date of the previous meeting with the same name
	Decisions  []string      `json:"previous_decisions"`
	Carried    []BriefAction `json:"open_from_previous"`
	InviteeDue []BriefAction `json:"invitees_open_actions"`
	Letters    []BriefLetter `json:"related_letters"`
	Clashes    []Clash       `json:"clashes"`
	Operation  string        `json:"operation,omitempty"` // a one-line summary when the title names an operation
	ToDo       []string      `json:"to_prepare"`          // the things the Secretary should deal with before it starts
	Lines      []string      `json:"lines"`               // the whole brief, written out
}

func sigWords(s string) []string {
	var out []string
	for _, w := range words(s) {
		if len(w) >= 4 && !stop[w] {
			out = append(out, w)
		}
	}
	return out
}

func overlap(a, b []string) []string {
	set := map[string]bool{}
	for _, w := range b {
		set[w] = true
	}
	var hit []string
	for _, w := range a {
		if set[w] {
			hit = append(hit, w)
		}
	}
	return hit
}

// MeetingBrief assembles what the Secretary needs to walk into a meeting prepared. Secretary or Admin.
func MeetingBrief(actor userModel.Users, meetingID uint) (MeetingBriefData, error) {
	if err := requireSecretary(actor); err != nil {
		return MeetingBriefData{}, err
	}
	return meetingBrief(actor, meetingID)
}

func meetingBrief(actor userModel.Users, meetingID uint) (MeetingBriefData, error) {
	db := dbh()
	var m model.Meeting
	if err := db.First(&m, meetingID).Error; err != nil {
		return MeetingBriefData{}, errors.New("that meeting was not found")
	}
	b := MeetingBriefData{Meeting: meetingView(db, m, actor.ID), Decisions: []string{}, Carried: []BriefAction{}, InviteeDue: []BriefAction{},
		Letters: []BriefLetter{}, Clashes: []Clash{}, ToDo: []string{}}
	when := m.StartsAt.In(WAT).Format("Monday 2 January, 3:04 pm")
	b.Lines = append(b.Lines, fmt.Sprintf("%s: %s, %s.", m.Title, when, orDash(m.Venue)))

	// The previous meeting with the same name: what was decided, and what is still open from it.
	var prev model.Meeting
	err := db.Where("LOWER(title) = ? AND id <> ? AND starts_at < ? AND status = ?", strings.ToLower(m.Title), m.ID, m.StartsAt, model.MeetHeld).
		Order("starts_at DESC").First(&prev).Error
	if err == nil {
		b.Previous = fmt.Sprintf("%s on %s", prev.Title, prev.StartsAt.In(WAT).Format("2 Jan"))
		var min model.Minute
		if db.Where("meeting_id = ? AND status = ?", prev.ID, model.StatusFiled).Order("id DESC").First(&min).Error == nil {
			var ds []model.Decision
			db.Where("minute_id = ?", min.ID).Order("id").Find(&ds)
			for _, d := range ds {
				b.Decisions = append(b.Decisions, d.Text)
			}
		}
		var open []model.Action
		db.Where("meeting_id = ? AND status = ?", prev.ID, model.ActionOpen).Order("due_date").Find(&open)
		for _, a := range open {
			b.Carried = append(b.Carried, briefAction(db, a, ""))
		}
		b.Lines = append(b.Lines, "Last time ("+b.Previous+"):")
		if len(b.Decisions) == 0 {
			b.Lines = append(b.Lines, "• No decisions were filed.")
		}
		for _, d := range b.Decisions {
			b.Lines = append(b.Lines, "• Decided: "+d)
		}
		for _, a := range b.Carried {
			l := fmt.Sprintf("• Still open: %s (%s)%s", a.Text, a.Owner, dueNote(a))
			b.Lines = append(b.Lines, l)
			if a.Overdue {
				b.ToDo = append(b.ToDo, fmt.Sprintf("“%s” from the last meeting is overdue (%s).", a.Text, a.Owner))
			}
		}
	} else {
		b.Lines = append(b.Lines, "There is no earlier meeting with this name on record.")
	}

	// Who is coming.
	v := b.Meeting
	b.Lines = append(b.Lines, fmt.Sprintf("Invited: %d. Coming: %d. Cannot come: %d. Not answered: %d.", len(v.People), v.Coming, v.Cannot, v.Pending))
	var pend, cannot []string
	for _, p := range v.People {
		switch p.Reply {
		case model.ReplyPending:
			pend = append(pend, p.Name)
		case model.ReplyCannot:
			r := p.Name
			if p.Reason != "" {
				r += " (" + p.Reason + ")"
			}
			cannot = append(cannot, r)
		}
	}
	if len(cannot) > 0 {
		b.Lines = append(b.Lines, "Cannot come: "+strings.Join(cannot, ", ")+".")
	}
	if len(pend) > 0 {
		b.Lines = append(b.Lines, "Not answered yet: "+strings.Join(pend, ", ")+".")
		b.ToDo = append(b.ToDo, fmt.Sprintf("%d people have not answered the invitation: %s.", len(pend), strings.Join(pend, ", ")))
	}
	if len(v.People) >= 4 && v.Coming*2 < len(v.People) {
		b.ToDo = append(b.ToDo, "Fewer than half of the people invited have said they are coming.")
	}
	if strings.TrimSpace(m.Agenda) == "" {
		b.ToDo = append(b.ToDo, "There is no agenda yet.")
	}
	if strings.TrimSpace(m.Venue) == "" {
		b.ToDo = append(b.ToDo, "No venue has been set.")
	}

	// Clashes right now (people who have since been put on an operation, or another meeting).
	var ids []uint
	for _, p := range v.People {
		if p.UserID != 0 && p.Reply != model.ReplyCannot {
			ids = append(ids, p.UserID)
		}
	}
	end := 60
	if m.EndsAt != nil {
		end = int(m.EndsAt.Sub(m.StartsAt).Minutes())
	}
	if cl, err := previewClash(m.StartsAt.In(WAT).Format("2006-01-02 15:04"), end, ids, m.ID); err == nil && len(cl.Clashes) > 0 {
		b.Clashes = cl.Clashes
		for _, c := range cl.Clashes {
			b.ToDo = append(b.ToDo, fmt.Sprintf("%s %s.", c.Person, c.Why))
		}
		if cl.Suggestion != "" {
			b.ToDo = append(b.ToDo, "Nearest time when nobody clashes: "+cl.Suggestion+".")
		}
	}

	// What the people invited still owe (open actions from any meeting).
	if len(ids) > 0 {
		var acts []model.Action
		db.Where("status = ? AND owner_id IN ?", model.ActionOpen, ids).Order("due_date").Limit(40).Find(&acts)
		for _, a := range acts {
			if a.MeetingID == m.ID {
				continue
			}
			ba := briefAction(db, a, "")
			b.InviteeDue = append(b.InviteeDue, ba)
		}
		if len(b.InviteeDue) > 0 {
			b.Lines = append(b.Lines, "Open actions held by the people invited:")
			late := 0
			for i, a := range b.InviteeDue {
				if a.Overdue {
					late++
				}
				if i < 8 {
					b.Lines = append(b.Lines, fmt.Sprintf("• %s: %s%s", a.Owner, a.Text, dueNote(a)))
				}
			}
			if late > 0 {
				b.ToDo = append(b.ToDo, fmt.Sprintf("%d open action(s) held by people invited are overdue: worth raising.", late))
			}
		}
	}

	// Letters on the same subject (shares a significant word with the title or agenda), not yet closed.
	key := sigWords(m.Title + " " + m.Agenda)
	if len(key) > 0 {
		var es []model.RegisterEntry
		db.Where("withdrawn = '' AND status <> ?", model.RegClosed).Order("created_at DESC").Limit(200).Find(&es)
		for _, e := range es {
			if canSee(actor, e.Confidential, e.CreatedBy) && len(overlap(key, sigWords(e.Subject+" "+e.Party))) > 0 {
				rv := regView(e)
				b.Letters = append(b.Letters, BriefLetter{Ref: e.RefCode, Subject: e.Subject, Party: e.Party, Status: e.Status, Waiting: rv.WaitingDays, Late: rv.ReplyLate})
			}
		}
		if len(b.Letters) > 0 {
			b.Lines = append(b.Lines, "Related letters:")
			for _, l := range b.Letters {
				line := fmt.Sprintf("• %s from %s: %s (%s)", l.Ref, l.Party, l.Subject, l.Status)
				if l.Late {
					line += ", reply overdue"
					b.ToDo = append(b.ToDo, fmt.Sprintf("The reply to %s (%s) is overdue.", l.Ref, l.Subject))
				}
				b.Lines = append(b.Lines, line)
			}
		}
	}

	// A running operation named in the title: a one-line picture of it.
	var ops []opRow
	db.Raw(`SELECT id, name, event_date, end_date, start_time, end_time, gideon_id FROM operations WHERE status IN ('scheduled','active')`).Scan(&ops)
	for _, o := range ops {
		if strings.Contains(strings.ToLower(m.Title+" "+m.Agenda), strings.ToLower(o.Name)) {
			var people, in int64
			db.Table("special_role_assignments").Where("operation_id = ?", o.ID).Distinct("user_id").Count(&people)
			db.Table("attendances").Where("operation_id = ?", o.ID).Distinct("user_id").Count(&in)
			var inc int64
			db.Table("incidents").Where("operation_id = ? AND LOWER(status) IN ?", o.ID, []string{"open", "in progress"}).Count(&inc)
			b.Operation = fmt.Sprintf("%s: %d on the roster, %d checked in, %d open incident(s).", o.Name, people, in, inc)
			b.Lines = append(b.Lines, "Operation: "+b.Operation)
			break
		}
	}

	if len(b.ToDo) == 0 {
		b.ToDo = append(b.ToDo, "Nothing needs attention before this meeting.")
	}
	b.Lines = append(b.Lines, "To prepare:")
	for _, t := range b.ToDo {
		b.Lines = append(b.Lines, "• "+t)
	}
	return b, nil
}

func briefAction(db *gorm.DB, a model.Action, meetingTitle string) BriefAction {
	v := actionView(db, a)
	return BriefAction{Text: a.Text, Owner: v.OwnerName, Due: a.DueDate, Overdue: v.Overdue, Meeting: meetingTitle}
}

func dueNote(a BriefAction) string {
	switch {
	case a.Overdue:
		return ", OVERDUE (was due " + a.Due + ")"
	case a.Due != "":
		return ", due " + a.Due
	}
	return ""
}

// UpcomingMeetingForBrief picks the meeting a person means: by a day word (today, tomorrow, a weekday), or by
// words of its title; otherwise the next one. Returns nil when nothing fits.
func UpcomingMeetingForBrief(sentence string) *model.Meeting {
	db := dbh()
	var ms []model.Meeting
	db.Where("status = ? AND starts_at >= ?", model.MeetPlanned, time.Now().Add(-2*time.Hour)).Order("starts_at").Limit(30).Find(&ms)
	if len(ms) == 0 {
		return nil
	}
	low := strings.ToLower(sentence)
	// by day
	for _, w := range []string{"today", "tonight", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "next week"} {
		if strings.Contains(low, w) {
			if d, ok := ParseDue(w, time.Now()); ok {
				if w == "today" || w == "tonight" {
					d = today()
				}
				for i := range ms {
					if dayOf(ms[i].StartsAt) == d {
						return &ms[i]
					}
				}
			}
		}
	}
	// by title words
	best, bestN := -1, 0
	q := sigWords(sentence)
	for i, m := range ms {
		if n := len(overlap(q, sigWords(m.Title))); n > bestN {
			best, bestN = i, n
		}
	}
	if best >= 0 {
		return &ms[best]
	}
	return &ms[0]
}

// ---------------------------------------------------------------- what was decided last time

type LastMeetingData struct {
	Found    bool     `json:"found"`
	Title    string   `json:"title"`
	When     string   `json:"when"`
	Ref      string   `json:"ref"`
	Present  []string `json:"present"`
	Decision []string `json:"decisions"`
	Open     []string `json:"open_actions"`
	Lines    []string `json:"lines"`
}

// LastMeeting finds the most recent held meeting with filed minutes the person may open. A topic narrows it to
// meetings whose title or minutes mention the topic.
func LastMeeting(actor userModel.Users, topic string) LastMeetingData {
	db := dbh()
	var mins []model.Minute
	db.Where("status = ?", model.StatusFiled).Order("created_at DESC").Limit(200).Find(&mins)
	tw := sigWords(topic)
	for _, min := range mins {
		if !canSeeMinute(db, actor, min) {
			continue
		}
		if len(tw) > 0 && len(overlap(tw, sigWords(min.Title+" "+min.Body))) == 0 {
			continue
		}
		d := LastMeetingData{Found: true, Title: min.Title, Ref: min.RefCode, Present: []string{}, Decision: []string{}, Open: []string{}}
		var mt model.Meeting
		if db.First(&mt, min.MeetingID).Error == nil {
			d.When = mt.StartsAt.In(WAT).Format("Mon 2 Jan 2006")
			var ps []model.MeetingPerson
			db.Where("meeting_id = ? AND present = ?", mt.ID, true).Find(&ps)
			for _, p := range ps {
				if p.UserID != 0 {
					d.Present = append(d.Present, personName(db, p.UserID))
				} else {
					d.Present = append(d.Present, p.GuestName)
				}
			}
		}
		var ds []model.Decision
		db.Where("minute_id = ?", min.ID).Order("id").Find(&ds)
		for _, x := range ds {
			d.Decision = append(d.Decision, x.Text)
		}
		var as []model.Action
		db.Where("minute_id = ? AND status = ?", min.ID, model.ActionOpen).Order("due_date").Find(&as)
		for _, a := range as {
			ba := briefAction(db, a, "")
			d.Open = append(d.Open, fmt.Sprintf("%s: %s%s", ba.Owner, ba.Text, dueNote(ba)))
		}
		d.Lines = append(d.Lines, fmt.Sprintf("%s, %s (%s).", d.Title, d.When, d.Ref))
		if len(d.Present) > 0 {
			d.Lines = append(d.Lines, "Present: "+strings.Join(d.Present, ", ")+".")
		}
		if len(d.Decision) == 0 {
			d.Lines = append(d.Lines, "No decision was filed.")
		}
		for _, x := range d.Decision {
			d.Lines = append(d.Lines, "• Decided: "+x)
		}
		for _, x := range d.Open {
			d.Lines = append(d.Lines, "• Still open: "+x)
		}
		return d
	}
	return LastMeetingData{Found: false, Lines: []string{"I found no filed minutes that match."}}
}

// ---------------------------------------------------------------- who is behind

type PersonBehind struct {
	Name    string   `json:"name"`
	Open    int      `json:"open"`
	Overdue int      `json:"overdue"`
	Oldest  int      `json:"oldest_days_overdue"`
	Items   []string `json:"items"`
}

// WhoIsBehind groups the open actions by owner, those with overdue work first, then by how many they hold.
// Secretary or Admin.
func WhoIsBehind(actor userModel.Users) ([]PersonBehind, int, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, 0, err
	}
	as, err := ListActions(actor, ActionFilter{})
	if err != nil {
		return nil, 0, err
	}
	by := map[string]*PersonBehind{}
	noOwner := 0
	for _, a := range as {
		if a.OwnerID == 0 {
			noOwner++
			continue
		}
		p := by[a.OwnerName]
		if p == nil {
			p = &PersonBehind{Name: a.OwnerName}
			by[a.OwnerName] = p
		}
		p.Open++
		item := a.Text
		if a.Overdue {
			p.Overdue++
			if a.DaysOverdue > p.Oldest {
				p.Oldest = a.DaysOverdue
			}
			item += fmt.Sprintf(" (%d day(s) late)", a.DaysOverdue)
		}
		p.Items = append(p.Items, item)
	}
	out := make([]PersonBehind, 0, len(by))
	for _, p := range by {
		out = append(out, *p)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Overdue != out[j].Overdue {
			return out[i].Overdue > out[j].Overdue
		}
		if out[i].Oldest != out[j].Oldest {
			return out[i].Oldest > out[j].Oldest
		}
		return out[i].Open > out[j].Open
	})
	return out, noOwner, nil
}

// ---------------------------------------------------------------- chasing replies

// PendingInvitees are the people who have not answered a meeting invitation.
func PendingInvitees(meetingID uint) []uint {
	var ids []uint
	dbh().Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id <> 0 AND reply = ?", meetingID, model.ReplyPending).Pluck("user_id", &ids)
	return ids
}

func PendingInviteeNames(meetingID uint) []string {
	var names []string
	for _, id := range PendingInvitees(meetingID) {
		names = append(names, personName(dbh(), id))
	}
	return names
}

// RemindPendingInvites reminds only the people who have not answered the invitation.
func RemindPendingInvites(actor userModel.Users, meetingID uint) (int, error) {
	if err := requireSecretary(actor); err != nil {
		return 0, err
	}
	db := dbh()
	var m model.Meeting
	if err := db.First(&m, meetingID).Error; err != nil || m.Status != model.MeetPlanned {
		return 0, errors.New("that meeting is not planned any more")
	}
	n := 0
	for _, id := range PendingInvitees(meetingID) {
		notify(id, "Please answer the invitation: "+m.Title, fmt.Sprintf("%s. Tap Coming or Cannot come.", m.StartsAt.In(WAT).Format("Mon 2 Jan, 3:04 pm")), "sec_meeting", m.ID)
		n++
	}
	audit(actor, fmt.Sprintf("reminded %d people to answer the invitation to %q", n, m.Title))
	return n, nil
}

// UnreadNames are the people who have not yet read a notice (read-only, for previews).
func UnreadNames(noticeID uint) []string {
	var rs []model.NoticeRecipient
	dbh().Where("notice_id = ? AND read_at IS NULL", noticeID).Find(&rs)
	var names []string
	for _, r := range rs {
		names = append(names, personName(dbh(), r.UserID))
	}
	return names
}

// WaitingLetterHolders are the people holding a letter that still waits for a reply.
func WaitingLetterHolders() map[uint][]model.RegisterEntry {
	var es []model.RegisterEntry
	dbh().Where("withdrawn = '' AND with_user_id <> 0 AND status IN ?", []string{model.RegReceived, model.RegWith}).Find(&es)
	out := map[uint][]model.RegisterEntry{}
	for _, e := range es {
		out[e.WithUserID] = append(out[e.WithUserID], e)
	}
	return out
}

// RemindAllWaiting reminds each person who holds a letter still waiting for a reply.
func RemindAllWaiting(actor userModel.Users) (int, error) {
	if err := requireSecretary(actor); err != nil {
		return 0, err
	}
	n := 0
	for uid, es := range WaitingLetterHolders() {
		var refs []string
		for _, e := range es {
			refs = append(refs, e.RefCode)
		}
		notify(uid, "Letters waiting for you", fmt.Sprintf("%d letter(s) wait for your reply: %s.", len(es), strings.Join(refs, ", ")), "sec_register", es[0].ID)
		n++
	}
	audit(actor, fmt.Sprintf("reminded %d people about letters waiting for a reply", n))
	return n, nil
}
