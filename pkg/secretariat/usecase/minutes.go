package usecase

// Minutes builder. The Secretary types plain lines:
//
//	present: Gideon Obi, Mia Obi
//	apologies: Tom
//	discussed: venue change for Rising Sun
//	decided: use the Lekki gate
//	action: Mia - confirm radios - Friday
//
// and gets formatted, numbered minutes, the decisions filed, and every action created with an owner and a
// deadline (the owners are told at once). Typed names are matched to real accounts, typos forgiven.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type ParsedAction struct {
	OwnerID   uint   `json:"owner_id"`
	OwnerName string `json:"owner_name"` // matched account name, or the text as typed
	Matched   bool   `json:"matched"`
	Text      string `json:"text"`
	Due       string `json:"due,omitempty"` // YYYY-MM-DD
}

type Parsed struct {
	Title      string         `json:"title,omitempty"`
	Chair      string         `json:"chair,omitempty"`
	PresentIDs []uint         `json:"present_ids"`
	Present    []string       `json:"present"`
	Guests     []string       `json:"guests"` // typed names that matched nobody (recorded in the minutes only)
	Apologies  []string       `json:"apologies"`
	Discussed  []string       `json:"discussed"`
	Decisions  []string       `json:"decisions"`
	Actions    []ParsedAction `json:"actions"`
	Warnings   []string       `json:"warnings"`
}

var prefixRe = regexp.MustCompile(`(?i)^\s*(title|chair|present|attendance|attendees|apologies|apology|absent|discussed|discussion|note|item|agenda|decided|decision|resolved|resolution|action|actions|todo|task)\s*[:\-]\s*(.*)$`)

func splitNames(s string) []string {
	s = strings.NewReplacer(" and ", ",", ";", ",", "&", ",").Replace(s)
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

var weekdays = map[string]time.Weekday{
	"sunday": time.Sunday, "sun": time.Sunday, "monday": time.Monday, "mon": time.Monday, "tuesday": time.Tuesday, "tue": time.Tuesday, "tues": time.Tuesday,
	"wednesday": time.Wednesday, "wed": time.Wednesday, "thursday": time.Thursday, "thu": time.Thursday, "thur": time.Thursday, "thurs": time.Thursday,
	"friday": time.Friday, "fri": time.Friday, "saturday": time.Saturday, "sat": time.Saturday,
}

var months = map[string]time.Month{
	"jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3, "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6,
	"jul": 7, "july": 7, "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9, "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}

var inDaysRe = regexp.MustCompile(`^in (\d+) days?$`)
var dayMonthRe = regexp.MustCompile(`^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:\s+(\d{4}))?$`)
var slashRe = regexp.MustCompile(`^(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?$`)

// ParseDue turns a typed deadline into a day (Nigerian time): friday, next monday, tomorrow, in 3 days, 20 oct,
// 20/10, 2026-10-20, end of week. "" or unreadable gives ("", false).
func ParseDue(s string, now time.Time) (string, bool) {
	s = strings.ToLower(strings.TrimSpace(s))
	s = strings.TrimPrefix(s, "by ")
	s = strings.TrimPrefix(s, "on ")
	s = strings.TrimSpace(strings.TrimSuffix(s, "."))
	if s == "" {
		return "", false
	}
	n := now.In(WAT)
	base := time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, WAT)
	switch s {
	case "today", "tonight":
		return base.Format("2006-01-02"), true
	case "tomorrow", "tmr", "tmrw":
		return base.AddDate(0, 0, 1).Format("2006-01-02"), true
	case "next week":
		return base.AddDate(0, 0, 7).Format("2006-01-02"), true
	case "end of week", "end of the week", "this week":
		d := (int(time.Friday) - int(base.Weekday()) + 7) % 7
		return base.AddDate(0, 0, d).Format("2006-01-02"), true
	case "next month":
		return base.AddDate(0, 1, 0).Format("2006-01-02"), true
	}
	if t, err := time.ParseInLocation("2006-01-02", s, WAT); err == nil {
		return t.Format("2006-01-02"), true
	}
	if m := inDaysRe.FindStringSubmatch(s); m != nil {
		d, _ := strconv.Atoi(m[1])
		return base.AddDate(0, 0, d).Format("2006-01-02"), true
	}
	next := strings.HasPrefix(s, "next ")
	w := strings.TrimPrefix(s, "next ")
	w = strings.TrimPrefix(w, "this ")
	if wd, ok := weekdays[w]; ok {
		d := (int(wd) - int(base.Weekday()) + 7) % 7
		if d == 0 {
			d = 7 // the same weekday as today means next week
		}
		if next && d <= 2 {
			d += 7 // "next monday" said on a Saturday means the week after
		}
		return base.AddDate(0, 0, d).Format("2006-01-02"), true
	}
	if m := dayMonthRe.FindStringSubmatch(s); m != nil {
		if mo, ok := months[m[2]]; ok {
			day, _ := strconv.Atoi(m[1])
			y := base.Year()
			if m[3] != "" {
				y, _ = strconv.Atoi(m[3])
			}
			t := time.Date(y, mo, day, 0, 0, 0, 0, WAT)
			if m[3] == "" && t.Before(base) {
				t = t.AddDate(1, 0, 0)
			}
			return t.Format("2006-01-02"), true
		}
	}
	if m := slashRe.FindStringSubmatch(s); m != nil {
		day, _ := strconv.Atoi(m[1])
		mo, _ := strconv.Atoi(m[2])
		y := base.Year()
		if m[3] != "" {
			y, _ = strconv.Atoi(m[3])
			if y < 100 {
				y += 2000
			}
		}
		if mo >= 1 && mo <= 12 && day >= 1 && day <= 31 {
			t := time.Date(y, time.Month(mo), day, 0, 0, 0, 0, WAT)
			if m[3] == "" && t.Before(base) {
				t = t.AddDate(1, 0, 0)
			}
			return t.Format("2006-01-02"), true
		}
	}
	return "", false
}

var actionToRe = regexp.MustCompile(`(?i)^(.+?)\s+(?:to|will|should)\s+(.+?)(?:\s+by\s+(.+))?$`)

func parseAction(line string, now time.Time) (ParsedAction, string) {
	var owner, text, due string
	parts := regexp.MustCompile(`\s[-–—]\s|\s*;\s*|\s*\|\s*`).Split(line, -1)
	if len(parts) >= 2 {
		owner, text = strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1])
		if len(parts) >= 3 {
			due = strings.TrimSpace(parts[2])
		}
	} else if m := actionToRe.FindStringSubmatch(line); m != nil {
		owner, text, due = strings.TrimSpace(m[1]), strings.TrimSpace(m[2]), strings.TrimSpace(m[3])
	} else {
		text = strings.TrimSpace(line)
	}
	a := ParsedAction{Text: text}
	warn := ""
	if owner != "" {
		if p, ok := resolveOne(owner); ok {
			a.OwnerID, a.OwnerName, a.Matched = p.ID, p.Name(), true
		} else {
			a.OwnerName = owner
			warn = fmt.Sprintf("I could not tell who %q is (no account, or more than one). The action has no owner yet.", owner)
		}
	} else {
		warn = fmt.Sprintf("The action %q has no owner.", text)
	}
	if due != "" {
		if d, ok := ParseDue(due, now); ok {
			a.Due = d
		} else {
			warn = strings.TrimSpace(warn + fmt.Sprintf(" I could not read the date %q.", due))
		}
	}
	return a, warn
}

// ParseMinutes reads the typed lines. Lines with no label are taken as discussion notes.
func ParseMinutes(lines string, now time.Time) Parsed {
	p := Parsed{PresentIDs: []uint{}, Present: []string{}, Guests: []string{}, Apologies: []string{}, Discussed: []string{},
		Decisions: []string{}, Actions: []ParsedAction{}, Warnings: []string{}}
	seen := map[uint]bool{}
	for _, raw := range strings.Split(strings.ReplaceAll(lines, "\r", ""), "\n") {
		raw = strings.TrimSpace(strings.TrimLeft(raw, "-*• "))
		if raw == "" {
			continue
		}
		label, rest := "note", raw
		if m := prefixRe.FindStringSubmatch(raw); m != nil {
			label, rest = strings.ToLower(m[1]), strings.TrimSpace(m[2])
		}
		if rest == "" {
			continue
		}
		switch label {
		case "title", "agenda":
			if p.Title == "" {
				p.Title = rest
			}
		case "chair":
			p.Chair = rest
		case "present", "attendance", "attendees":
			for _, n := range splitNames(rest) {
				if pe, ok := resolveOne(n); ok {
					if !seen[pe.ID] {
						seen[pe.ID] = true
						p.PresentIDs = append(p.PresentIDs, pe.ID)
						p.Present = append(p.Present, pe.Name())
					}
				} else {
					p.Guests = append(p.Guests, n)
				}
			}
		case "apologies", "apology", "absent":
			for _, n := range splitNames(rest) {
				if pe, ok := resolveOne(n); ok {
					p.Apologies = append(p.Apologies, pe.Name())
				} else {
					p.Apologies = append(p.Apologies, n)
				}
			}
		case "decided", "decision", "resolved", "resolution":
			p.Decisions = append(p.Decisions, rest)
		case "action", "actions", "todo", "task":
			a, w := parseAction(rest, now)
			p.Actions = append(p.Actions, a)
			if w != "" {
				p.Warnings = append(p.Warnings, w)
			}
		default:
			p.Discussed = append(p.Discussed, rest)
		}
	}
	if len(p.Guests) > 0 {
		p.Warnings = append(p.Warnings, "Not matched to an account (recorded as guests in the minutes only): "+strings.Join(p.Guests, ", "))
	}
	return p
}

func formatDue(d string) string {
	if d == "" {
		return "no date"
	}
	if t, err := time.ParseInLocation("2006-01-02", d, WAT); err == nil {
		return "due " + t.Format("Mon 2 Jan 2006")
	}
	return "due " + d
}

// formatBody builds the finished minutes text.
func formatBody(title, ref string, when time.Time, venue string, chair string, p Parsed, prepared string) string {
	var b strings.Builder
	b.WriteString("MINUTES OF " + strings.ToUpper(title) + "\n")
	b.WriteString("Reference: " + ref + "\n")
	b.WriteString("Date: " + when.In(WAT).Format("Monday 2 January 2006, 3:04 pm") + "\n")
	if venue != "" {
		b.WriteString("Venue: " + venue + "\n")
	}
	if chair != "" {
		b.WriteString("Chair: " + chair + "\n")
	}
	b.WriteString("\n")
	names := append(append([]string{}, p.Present...), p.Guests...)
	if len(names) > 0 {
		b.WriteString("Present: " + strings.Join(names, ", ") + "\n")
	}
	if len(p.Apologies) > 0 {
		b.WriteString("Apologies: " + strings.Join(p.Apologies, ", ") + "\n")
	}
	if len(p.Discussed) > 0 {
		b.WriteString("\nDISCUSSION\n")
		for i, d := range p.Discussed {
			b.WriteString(fmt.Sprintf("%d. %s\n", i+1, d))
		}
	}
	if len(p.Decisions) > 0 {
		b.WriteString("\nDECISIONS\n")
		for i, d := range p.Decisions {
			b.WriteString(fmt.Sprintf("D%d. %s\n", i+1, d))
		}
	}
	if len(p.Actions) > 0 {
		b.WriteString("\nACTIONS\n")
		for i, a := range p.Actions {
			who := a.OwnerName
			if who == "" {
				who = "owner to be named"
			}
			b.WriteString(fmt.Sprintf("A%d. %s: %s (%s)\n", i+1, who, a.Text, formatDue(a.Due)))
		}
	}
	b.WriteString("\nPrepared by " + prepared + " (Secretariat).\n")
	return b.String()
}

type MinutesIn struct {
	MeetingID  uint   `json:"meeting_id"`
	Title      string `json:"title"` // used when there is no meeting yet
	Venue      string `json:"venue"`
	Lines      string `json:"lines"`
	Confidence string `json:"confidentiality"`
	Preview    bool   `json:"preview"`
}

type MinutesResult struct {
	Parsed  Parsed         `json:"parsed"`
	Body    string         `json:"body"`
	Minute  *model.Minute  `json:"minute,omitempty"`
	Actions []model.Action `json:"actions,omitempty"`
	Message string         `json:"message"`
}

// BuildMinutes parses the lines and (unless Preview) files the minutes, the decisions and the actions.
func BuildMinutes(actor userModel.Users, in MinutesIn) (MinutesResult, error) {
	if err := requireSecretary(actor); err != nil {
		return MinutesResult{}, err
	}
	return buildMinutes(actor, in)
}

// PreviewMinutes is the read-only preview for the Assistant's summary (the action itself re-checks the role).
func PreviewMinutes(actorID uint, in MinutesIn) (MinutesResult, error) {
	in.Preview = true
	return buildMinutes(userModel.Users{ID: actorID}, in)
}

func buildMinutes(actor userModel.Users, in MinutesIn) (MinutesResult, error) {
	if strings.TrimSpace(in.Lines) == "" {
		return MinutesResult{}, errors.New("type what happened: present, discussed, decided and action lines")
	}
	db := dbh()
	now := time.Now()
	p := ParseMinutes(in.Lines, now)
	var m model.Meeting
	if in.MeetingID != 0 {
		if err := db.First(&m, in.MeetingID).Error; err != nil {
			return MinutesResult{}, errors.New("that meeting was not found")
		}
	}
	title := trim(in.Title, 160)
	if title == "" {
		title = p.Title
	}
	if title == "" && m.ID != 0 {
		title = m.Title
	}
	if title == "" {
		return MinutesResult{}, errors.New("the minutes need a title (a title: line, or choose the meeting)")
	}
	when, venue := now, trim(in.Venue, 160)
	if m.ID != 0 {
		when, venue = m.StartsAt, m.Venue
	}
	prepared := personName(db, actor.ID)
	if in.Preview {
		return MinutesResult{Parsed: p, Body: formatBody(title, "KSF/MIN/(number given when filed)", when, venue, p.Chair, p, prepared),
			Message: "This is how the minutes will look. Nothing is filed yet."}, nil
	}
	var res MinutesResult
	err := db.Transaction(func(tx *gorm.DB) error {
		if m.ID == 0 {
			m = model.Meeting{Title: title, Venue: venue, StartsAt: now, Status: model.MeetHeld, CreatedBy: actor.ID, Confidential: cleanConf(in.Confidence)}
			if err := tx.Create(&m).Error; err != nil {
				return err
			}
			autoLink(tx, "sec_meetings", m.ID, m.Title)
			tx.First(&m, m.ID)
		}
		ref, err := nextRef(tx, model.RefMinutes)
		if err != nil {
			return err
		}
		min := model.Minute{MeetingID: m.ID, RefCode: ref, Title: title, Body: formatBody(title, ref, when, venue, p.Chair, p, prepared),
			Status: model.StatusFiled, Confidential: cleanConf(in.Confidence), CreatedBy: actor.ID}
		if err := tx.Create(&min).Error; err != nil {
			return err
		}
		for _, d := range p.Decisions {
			if err := tx.Create(&model.Decision{MinuteID: min.ID, MeetingID: m.ID, Text: trim(d, 2000)}).Error; err != nil {
				return err
			}
		}
		for _, a := range p.Actions {
			act := model.Action{MeetingID: m.ID, MinuteID: min.ID, Text: trim(a.Text, 500), OwnerID: a.OwnerID, DueDate: a.Due, Status: model.ActionOpen, CreatedBy: actor.ID}
			if !a.Matched {
				act.OwnerText = trim(a.OwnerName, 120)
			}
			if m.MatterID != 0 {
				act.MatterID = m.MatterID
			}
			if err := tx.Create(&act).Error; err != nil {
				return err
			}
			if act.MatterID == 0 {
				autoLink(tx, "sec_actions", act.ID, act.Text)
			}
			res.Actions = append(res.Actions, act)
		}
		// Who was there: mark present and held.
		tx.Model(&model.Meeting{}).Where("id = ?", m.ID).Update("status", model.MeetHeld)
		for _, id := range p.PresentIDs {
			var n int64
			tx.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", m.ID, id).Count(&n)
			if n == 0 {
				tx.Create(&model.MeetingPerson{MeetingID: m.ID, UserID: id, Reply: model.ReplyComing, Present: true})
			} else {
				tx.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", m.ID, id).Updates(map[string]interface{}{"present": true})
			}
		}
		for _, g := range p.Guests {
			tx.Create(&model.MeetingPerson{MeetingID: m.ID, GuestName: g, Reply: model.ReplyComing, Present: true})
		}
		res.Minute = &min
		return nil
	})
	if err != nil {
		return MinutesResult{}, err
	}
	for _, a := range res.Actions {
		if a.OwnerID != 0 {
			notify(a.OwnerID, "New action for you", fmt.Sprintf("%s (%s). From the minutes %s.", a.Text, formatDue(a.DueDate), res.Minute.RefCode), "sec_action", a.ID)
		}
	}
	res.Parsed, res.Body = p, res.Minute.Body
	res.Message = fmt.Sprintf("Filed as %s with %d decision(s) and %d action(s).", res.Minute.RefCode, len(p.Decisions), len(res.Actions))
	audit(actor, "filed the minutes "+res.Minute.RefCode)
	return res, nil
}

type MinuteView struct {
	model.Minute
	MeetingTitle string           `json:"meeting_title,omitempty"`
	Decisions    []model.Decision `json:"decisions,omitempty"`
	Actions      []ActionView     `json:"actions,omitempty"`
}

func meetingPeopleIDs(db *gorm.DB, meetingID uint) []uint {
	var ids []uint
	db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id <> 0", meetingID).Pluck("user_id", &ids)
	return ids
}

func canSeeMinute(db *gorm.DB, actor userModel.Users, m model.Minute) bool {
	if m.Confidential == model.ConfAdminOnly {
		if actor.ID == m.CreatedBy {
			return true
		}
		for _, id := range meetingPeopleIDs(db, m.MeetingID) {
			if id == actor.ID {
				return true
			}
		}
		return false
	}
	if IsSecretary(actor) || actor.ID == m.CreatedBy {
		return true
	}
	for _, id := range meetingPeopleIDs(db, m.MeetingID) {
		if id == actor.ID {
			return true
		}
	}
	return false
}

// ListMinutes: the minutes the person may open, newest first.
func ListMinutes(actor userModel.Users, search string) ([]model.Minute, error) {
	db := dbh()
	s := strings.TrimSpace(search)
	out := visibleMinutes(db, actor, func() *gorm.DB {
		q := db.Order("created_at DESC, id DESC")
		if s != "" {
			q = q.Where("title LIKE ? OR body LIKE ? OR ref_code LIKE ?", "%"+s+"%", "%"+s+"%", "%"+s+"%")
		}
		return q
	}, 200)
	return out, nil
}

// visibleMinutes collects up to max minutes the person may open. The visibility check is applied BEFORE the
// limit: it reads the newest first in batches and keeps going, so a person who may only open a few minutes still
// gets them even when 200 newer minutes belong to meetings they were not in.
func visibleMinutes(db *gorm.DB, actor userModel.Users, base func() *gorm.DB, max int) []model.Minute {
	out := []model.Minute{}
	const batch = 200
	for offset := 0; len(out) < max; offset += batch {
		var rows []model.Minute
		if err := base().Offset(offset).Limit(batch).Find(&rows).Error; err != nil || len(rows) == 0 {
			break
		}
		for _, m := range rows {
			if len(out) < max && canSeeMinute(db, actor, m) {
				out = append(out, m)
			}
		}
		if len(rows) < batch {
			break
		}
	}
	return out
}

func GetMinute(actor userModel.Users, id uint) (MinuteView, error) {
	db := dbh()
	var m model.Minute
	if err := db.First(&m, id).Error; err != nil || !canSeeMinute(db, actor, m) {
		return MinuteView{}, errors.New("those minutes were not found")
	}
	v := MinuteView{Minute: m}
	var mt model.Meeting
	if db.First(&mt, m.MeetingID).Error == nil {
		v.MeetingTitle = mt.Title
	}
	db.Where("minute_id = ?", id).Order("id").Find(&v.Decisions)
	var as []model.Action
	db.Where("minute_id = ?", id).Order("id").Find(&as)
	for _, a := range as {
		v.Actions = append(v.Actions, actionView(db, a))
	}
	return v, nil
}

// WithdrawMinute keeps the minutes in the record but marks them withdrawn, with the reason.
func WithdrawMinute(actor userModel.Users, id uint, reason string) error {
	if err := requireSecretary(actor); err != nil {
		return err
	}
	reason = trim(reason, 255)
	if reason == "" {
		return errors.New("give the reason it is withdrawn")
	}
	db := dbh()
	res := db.Model(&model.Minute{}).Where("id = ? AND status = ?", id, model.StatusFiled).Updates(map[string]interface{}{"status": model.StatusWithdrawn, "withdrawn": reason})
	if res.Error != nil || res.RowsAffected == 0 {
		return errors.New("those minutes were not found or are already withdrawn")
	}
	audit(actor, fmt.Sprintf("withdrew minutes #%d: %s", id, reason))
	return nil
}
