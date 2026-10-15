package usecase

// The Secretary's morning view, and the small summary every person's card shows (actions, invitations, notices).

import (
	"fmt"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

type Brief struct {
	Greeting       string         `json:"greeting"`
	MeetingsToday  []MeetingView  `json:"meetings_today"`
	MeetingsSoon   []MeetingView  `json:"meetings_soon"` // the next 7 days, not today
	ActionsDue     []ActionView   `json:"actions_due"`   // due today or tomorrow
	ActionsOverdue []ActionView   `json:"actions_overdue"`
	NoOwner        []ActionView   `json:"actions_without_owner"`
	Awaiting       []DocView      `json:"letters_awaiting_approval"`
	Drafts         []DocView      `json:"drafts"`
	Waiting        []RegisterView `json:"replies_awaited"`
	UnreadNotices  []NoticeView   `json:"notices_with_unread"`
	Starting       []string       `json:"operations_starting"`
	Notes          []string       `json:"things_noticed"`
	Priorities     []Priority     `json:"priorities"`
	Patterns       []Pattern      `json:"patterns"`
}

// MorningView is what the Secretary sees first.
func MorningView(actor userModel.Users) (Brief, error) {
	if err := requireSecretary(actor); err != nil {
		return Brief{}, err
	}
	db := dbh()
	now := time.Now()
	day := today()
	b := Brief{MeetingsToday: []MeetingView{}, MeetingsSoon: []MeetingView{}, ActionsDue: []ActionView{}, ActionsOverdue: []ActionView{},
		NoOwner: []ActionView{}, Awaiting: []DocView{}, Drafts: []DocView{}, Waiting: []RegisterView{}, UnreadNotices: []NoticeView{}, Starting: []string{}, Notes: []string{}, Priorities: []Priority{}, Patterns: []Pattern{}}
	hour := now.In(WAT).Hour()
	part := "morning"
	if hour >= 12 {
		part = "afternoon"
	}
	if hour >= 17 {
		part = "evening"
	}
	b.Greeting = fmt.Sprintf("Good %s, %s.", part, personName(db, actor.ID))

	var ms []model.Meeting
	db.Where("status = ? AND starts_at >= ? AND starts_at < ?", model.MeetPlanned, now.Add(-time.Hour), now.Add(7*24*time.Hour)).Order("starts_at").Find(&ms)
	for _, m := range ms {
		v := meetingView(db, m, actor.ID)
		if dayOf(m.StartsAt) == day {
			b.MeetingsToday = append(b.MeetingsToday, v)
		} else {
			b.MeetingsSoon = append(b.MeetingsSoon, v)
		}
		if v.Pending > 0 && m.StartsAt.Sub(now) < 48*time.Hour {
			b.Notes = append(b.Notes, fmt.Sprintf("%d people have not answered the invitation to %s.", v.Pending, m.Title))
		}
	}
	tomorrow := now.In(WAT).AddDate(0, 0, 1).Format("2006-01-02")
	var as []model.Action
	db.Where("status = ? AND due_date <> ''", model.ActionOpen).Order("due_date").Find(&as)
	for _, a := range as {
		v := actionView(db, a)
		switch {
		case a.DueDate < day:
			b.ActionsOverdue = append(b.ActionsOverdue, v)
		case a.DueDate == day || a.DueDate == tomorrow:
			b.ActionsDue = append(b.ActionsDue, v)
		}
	}
	var none []model.Action
	db.Where("status = ? AND owner_id = 0", model.ActionOpen).Find(&none)
	for _, a := range none {
		b.NoOwner = append(b.NoOwner, actionView(db, a))
	}
	if len(none) > 0 {
		b.Notes = append(b.Notes, fmt.Sprintf("%d action(s) have no owner.", len(none)))
	}
	var docs []model.Document
	releaseAwaiting(db)
	db.Where("status = ?", model.DocDraft).Order("updated_at DESC").Limit(10).Find(&docs)
	for _, d := range docs {
		b.Drafts = append(b.Drafts, docView(db, d))
	}
	var es []model.RegisterEntry
	db.Where("withdrawn = '' AND status IN ?", []string{model.RegReceived, model.RegWith}).Order("created_at").Limit(30).Find(&es)
	for _, e := range es {
		v := regView(e)
		if v.ReplyLate || v.WaitingDays >= 7 {
			b.Waiting = append(b.Waiting, v)
		}
	}
	if ns, err := ListNotices(actor); err == nil {
		for _, n := range ns {
			if n.Withdrawn == "" && n.Total > 0 && n.ReadCount < n.Total && now.Sub(n.CreatedAt) < 7*24*time.Hour && now.Sub(n.CreatedAt) > 12*time.Hour {
				b.UnreadNotices = append(b.UnreadNotices, n)
			}
		}
	}
	var ops []opRow
	db.Raw(`SELECT id, name, event_date, end_date, start_time, end_time, gideon_id FROM operations WHERE status IN ('scheduled','active')`).Scan(&ops)
	for _, o := range ops {
		s, _, ok := opWindow(o.EventDate, o.EndDate, o.StartTime, o.EndTime)
		if ok && s.After(now) && s.Before(now.Add(7*24*time.Hour)) {
			b.Starting = append(b.Starting, fmt.Sprintf("%s starts %s", o.Name, s.In(WAT).Format("Mon 2 Jan, 3:04 pm")))
		}
	}
	if len(b.ActionsOverdue) > 0 {
		b.Notes = append(b.Notes, fmt.Sprintf("%d action(s) are overdue.", len(b.ActionsOverdue)))
	}
	// What matters most, ranked, and what keeps slipping.
	b.Priorities = []Priority{}
	if ps := priorities(actor, false); len(ps) > 5 {
		b.Priorities = ps[:5]
	} else if ps != nil {
		b.Priorities = ps
	}
	b.Patterns = []Pattern{}
	if pats := patterns(db); len(pats) > 5 {
		b.Patterns = pats[:5]
	} else if pats != nil {
		b.Patterns = pats
	}
	return b, nil
}

// MySummary: counts for the card every working role sees.
type MySummary struct {
	OpenActions   int `json:"open_actions"`
	Overdue       int `json:"overdue_actions"`
	Invitations   int `json:"invitations"`
	Unanswered    int `json:"invitations_unanswered"`
	UnreadNotices int `json:"unread_notices"`
	// LettersUnread: letters, memos and circulars sent to this person and not opened yet (the "Letters for me" list).
	LettersUnread int `json:"letters_unread"`
}

func Summary(actor userModel.Users) MySummary {
	db := dbh()
	var s MySummary
	var n int64
	db.Model(&model.Action{}).Where("owner_id = ? AND status = ?", actor.ID, model.ActionOpen).Count(&n)
	s.OpenActions = int(n)
	db.Model(&model.Action{}).Where("owner_id = ? AND status = ? AND due_date <> '' AND due_date < ?", actor.ID, model.ActionOpen, today()).Count(&n)
	s.Overdue = int(n)
	var inv []model.MeetingPerson
	db.Raw(`SELECT p.* FROM sec_meeting_people p JOIN sec_meetings m ON m.id = p.meeting_id
		WHERE p.user_id = ? AND m.status = ? AND m.starts_at >= ?`, actor.ID, model.MeetPlanned, time.Now().Add(-2*time.Hour)).Scan(&inv)
	s.Invitations = len(inv)
	for _, p := range inv {
		if p.Reply == model.ReplyPending {
			s.Unanswered++
		}
	}
	// Circulars are counted under letters, and a withdrawn notice no longer asks to be read.
	db.Raw(`SELECT COUNT(*) FROM sec_notice_recipients r JOIN sec_notices n ON n.id = r.notice_id
		WHERE r.user_id = ? AND r.read_at IS NULL AND n.document_id = 0 AND n.withdrawn = ''`, actor.ID).Scan(&n)
	s.UnreadNotices = int(n)
	s.LettersUnread = UnreadLetters(actor.ID)
	return s
}
