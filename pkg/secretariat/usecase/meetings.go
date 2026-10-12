package usecase

// Meetings: plan with a clash check, invite, collect Coming / Cannot come, mark held, cancel, recur.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type MeetingIn struct {
	Title      string   `json:"title"`
	Venue      string   `json:"venue"`
	Agenda     string   `json:"agenda"`
	StartsAt   string   `json:"starts_at"` // "2006-01-02 15:04" Nigerian time, or RFC3339
	DurationM  int      `json:"duration_minutes"`
	PeopleIDs  []uint   `json:"people_ids"`
	Guests     []string `json:"guests"`
	Recurrence string   `json:"recurrence"`
	Confidence string   `json:"confidentiality"`
	// Force: create it even when the clash check found clashes (the Secretary decided).
	Force bool `json:"force"`
}

type MeetingPersonView struct {
	model.MeetingPerson
	Name string `json:"name"`
}

type MeetingView struct {
	model.Meeting
	People   []MeetingPersonView `json:"people"`
	Coming   int                 `json:"coming"`
	Cannot   int                 `json:"cannot"`
	Pending  int                 `json:"pending"`
	MyReply  string              `json:"my_reply,omitempty"`
	HasMinut bool                `json:"has_minutes"`
}

type Clash struct {
	Person string `json:"person"`
	Why    string `json:"why"`
}

type ClashResult struct {
	Clashes    []Clash `json:"clashes"`
	Suggestion string  `json:"suggestion,omitempty"` // the nearest time when nobody clashes
}

// parseWhen accepts "2006-01-02 15:04" (Nigerian time) or RFC3339.
func parseWhen(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if t, err := time.ParseInLocation("2006-01-02 15:04", s, WAT); err == nil {
		return t, nil
	}
	if t, err := time.ParseInLocation("2006-01-02T15:04", s, WAT); err == nil {
		return t, nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t, nil
	}
	return time.Time{}, errors.New("give the time as year-month-day hour:minute, for example 2026-10-20 10:00")
}

// opWindow is when an operation runs, best effort from its date and times (Nigerian time). A blank time means
// the whole day.
func opWindow(eventDate string, endDate *string, startTime, endTime string) (time.Time, time.Time, bool) {
	st := startTime
	if st == "" {
		st = "00:00"
	}
	start, err := time.ParseInLocation("2006-01-02 15:04", eventDate+" "+st, WAT)
	if err != nil {
		return time.Time{}, time.Time{}, false
	}
	ed := eventDate
	if endDate != nil && *endDate != "" {
		ed = *endDate
	}
	et := endTime
	if et == "" {
		et = "23:59"
	}
	end, err := time.ParseInLocation("2006-01-02 15:04", ed+" "+et, WAT)
	if err != nil || end.Before(start) {
		return time.Time{}, time.Time{}, false
	}
	return start, end, true
}

type opRow struct {
	ID        uint
	Name      string
	EventDate string
	EndDate   *string
	StartTime string
	EndTime   string
	GideonID  uint
}

// busyOn lists what a person is doing in [from, to): running operations and other meetings.
func busyOn(db *gorm.DB, userID uint, from, to time.Time, exceptMeeting uint) []string {
	var why []string
	var ops []opRow
	db.Raw(`SELECT o.id, o.name, o.event_date, o.end_date, o.start_time, o.end_time, o.gideon_id FROM operations o
		WHERE o.status IN ('active','scheduled') AND (o.gideon_id = ? OR o.id IN
		(SELECT operation_id FROM special_role_assignments WHERE user_id = ?))`, userID, userID).Scan(&ops)
	for _, o := range ops {
		s, e, ok := opWindow(o.EventDate, o.EndDate, o.StartTime, o.EndTime)
		if ok && s.Before(to) && e.After(from) {
			why = append(why, fmt.Sprintf("is on %s until %s", o.Name, e.In(WAT).Format("Mon 2 Jan, 3:04 pm")))
		}
	}
	var ms []model.Meeting
	db.Raw(`SELECT m.* FROM sec_meetings m JOIN sec_meeting_people p ON p.meeting_id = m.id
		WHERE p.user_id = ? AND m.status = ? AND m.id <> ? AND p.reply <> ?`, userID, model.MeetPlanned, exceptMeeting, model.ReplyCannot).Scan(&ms)
	for _, m := range ms {
		e := m.StartsAt.Add(time.Hour)
		if m.EndsAt != nil {
			e = *m.EndsAt
		}
		if m.StartsAt.Before(to) && e.After(from) {
			why = append(why, fmt.Sprintf("is in the meeting %q at %s", m.Title, m.StartsAt.In(WAT).Format("Mon 2 Jan, 3:04 pm")))
		}
	}
	return why
}

// CheckClash looks at everyone invited against running operations and other meetings, and suggests the
// nearest time (working hours, the next 14 days) when nobody clashes.
func CheckClash(actor userModel.Users, startsAt string, durationM int, peopleIDs []uint) (ClashResult, error) {
	if err := requireSecretary(actor); err != nil {
		return ClashResult{}, err
	}
	return previewClash(startsAt, durationM, peopleIDs, 0)
}

// PreviewClash is the read-only check for the Assistant's summary.
func PreviewClash(startsAt string, durationM int, peopleIDs []uint) (ClashResult, error) {
	return previewClash(startsAt, durationM, peopleIDs, 0)
}

func previewClash(startsAt string, durationM int, peopleIDs []uint, exceptMeeting uint) (ClashResult, error) {
	start, err := parseWhen(startsAt)
	if err != nil {
		return ClashResult{}, err
	}
	if durationM <= 0 {
		durationM = 60
	}
	db := dbh()
	dur := time.Duration(durationM) * time.Minute
	res := ClashResult{Clashes: []Clash{}}
	for _, id := range peopleIDs {
		for _, w := range busyOn(db, id, start, start.Add(dur), exceptMeeting) {
			res.Clashes = append(res.Clashes, Clash{Person: personName(db, id), Why: w})
		}
	}
	if len(res.Clashes) == 0 {
		return res, nil
	}
	// Nearest free slot: step by 30 minutes from the requested time, only 8am to 6pm Nigerian time.
	for t := start.Add(30 * time.Minute); t.Before(start.Add(14 * 24 * time.Hour)); t = t.Add(30 * time.Minute) {
		h := t.In(WAT).Hour()
		if h < 8 || t.Add(dur).In(WAT).Hour() > 18 || (t.Add(dur).In(WAT).Hour() == 18 && t.Add(dur).In(WAT).Minute() > 0) {
			continue
		}
		free := true
		for _, id := range peopleIDs {
			if len(busyOn(db, id, t, t.Add(dur), exceptMeeting)) > 0 {
				free = false
				break
			}
		}
		if free {
			res.Suggestion = t.In(WAT).Format("2006-01-02 15:04")
			break
		}
	}
	return res, nil
}

func meetingView(db *gorm.DB, m model.Meeting, viewer uint) MeetingView {
	v := MeetingView{Meeting: m, People: []MeetingPersonView{}}
	var ps []model.MeetingPerson
	db.Where("meeting_id = ?", m.ID).Order("id").Find(&ps)
	for _, p := range ps {
		name := p.GuestName
		if p.UserID != 0 {
			name = personName(db, p.UserID)
		}
		v.People = append(v.People, MeetingPersonView{MeetingPerson: p, Name: name})
		switch p.Reply {
		case model.ReplyComing:
			v.Coming++
		case model.ReplyCannot:
			v.Cannot++
		default:
			v.Pending++
		}
		if p.UserID == viewer && viewer != 0 {
			v.MyReply = p.Reply
		}
	}
	var n int64
	db.Model(&model.Minute{}).Where("meeting_id = ? AND status = ?", m.ID, model.StatusFiled).Count(&n)
	v.HasMinut = n > 0
	return v
}

// CreateMeeting plans a meeting and invites the people. It refuses when someone clashes unless Force is set.
func CreateMeeting(actor userModel.Users, in MeetingIn) (MeetingView, ClashResult, error) {
	if err := requireSecretary(actor); err != nil {
		return MeetingView{}, ClashResult{}, err
	}
	title := trim(in.Title, 160)
	if title == "" {
		return MeetingView{}, ClashResult{}, errors.New("the meeting needs a title")
	}
	start, err := parseWhen(in.StartsAt)
	if err != nil {
		return MeetingView{}, ClashResult{}, err
	}
	if start.Before(time.Now().Add(-time.Hour)) {
		return MeetingView{}, ClashResult{}, errors.New("that time has already passed")
	}
	people := dedupe(in.PeopleIDs)
	clash, err := previewClash(in.StartsAt, in.DurationM, people, 0)
	if err != nil {
		return MeetingView{}, ClashResult{}, err
	}
	if len(clash.Clashes) > 0 && !in.Force {
		return MeetingView{}, clash, errors.New("some people clash with that time (see the list); choose another time or confirm to go ahead")
	}
	db := dbh()
	dur := in.DurationM
	if dur <= 0 {
		dur = 60
	}
	end := start.Add(time.Duration(dur) * time.Minute)
	rec := strings.ToLower(strings.TrimSpace(in.Recurrence))
	if rec != "weekly" && rec != "monthly" {
		rec = ""
	}
	m := model.Meeting{Title: title, Venue: trim(in.Venue, 160), Agenda: strings.TrimSpace(in.Agenda), StartsAt: start, EndsAt: &end,
		Status: model.MeetPlanned, Recurrence: rec, CreatedBy: actor.ID, Confidential: cleanConf(in.Confidence)}
	if err := db.Create(&m).Error; err != nil {
		return MeetingView{}, clash, err
	}
	autoLink(db, "sec_meetings", m.ID, m.Title+" "+m.Agenda)
	for _, id := range people {
		db.Create(&model.MeetingPerson{MeetingID: m.ID, UserID: id, Reply: model.ReplyPending})
		notify(id, "You are invited: "+m.Title, fmt.Sprintf("%s, %s%s. Open the app to say if you are coming.", m.StartsAt.In(WAT).Format("Mon 2 Jan, 3:04 pm"), orDash(m.Venue), ""), "sec_meeting", m.ID)
	}
	for _, g := range in.Guests {
		if g = trim(g, 120); g != "" {
			db.Create(&model.MeetingPerson{MeetingID: m.ID, GuestName: g, Reply: model.ReplyComing})
		}
	}
	audit(actor, fmt.Sprintf("planned the meeting %q for %s", m.Title, m.StartsAt.In(WAT).Format("2 Jan 15:04")))
	return meetingView(db, m, actor.ID), clash, nil
}

func orDash(s string) string {
	if s == "" {
		return "venue to be told"
	}
	return s
}

func dedupe(ids []uint) []uint {
	seen := map[uint]bool{}
	out := []uint{}
	for _, id := range ids {
		if id != 0 && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// ListMeetings: the Secretary's view. scope: "upcoming" (default), "past" or "all".
func ListMeetings(actor userModel.Users, scope string) ([]MeetingView, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var ms []model.Meeting
	q := db.Order("starts_at ASC")
	switch scope {
	case "past":
		q = db.Where("starts_at < ?", time.Now()).Order("starts_at DESC")
	case "all":
		q = db.Order("starts_at DESC")
	default:
		q = db.Where("starts_at >= ? AND status = ?", time.Now().Add(-2*time.Hour), model.MeetPlanned).Order("starts_at ASC")
	}
	if err := q.Limit(100).Find(&ms).Error; err != nil {
		return nil, err
	}
	out := make([]MeetingView, 0, len(ms))
	for _, m := range ms {
		out = append(out, meetingView(db, m, actor.ID))
	}
	return out, nil
}

// GetMeeting is visible to the Secretary/Admin and to anybody invited.
func GetMeeting(actor userModel.Users, id uint) (MeetingView, error) {
	db := dbh()
	var m model.Meeting
	if err := db.First(&m, id).Error; err != nil {
		return MeetingView{}, errors.New("that meeting was not found")
	}
	if !IsSecretary(actor) {
		var n int64
		db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", id, actor.ID).Count(&n)
		if n == 0 {
			return MeetingView{}, errors.New("you were not invited to that meeting")
		}
	}
	return meetingView(db, m, actor.ID), nil
}

// MyInvitations: meetings I am invited to that have not happened yet.
func MyInvitations(actor userModel.Users) ([]MeetingView, error) {
	db := dbh()
	var ms []model.Meeting
	db.Raw(`SELECT m.* FROM sec_meetings m JOIN sec_meeting_people p ON p.meeting_id = m.id
		WHERE p.user_id = ? AND m.status = ? AND m.starts_at >= ? ORDER BY m.starts_at ASC LIMIT 50`,
		actor.ID, model.MeetPlanned, time.Now().Add(-2*time.Hour)).Scan(&ms)
	out := make([]MeetingView, 0, len(ms))
	for _, m := range ms {
		out = append(out, meetingView(db, m, actor.ID))
	}
	return out, nil
}

// Reply: an invited person says Coming or Cannot come (with a reason).
func Reply(actor userModel.Users, meetingID uint, reply, reason string) (MeetingView, error) {
	reply = strings.ToLower(strings.TrimSpace(reply))
	if reply != model.ReplyComing && reply != model.ReplyCannot {
		return MeetingView{}, errors.New("reply coming or cannot")
	}
	db := dbh()
	var m model.Meeting
	if err := db.First(&m, meetingID).Error; err != nil {
		return MeetingView{}, errors.New("that meeting was not found")
	}
	res := db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", meetingID, actor.ID).
		Updates(map[string]interface{}{"reply": reply, "reason": trim(reason, 255), "apology": reply == model.ReplyCannot})
	if res.Error != nil || res.RowsAffected == 0 {
		return MeetingView{}, errors.New("you were not invited to that meeting")
	}
	for _, s := range secretaryIDs(db) {
		verb := "is coming to"
		if reply == model.ReplyCannot {
			verb = "cannot come to"
		}
		if s != actor.ID {
			notify(s, "Meeting reply", fmt.Sprintf("%s %s %s.%s", personName(db, actor.ID), verb, m.Title, suffixReason(reason)), "sec_meeting", m.ID)
		}
	}
	return meetingView(db, m, actor.ID), nil
}

func suffixReason(r string) string {
	if r = strings.TrimSpace(r); r != "" {
		return " Reason: " + r
	}
	return ""
}

// MarkHeld records who was present and, for a recurring meeting, plans the next one.
func MarkHeld(actor userModel.Users, id uint, presentIDs []uint) (MeetingView, error) {
	if err := requireSecretary(actor); err != nil {
		return MeetingView{}, err
	}
	db := dbh()
	var m model.Meeting
	if err := db.First(&m, id).Error; err != nil {
		return MeetingView{}, errors.New("that meeting was not found")
	}
	if m.Status == model.MeetCancelled {
		return MeetingView{}, errors.New("that meeting was cancelled")
	}
	db.Model(&model.Meeting{}).Where("id = ?", id).Update("status", model.MeetHeld)
	db.Model(&model.MeetingPerson{}).Where("meeting_id = ?", id).Update("present", false)
	for _, p := range presentIDs {
		db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", id, p).Update("present", true)
	}
	if m.Recurrence != "" {
		next := m.StartsAt.AddDate(0, 0, 7)
		if m.Recurrence == "monthly" {
			next = m.StartsAt.AddDate(0, 1, 0)
		}
		var exists int64
		db.Model(&model.Meeting{}).Where("title = ? AND starts_at = ?", m.Title, next).Count(&exists)
		if exists == 0 {
			end := next.Add(time.Hour)
			if m.EndsAt != nil {
				end = next.Add(m.EndsAt.Sub(m.StartsAt))
			}
			nm := model.Meeting{Title: m.Title, Venue: m.Venue, Agenda: carryOverAgenda(db, m), StartsAt: next, EndsAt: &end,
				Status: model.MeetPlanned, Recurrence: m.Recurrence, CreatedBy: m.CreatedBy, Confidential: m.Confidential}
			if db.Create(&nm).Error == nil {
				var ps []model.MeetingPerson
				db.Where("meeting_id = ? AND user_id <> 0", id).Find(&ps)
				for _, p := range ps {
					db.Create(&model.MeetingPerson{MeetingID: nm.ID, UserID: p.UserID, Reply: model.ReplyPending})
				}
			}
		}
	}
	audit(actor, fmt.Sprintf("marked the meeting %q as held", m.Title))
	db.First(&m, id)
	return meetingView(db, m, actor.ID), nil
}

// carryOverAgenda: the next meeting starts with what is still open from this one (standing agenda memory).
func carryOverAgenda(db *gorm.DB, m model.Meeting) string {
	var open []model.Action
	db.Where("meeting_id = ? AND status = ?", m.ID, model.ActionOpen).Find(&open)
	if len(open) == 0 {
		return m.Agenda
	}
	var b strings.Builder
	b.WriteString("Matters arising (still open from the last meeting):\n")
	for _, a := range open {
		db.Model(&model.Action{}).Where("id = ?", a.ID).Update("carried_count", gorm.Expr("carried_count + 1"))
		who := a.OwnerText
		if a.OwnerID != 0 {
			who = personName(db, a.OwnerID)
		}
		b.WriteString(fmt.Sprintf("- %s (%s)\n", a.Text, strings.TrimSpace(who)))
	}
	return strings.TrimSpace(b.String())
}

// CancelMeeting cancels with a reason and tells the people invited.
func CancelMeeting(actor userModel.Users, id uint, reason string) (MeetingView, error) {
	if err := requireSecretary(actor); err != nil {
		return MeetingView{}, err
	}
	db := dbh()
	var m model.Meeting
	if err := db.First(&m, id).Error; err != nil {
		return MeetingView{}, errors.New("that meeting was not found")
	}
	if m.Status != model.MeetPlanned {
		return MeetingView{}, errors.New("only a planned meeting can be cancelled")
	}
	reason = trim(reason, 255)
	db.Model(&model.Meeting{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.MeetCancelled, "cancel_reason": reason})
	var ps []model.MeetingPerson
	db.Where("meeting_id = ? AND user_id <> 0", id).Find(&ps)
	for _, p := range ps {
		notify(p.UserID, "Meeting cancelled: "+m.Title, "The meeting on "+m.StartsAt.In(WAT).Format("Mon 2 Jan, 3:04 pm")+" is cancelled."+suffixReason(reason), "sec_meeting", m.ID)
	}
	audit(actor, fmt.Sprintf("cancelled the meeting %q", m.Title))
	db.First(&m, id)
	return meetingView(db, m, actor.ID), nil
}

// RemindMeetings sends the one-hour reminder to the people coming or not yet answered. Run every few minutes.
func RemindMeetings() int {
	db := dbh()
	var ms []model.Meeting
	db.Where("status = ? AND remindered = ? AND starts_at > ? AND starts_at <= ?", model.MeetPlanned, false, time.Now(), time.Now().Add(time.Hour)).Find(&ms)
	n := 0
	for _, m := range ms {
		var ps []model.MeetingPerson
		db.Where("meeting_id = ? AND user_id <> 0 AND reply <> ?", m.ID, model.ReplyCannot).Find(&ps)
		for _, p := range ps {
			notify(p.UserID, "Meeting in about an hour", fmt.Sprintf("%s at %s, %s.", m.Title, m.StartsAt.In(WAT).Format("3:04 pm"), orDash(m.Venue)), "sec_meeting", m.ID)
		}
		db.Model(&model.Meeting{}).Where("id = ?", m.ID).Update("remindered", true)
		n++
	}
	return n
}
