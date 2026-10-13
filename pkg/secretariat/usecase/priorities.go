package usecase

// What matters most today, ranked; the approval briefing for the Admin; and repeated-delay patterns. All of it is
// worked out from the records with plain rules and weights (no AI), and every item says WHY it ranks where it does.

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type Priority struct {
	Score  int               `json:"score"`
	Kind   string            `json:"kind"`
	Title  string            `json:"title"`
	Why    string            `json:"why"`
	Flow   string            `json:"flow,omitempty"`
	Fields map[string]string `json:"fields,omitempty"`
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// blockedCount is how many open actions wait directly for this one.
func blockedCount(db *gorm.DB, id uint) int {
	var n int64
	db.Model(&model.Action{}).Where("blocked_by_id = ? AND status = ?", id, model.ActionOpen).Count(&n)
	return int(n)
}

// Priorities ranks what needs attention now, highest first. Secretary or Admin; the Admin also sees what only the
// Admin can act on (operations without a Gideon, serious incidents, equipment requests).
func Priorities(actor userModel.Users) ([]Priority, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	return priorities(actor, true), nil
}

func priorities(actor userModel.Users, withPatterns bool) []Priority {
	db := dbh()
	now := time.Now()
	day := today()
	admin := IsAdmin(actor)
	var out []Priority
	add := func(p Priority) { out = append(out, p) }

	// letters waiting for the Admin
	var docs []model.Document
	db.Where("status = ?", model.DocAwaiting).Find(&docs)
	for _, d := range docs {
		age := daysBetween(dayOf(d.CreatedAt), day)
		p := Priority{Score: minInt(55+6*age, 90), Kind: "letter", Title: fmt.Sprintf("A %s waits for the Admin's approval: %s", d.Kind, d.Subject),
			Why: fmt.Sprintf("It has waited %d day(s). Nothing goes out until the Admin approves it.", age)}
		if admin {
			p.Flow = "sec-approve"
		}
		add(p)
	}

	// overdue actions (an action that waits for another is ranked through the one holding it up)
	var acts []model.Action
	db.Where("status = ? AND due_date <> '' AND due_date < ?", model.ActionOpen, day).Find(&acts)
	for _, a := range acts {
		if _, blocked := blockerOf(db, a); blocked {
			continue
		}
		late := daysBetween(a.DueDate, day)
		holding := blockedCount(db, a.ID)
		score := 40 + 8*minInt(late, 10) + 15*holding
		if a.Reschedules >= 2 {
			score += 15
		}
		v := actionView(db, a)
		why := fmt.Sprintf("%d day(s) late", late)
		if holding > 0 {
			why += fmt.Sprintf("; %d other action(s) cannot start until it is done", holding)
		}
		if a.Reschedules >= 2 {
			why += fmt.Sprintf("; its date has moved %d times", a.Reschedules)
		}
		p := Priority{Score: score, Kind: "action", Title: fmt.Sprintf("Overdue: %s (%s)", a.Text, v.OwnerName), Why: why + "."}
		if v.NextStep != "" {
			p.Why += " " + v.NextStep
		}
		p.Flow = "sec-open-actions"
		add(p)
	}
	var noOwner int64
	db.Model(&model.Action{}).Where("status = ? AND owner_id = 0", model.ActionOpen).Count(&noOwner)
	if noOwner > 0 {
		add(Priority{Score: 28, Kind: "action", Title: fmt.Sprintf("%d action(s) have no owner", noOwner), Why: "Nobody is reminded about an action nobody owns.", Flow: "sec-open-actions"})
	}

	// meetings soon with unanswered invitations
	var ms []model.Meeting
	db.Where("status = ? AND starts_at > ? AND starts_at < ?", model.MeetPlanned, now, now.Add(48*time.Hour)).Find(&ms)
	for _, m := range ms {
		pend := len(PendingInvitees(m.ID))
		if pend == 0 {
			continue
		}
		score := 38
		hours := int(m.StartsAt.Sub(now).Hours())
		if hours < 24 {
			score = 62
		}
		add(Priority{Score: score, Kind: "meeting", Title: fmt.Sprintf("%d people have not answered the invitation to %s", pend, m.Title),
			Why: fmt.Sprintf("It starts in about %d hour(s).", hours), Flow: "sec-chase-replies", Fields: map[string]string{"kind": "meeting", "meeting": fmt.Sprint(m.ID)}})
	}

	// letters whose reply is overdue
	var es []model.RegisterEntry
	db.Where("direction = ? AND withdrawn = '' AND status IN ? AND reply_due <> '' AND reply_due < ?", model.DirIn, []string{model.RegReceived, model.RegWith}, day).Find(&es)
	for _, e := range es {
		late := daysBetween(e.ReplyDue, day)
		add(Priority{Score: minInt(30+3*late, 60), Kind: "register", Title: fmt.Sprintf("The reply to %s (%s) is overdue", e.RefCode, e.Subject),
			Why: fmt.Sprintf("It was due %d day(s) ago.", late), Flow: "sec-waiting"})
	}

	// notices not read after two days
	var ns []model.Notice
	db.Where("withdrawn = '' AND created_at < ? AND created_at > ?", now.Add(-48*time.Hour), now.AddDate(0, 0, -7)).Find(&ns)
	for _, n := range ns {
		un := UnreadNames(n.ID)
		if len(un) == 0 {
			continue
		}
		add(Priority{Score: 14 + minInt(len(un), 10), Kind: "notice", Title: fmt.Sprintf("%d people have not read the notice “%s”", len(un), n.Title),
			Why: "It was sent more than two days ago.", Flow: "sec-chase-replies", Fields: map[string]string{"kind": "notice", "notice": fmt.Sprint(n.ID)}})
	}

	if withPatterns {
		if ps := patterns(db); len(ps) > 0 {
			add(Priority{Score: 20 + minInt(len(ps), 5)*2, Kind: "pattern", Title: fmt.Sprintf("%d repeated-delay pattern(s) found", len(ps)), Why: ps[0].Text, Flow: "sec-patterns"})
		}
	}

	if admin {
		out = append(out, adminPriorities(db, now)...)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Score > out[j].Score })
	if len(out) > 10 {
		out = out[:10]
	}
	return out
}

// adminPriorities are the things only the Admin can act on, read from the other modules' tables.
func adminPriorities(db *gorm.DB, now time.Time) []Priority {
	var out []Priority
	if db.Migrator().HasTable("operations") {
		var ops []opRow
		db.Raw(`SELECT id, name, event_date, end_date, start_time, end_time, gideon_id FROM operations WHERE status IN ('scheduled','active')`).Scan(&ops)
		for _, o := range ops {
			s, _, ok := opWindow(o.EventDate, o.EndDate, o.StartTime, o.EndTime)
			soon := ok && s.Before(now.Add(48*time.Hour))
			var people int64
			if db.Migrator().HasTable("special_role_assignments") {
				db.Table("special_role_assignments").Where("operation_id = ?", o.ID).Distinct("user_id").Count(&people)
			}
			if o.GideonID == 0 && soon {
				out = append(out, Priority{Score: 85, Kind: "operation", Title: o.Name + " has no Gideon", Why: "It starts within 48 hours or is already running.",
					Flow: "assign-gideon", Fields: map[string]string{"operation": fmt.Sprint(o.ID)}})
			}
			if people == 0 && soon {
				out = append(out, Priority{Score: 70, Kind: "operation", Title: o.Name + " has nobody on its roster", Why: "It starts within 48 hours or is already running.",
					Flow: "add-roster", Fields: map[string]string{"operation": fmt.Sprint(o.ID)}})
			}
		}
	}
	if db.Migrator().HasTable("incidents") {
		var n int64
		db.Table("incidents").Where("archived = ? AND LOWER(status) IN ? AND LOWER(severity) IN ?", false, []string{"open", "in progress"}, []string{"high", "critical"}).Count(&n)
		if n > 0 {
			out = append(out, Priority{Score: 80, Kind: "incident", Title: fmt.Sprintf("%d serious incident(s) are still open", n), Why: "High or critical incidents that nobody has closed.", Flow: "incidents-summary"})
		}
	}
	if db.Migrator().HasTable("inventory_requests") {
		var n int64
		db.Table("inventory_requests").Where("status = ?", "requested").Count(&n)
		if n > 0 {
			out = append(out, Priority{Score: 35, Kind: "equipment", Title: fmt.Sprintf("%d equipment request(s) wait for the Guardian", n), Why: "An operation is waiting for its equipment.", Flow: "inv-decide"})
		}
	}
	return out
}

// ---------------------------------------------------------------- the approval briefing

type ApprovalBriefData struct {
	Lines []string `json:"lines"`
	Flags []string `json:"flags"`
}

// ApprovalBrief tells the Admin what they need to know before approving a letter: who wrote it and when, to whom,
// what it says, anything that looks unfinished, and related letters already on record.
func ApprovalBrief(actor userModel.Users, docID uint) (ApprovalBriefData, error) {
	if err := requireSecretary(actor); err != nil {
		return ApprovalBriefData{}, err
	}
	return PreviewApprovalBrief(docID)
}

// PreviewApprovalBrief is the read-only version used in the Assistant's summary (the approval itself is Admin only).
func PreviewApprovalBrief(docID uint) (ApprovalBriefData, error) {
	db := dbh()
	var d model.Document
	if err := db.First(&d, docID).Error; err != nil {
		return ApprovalBriefData{}, fmt.Errorf("that document was not found")
	}
	b := ApprovalBriefData{}
	age := daysBetween(dayOf(d.CreatedAt), today())
	b.Lines = append(b.Lines, fmt.Sprintf("%s: %s. Written by %s %d day(s) ago.", strings.Title(d.Kind), d.Subject, personName(db, d.CreatedBy), age))
	if d.To != "" {
		b.Lines = append(b.Lines, "To: "+d.To)
	}
	if d.Kind == model.KindCircular {
		if ids, who, err := audienceIDs(db, d.Audience); err == nil {
			b.Lines = append(b.Lines, fmt.Sprintf("It will go to %s (%d people).", who, len(ids)))
		}
	}
	body := strings.Join(strings.Fields(d.Body), " ")
	if r := []rune(body); len(r) > 320 {
		body = string(r[:320]) + "…"
	}
	b.Lines = append(b.Lines, "It says: "+body)
	if d.OperationID != 0 {
		var name, status string
		db.Raw(`SELECT name FROM operations WHERE id = ?`, d.OperationID).Scan(&name)
		db.Raw(`SELECT status FROM operations WHERE id = ?`, d.OperationID).Scan(&status)
		if name != "" {
			b.Lines = append(b.Lines, fmt.Sprintf("About the operation %s (%s).", name, status))
			if status == "completed" || status == "archived" || status == "cancelled" {
				b.Flags = append(b.Flags, "That operation is "+status+", so check this is still wanted.")
			}
		}
	}
	if placeholderLeft(d.Body) || placeholderLeft(d.Subject) {
		b.Flags = append(b.Flags, "Some blanks in square brackets are still not filled in.")
	}
	if d.Kind != model.KindCircular && strings.TrimSpace(d.To) == "" {
		b.Flags = append(b.Flags, "Nobody is named as the addressee.")
	}
	if d.Confidential != model.ConfNormal {
		b.Flags = append(b.Flags, "It is marked "+d.Confidential+".")
	}
	if d.ReturnNote != "" {
		b.Flags = append(b.Flags, "It was sent back before: “"+d.ReturnNote+"”.")
	}
	// related letters in the last 90 days
	key := sigWords(d.Subject)
	if len(key) > 0 {
		var es []model.RegisterEntry
		db.Where("withdrawn = '' AND created_at > ?", time.Now().AddDate(0, 0, -90)).Order("created_at DESC").Limit(200).Find(&es)
		n := 0
		for _, e := range es {
			if len(overlap(key, sigWords(e.Subject+" "+e.Party))) >= 1 && n < 3 {
				b.Lines = append(b.Lines, fmt.Sprintf("Related letter: %s %s: %s (%s).", e.RefCode, e.Party, e.Subject, e.Status))
				n++
			}
		}
		var prev []model.Document
		db.Where("id <> ? AND status = ? AND created_at > ?", d.ID, model.DocSealed, time.Now().AddDate(0, 0, -90)).Order("created_at DESC").Limit(100).Find(&prev)
		for _, p := range prev {
			if len(overlap(key, sigWords(p.Subject))) >= 2 && n < 4 {
				b.Lines = append(b.Lines, fmt.Sprintf("Earlier %s on the same subject: %s: %s.", p.Kind, p.RefCode, p.Subject))
				n++
			}
		}
	}
	if len(b.Flags) == 0 {
		b.Flags = append(b.Flags, "Nothing looks unfinished.")
	}
	return b, nil
}

// ---------------------------------------------------------------- repeated-delay patterns

type Pattern struct {
	Kind  string `json:"kind"`
	Text  string `json:"text"`
	Who   string `json:"who,omitempty"`
	Count int    `json:"count"`
}

// Patterns finds what keeps slipping: people who keep missing deadlines, dates that keep moving, items carried
// from agenda to agenda, invitations never answered, letters piling up with one person, and people whose work
// holds up others. Secretary or Admin.
func Patterns(actor userModel.Users) ([]Pattern, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	return patterns(dbh()), nil
}

func patterns(db *gorm.DB) []Pattern {
	var out []Pattern
	day := today()
	since := time.Now().AddDate(0, 0, -60).In(WAT).Format("2006-01-02")

	// 1. missed deadlines per person (last 60 days)
	var acts []model.Action
	db.Where("status IN ? AND owner_id <> 0 AND due_date >= ? AND due_date <= ?", []string{model.ActionOpen, model.ActionDone}, since, day).Find(&acts)
	total, late := map[uint]int{}, map[uint]int{}
	for _, a := range acts {
		total[a.OwnerID]++
		missed := a.Status == model.ActionOpen && a.DueDate < day
		if a.Status == model.ActionDone && a.DoneAt != nil && dayOf(*a.DoneAt) > a.DueDate {
			missed = true
		}
		if missed {
			late[a.OwnerID]++
		}
	}
	for uid, l := range late {
		if t := total[uid]; t >= 3 && l >= 2 && l*2 >= t {
			name := personName(db, uid)
			out = append(out, Pattern{Kind: "missed", Who: name, Count: l, Text: fmt.Sprintf("%s was late or has missed %d of %d deadlines in the last 60 days.", name, l, t)})
		}
	}

	// 2 and 3. dates that keep moving, items carried again and again
	var open []model.Action
	db.Where("status = ?", model.ActionOpen).Find(&open)
	for _, a := range open {
		who := personName(db, a.OwnerID)
		if a.OwnerID == 0 {
			who = "nobody"
		}
		if a.Reschedules >= 2 {
			out = append(out, Pattern{Kind: "moved", Who: who, Count: a.Reschedules, Text: fmt.Sprintf("“%s” (%s) has had its date moved %d times.", a.Text, who, a.Reschedules)})
		}
		if a.CarriedCount >= 2 {
			out = append(out, Pattern{Kind: "carried", Who: who, Count: a.CarriedCount, Text: fmt.Sprintf("“%s” (%s) has been carried to %d meeting agendas without being finished.", a.Text, who, a.CarriedCount)})
		}
	}

	// 4. invitations never answered (of the last five meetings already past)
	type inv struct {
		UserID uint
		Reply  string
	}
	var rows []struct {
		UserID   uint
		Reply    string
		StartsAt time.Time
	}
	db.Raw(`SELECT p.user_id AS user_id, p.reply AS reply, m.starts_at AS starts_at FROM sec_meeting_people p
		JOIN sec_meetings m ON m.id = p.meeting_id WHERE p.user_id <> 0 AND m.status <> ? AND m.starts_at < ? AND m.starts_at > ?
		ORDER BY m.starts_at DESC`, model.MeetCancelled, time.Now(), time.Now().AddDate(0, 0, -120)).Scan(&rows)
	seen, silent := map[uint]int{}, map[uint]int{}
	for _, r := range rows {
		if seen[r.UserID] >= 5 {
			continue
		}
		seen[r.UserID]++
		if r.Reply == model.ReplyPending {
			silent[r.UserID]++
		}
	}
	for uid, n := range silent {
		if n >= 3 {
			name := personName(db, uid)
			out = append(out, Pattern{Kind: "silent", Who: name, Count: n, Text: fmt.Sprintf("%s did not answer %d of the last %d invitations.", name, n, seen[uid])})
		}
	}

	// 4b. absent from the last meetings (closed roll calls of meetings, not operations)
	var ab []struct {
		UserID uint
		Status string
	}
	db.Raw(`SELECT e.user_id AS user_id, e.status AS status FROM sec_roll_call_entries e
		JOIN sec_roll_calls c ON c.id = e.roll_call_id WHERE c.kind = ? AND c.status = ? AND e.user_id <> 0 AND e.removed_at IS NULL AND c.day > ?
		ORDER BY c.day DESC, c.id DESC`, model.RollMeeting, model.RollClosed, time.Now().AddDate(0, 0, -150).In(WAT).Format("2006-01-02")).Scan(&ab)
	seenM, absentM := map[uint]int{}, map[uint]int{}
	for _, r := range ab {
		if seenM[r.UserID] >= 5 {
			continue
		}
		seenM[r.UserID]++
		if r.Status == model.AttAbsent {
			absentM[r.UserID]++
		}
	}
	for uid, n := range absentM {
		if n >= 3 {
			name := personName(db, uid)
			out = append(out, Pattern{Kind: "absent", Who: name, Count: n, Text: fmt.Sprintf("%s was absent from %d of the last %d meetings.", name, n, seenM[uid])})
		}
	}

	// 5. letters piling up with one person
	var es []model.RegisterEntry
	db.Where("withdrawn = '' AND with_user_id <> 0 AND status IN ? AND created_at < ?", []string{model.RegReceived, model.RegWith}, time.Now().AddDate(0, 0, -7)).Find(&es)
	held := map[uint]int{}
	for _, e := range es {
		held[e.WithUserID]++
	}
	for uid, n := range held {
		if n >= 3 {
			name := personName(db, uid)
			out = append(out, Pattern{Kind: "letters", Who: name, Count: n, Text: fmt.Sprintf("%s holds %d letters that have waited more than a week for a reply.", name, n)})
		}
	}

	// 6. people whose work holds up others
	var blk []model.Action
	db.Where("status = ? AND blocked_by_id <> 0", model.ActionOpen).Find(&blk)
	hold := map[uint]int{}
	for _, b := range blk {
		var by model.Action
		if db.First(&by, b.BlockedByID).Error == nil && by.Status == model.ActionOpen && by.OwnerID != 0 {
			hold[by.OwnerID]++
		}
	}
	for uid, n := range hold {
		if n >= 2 {
			name := personName(db, uid)
			out = append(out, Pattern{Kind: "bottleneck", Who: name, Count: n, Text: fmt.Sprintf("%s's open work is holding up %d other actions.", name, n)})
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return out[i].Text < out[j].Text
	})
	return out
}

// weeklyDigest tells the Admin and the Secretary, once on Monday morning, what to look at this week.
func weeklyDigest(now time.Time) int {
	n := now.In(WAT)
	if n.Weekday() != time.Monday || n.Hour() < 8 || n.Hour() >= 19 {
		return 0
	}
	db := dbh()
	ymd := n.Year()*10000 + int(n.Month())*100 + n.Day()
	var seen int64
	db.Model(&model.Counter{}).Where("kind = ? AND year = ?", "DIG", ymd).Count(&seen)
	if seen > 0 {
		return 0
	}
	db.Create(&model.Counter{Kind: "DIG", Year: ymd, N: 1})
	ps := priorities(userModel.Users{Roles: []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_SECRETARIAT}}}}, false)
	pats := patterns(db)
	if len(ps) == 0 && len(pats) == 0 {
		return 0
	}
	var lines []string
	for i, p := range ps {
		if i >= 3 {
			break
		}
		lines = append(lines, p.Title)
	}
	body := strings.Join(lines, "; ")
	if len(pats) > 0 {
		body += fmt.Sprintf(". %d repeated-delay pattern(s): %s", len(pats), pats[0].Text)
	}
	sent := 0
	for _, id := range append(adminIDs(db), secretaryIDs(db)...) {
		notify(id, "This week at the Secretariat", trimBody(body), "sec_digest", 0)
		sent++
	}
	return sent
}
