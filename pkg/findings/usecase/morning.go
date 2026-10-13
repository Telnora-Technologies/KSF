package usecase

// The morning summary: one short, plain picture of the day for the Admin (problems, operations today, what is overdue,
// what happened yesterday), and the once-a-day notification that carries it. Read-only: building the summary never
// changes anything. Tables of other modules are looked at only if they exist, so a missing one gives zeros.

import (
	"errors"
	"fmt"
	"log"
	"sort"
	"strings"
	"time"

	attModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/findings/model"
	"github.com/ksf-service/pkg/findings/repository"
	incModel "github.com/ksf-service/pkg/incident/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// NotifMorningSummary is the notification type of the daily summary (reference_type "morning_summary", no id).
const NotifMorningSummary notificationsModel.NotificationType = "morning_summary"

// MorningProblems counts the problems that are open or acknowledged now.
type MorningProblems struct {
	Total    int    `json:"total"`
	Critical int    `json:"critical"`
	Warning  int    `json:"warning"`
	Info     int    `json:"info"`
	Top      []View `json:"top"`
}

// MorningOp is an operation that is on today.
type MorningOp struct {
	ID          uint   `json:"id"`
	Name        string `json:"name"`
	Venue       string `json:"venue"`
	StartTime   string `json:"start_time"`
	Status      string `json:"status"`
	Gideon      string `json:"gideon"`
	RosterCount int    `json:"roster_count"`
	// Needs is a plain sentence of what is missing, or "" when nothing is.
	Needs string `json:"needs"`
}

// MorningOverdue counts what is late.
type MorningOverdue struct {
	EquipmentHolders  int      `json:"equipment_holders"`
	SecretariatAction int      `json:"secretariat_actions"`
	LettersWaiting    int      `json:"letters_waiting"`
	RoutineUnanswered int      `json:"routine_unanswered"`
	Lines             []string `json:"lines"`
}

// MorningYesterday is what happened yesterday (Nigerian days).
type MorningYesterday struct {
	Incidents         int `json:"incidents"`
	CriticalIncidents int `json:"critical_incidents"`
	CheckIns          int `json:"check_ins"`
	RefusedCheckIns   int `json:"refused_check_ins"`
}

// MorningSummary is the whole picture. Lines is all of it as short plain sentences.
type MorningSummary struct {
	Date            string           `json:"date"`
	GreetingTime    string           `json:"greeting_time_of_day"`
	Problems        MorningProblems  `json:"problems"`
	StartingToday   []MorningOp      `json:"starting_today"`
	Overdue         MorningOverdue   `json:"overdue"`
	Yesterday       MorningYesterday `json:"yesterday"`
	Lines           []string         `json:"lines"`
	nothingNeedsYou bool
}

// Morning builds the summary for now. Admin only.
func Morning(actor userModel.Users) (MorningSummary, error) {
	if err := requireAdmin(actor); err != nil {
		return MorningSummary{}, err
	}
	db := dbh()
	return buildMorning(db, time.Now())
}

func hasTable(db *gorm.DB, m interface{}) bool { return db.Migrator().HasTable(m) }

func timeOfDay(now time.Time) string {
	switch h := now.In(WAT).Hour(); {
	case h < 12:
		return "morning"
	case h < 17:
		return "afternoon"
	}
	return "evening"
}

func buildMorning(db *gorm.DB, now time.Time) (MorningSummary, error) {
	cfg := LoadSettings(db)
	wat := now.In(WAT)
	today := wat.Format("2006-01-02")
	s := MorningSummary{
		Date: today, GreetingTime: timeOfDay(now),
		Problems:      MorningProblems{Top: []View{}},
		StartingToday: []MorningOp{},
		Overdue:       MorningOverdue{Lines: []string{}},
	}
	if err := morningProblems(db, now, &s); err != nil {
		return s, err
	}
	if err := morningOps(db, today, &s); err != nil {
		return s, err
	}
	if err := morningOverdue(db, now, today, cfg, &s); err != nil {
		return s, err
	}
	if err := morningYesterday(db, wat, &s); err != nil {
		return s, err
	}
	s.Lines = morningLines(&s)
	return s, nil
}

func morningProblems(db *gorm.DB, now time.Time, s *MorningSummary) error {
	if !hasTable(db, &model.Finding{}) {
		return nil
	}
	counts, err := repository.Counts(db)
	if err != nil {
		return errors.New("could not count the problems")
	}
	for _, c := range counts {
		if c.Status == model.StatusResolved {
			continue
		}
		s.Problems.Total += c.N
		switch c.Severity {
		case model.SevCritical:
			s.Problems.Critical += c.N
		case model.SevWarning:
			s.Problems.Warning += c.N
		default:
			s.Problems.Info += c.N
		}
	}
	if s.Problems.Total == 0 {
		return nil
	}
	list, err := repository.List(db, []string{model.StatusOpen, model.StatusAcknowledged}, "", 1000)
	if err != nil {
		return errors.New("could not load the problems")
	}
	views := rank(list, now)
	if len(views) > 3 {
		views = views[:3]
	}
	s.Problems.Top = views
	return nil
}

func morningOps(db *gorm.DB, today string, s *MorningSummary) error {
	if !hasTable(db, &opModel.Operations{}) {
		return nil
	}
	var ops []opModel.Operations
	err := db.Where("(event_date = ? AND status IN ?) OR (status = ? AND event_date < ?)",
		today, []string{opModel.OperationStatusScheduled, opModel.OperationStatusActive}, opModel.OperationStatusActive, today).
		Order("start_time, id").Find(&ops).Error
	if err != nil {
		return errors.New("could not load today's operations")
	}
	if len(ops) == 0 {
		return nil
	}
	roster := map[uint]int{}
	if hasTable(db, &srModel.SpecialRoleAssignment{}) {
		ids := make([]uint, 0, len(ops))
		for _, o := range ops {
			ids = append(ids, o.ID)
		}
		var rows []struct {
			OperationID uint
			N           int
		}
		if err := db.Model(&srModel.SpecialRoleAssignment{}).Select("operation_id, COUNT(*) AS n").
			Where("operation_id IN ?", ids).Group("operation_id").Scan(&rows).Error; err != nil {
			return errors.New("could not count the rosters")
		}
		for _, r := range rows {
			roster[r.OperationID] = r.N
		}
	}
	for _, o := range ops {
		m := MorningOp{ID: o.ID, Name: o.Name, Venue: o.Venue, StartTime: o.StartTime, Status: o.Status,
			Gideon: personLabel(db, o.GideonId), RosterCount: roster[o.ID]}
		missing := []string{}
		if o.GideonId == 0 {
			missing = append(missing, "no Gideon yet")
		}
		if m.RosterCount == 0 {
			missing = append(missing, "nobody on the roster yet")
		}
		m.Needs = strings.Join(missing, " and ")
		s.StartingToday = append(s.StartingToday, m)
	}
	return nil
}

func countWhere(db *gorm.DB, m interface{}, query string, args ...interface{}) (int, error) {
	var n int64
	if err := db.Model(m).Where(query, args...).Count(&n).Error; err != nil {
		return 0, err
	}
	return int(n), nil
}

func morningOverdue(db *gorm.DB, now time.Time, today string, cfg Settings, s *MorningSummary) error {
	o := &s.Overdue
	if hasTable(db, &invModel.Move{}) && hasTable(db, &invModel.Item{}) {
		found, err := detectEquipmentOverdue(db, now, cfg)
		if err != nil {
			return errors.New("could not look at overdue equipment")
		}
		o.EquipmentHolders = len(found)
	}
	if hasTable(db, &secModel.Action{}) {
		n, err := countWhere(db, &secModel.Action{}, "status = ? AND due_date <> '' AND due_date < ?", secModel.ActionOpen, today)
		if err != nil {
			return errors.New("could not look at overdue actions")
		}
		o.SecretariatAction = n
	}
	if hasTable(db, &secModel.RegisterEntry{}) {
		n, err := countWhere(db, &secModel.RegisterEntry{},
			"direction = ? AND reply_due <> '' AND reply_due < ? AND status NOT IN ? AND (withdrawn = '' OR withdrawn IS NULL)",
			secModel.DirIn, today, []string{secModel.RegAnswered, secModel.RegClosed})
		if err != nil {
			return errors.New("could not look at letters waiting for a reply")
		}
		o.LettersWaiting = n
	}
	if hasTable(db, &rcModel.Request{}) && hasTable(db, &rcModel.RequestTarget{}) && hasTable(db, &opModel.Operations{}) {
		found, err := detectRoutineUnanswered(db, now, cfg)
		if err != nil {
			return errors.New("could not look at routine checks")
		}
		o.RoutineUnanswered = len(found)
	}
	if o.EquipmentHolders > 0 {
		o.Lines = append(o.Lines, fmt.Sprintf("%s equipment that should already be back.", holdersText(o.EquipmentHolders)))
	}
	if o.SecretariatAction > 0 {
		o.Lines = append(o.Lines, fmt.Sprintf("%s past its due date.", plural(o.SecretariatAction, "action is", "actions are")))
	}
	if o.LettersWaiting > 0 {
		o.Lines = append(o.Lines, fmt.Sprintf("%s still waiting for a reply after the reply date.", plural(o.LettersWaiting, "letter is", "letters are")))
	}
	if o.RoutineUnanswered > 0 {
		o.Lines = append(o.Lines, fmt.Sprintf("%s still not answered by everyone.", plural(o.RoutineUnanswered, "routine check request is", "routine check requests are")))
	}
	return nil
}

func holdersText(n int) string {
	if n == 1 {
		return "1 person or operation holds"
	}
	return fmt.Sprintf("%d people or operations hold", n)
}

func morningYesterday(db *gorm.DB, wat time.Time, s *MorningSummary) error {
	todayStart := time.Date(wat.Year(), wat.Month(), wat.Day(), 0, 0, 0, 0, WAT).UTC()
	yStart := todayStart.AddDate(0, 0, -1)
	y := &s.Yesterday
	var err error
	if hasTable(db, &incModel.Incident{}) {
		if y.Incidents, err = countWhere(db, &incModel.Incident{}, "created_at >= ? AND created_at < ?", yStart, todayStart); err != nil {
			return errors.New("could not count yesterday's incidents")
		}
		if y.CriticalIncidents, err = countWhere(db, &incModel.Incident{}, "created_at >= ? AND created_at < ? AND LOWER(severity) = ?", yStart, todayStart, "critical"); err != nil {
			return errors.New("could not count yesterday's incidents")
		}
	}
	if hasTable(db, &attModel.Attendance{}) {
		if y.CheckIns, err = countWhere(db, &attModel.Attendance{}, "checked_in_at >= ? AND checked_in_at < ?", yStart, todayStart); err != nil {
			return errors.New("could not count yesterday's check-ins")
		}
	}
	if hasTable(db, &attModel.CheckAttempt{}) {
		if y.RefusedCheckIns, err = countWhere(db, &attModel.CheckAttempt{}, "created_at >= ? AND created_at < ?", yStart, todayStart); err != nil {
			return errors.New("could not count yesterday's refused check-ins")
		}
	}
	return nil
}

func morningLines(s *MorningSummary) []string {
	lines := []string{"Good " + s.GreetingTime + "."}
	opNeeds := 0
	for _, o := range s.StartingToday {
		if o.Needs != "" {
			opNeeds++
		}
	}
	o := s.Overdue
	overdueTotal := o.EquipmentHolders + o.SecretariatAction + o.LettersWaiting + o.RoutineUnanswered
	s.nothingNeedsYou = s.Problems.Total == 0 && opNeeds == 0 && overdueTotal == 0

	// problems
	if s.Problems.Total > 0 {
		p := s.Problems
		parts := []string{}
		if p.Critical > 0 {
			parts = append(parts, fmt.Sprintf("%d critical", p.Critical))
		}
		if p.Warning > 0 {
			parts = append(parts, fmt.Sprintf("%d warning", p.Warning))
		}
		if p.Info > 0 {
			parts = append(parts, fmt.Sprintf("%d for your information", p.Info))
		}
		lines = append(lines, fmt.Sprintf("%s open: %s.", plural(p.Total, "problem is", "problems are"), strings.Join(parts, ", ")))
		if len(p.Top) > 0 {
			lines = append(lines, "Most important: "+strings.TrimRight(p.Top[0].Title, ".")+".")
		}
	}

	// operations today
	if len(s.StartingToday) > 0 {
		names := []string{}
		for i, op := range s.StartingToday {
			if i == 3 {
				names = append(names, fmt.Sprintf("and %d more", len(s.StartingToday)-3))
				break
			}
			if op.Status == opModel.OperationStatusActive && op.StartTime == "" {
				names = append(names, op.Name+" (running)")
			} else if op.StartTime != "" {
				names = append(names, op.Name+" at "+op.StartTime)
			} else {
				names = append(names, op.Name)
			}
		}
		lines = append(lines, fmt.Sprintf("%s on today: %s.", plural(len(s.StartingToday), "operation is", "operations are"), strings.Join(names, ", ")))
		shown := 0
		for _, op := range s.StartingToday {
			if op.Needs == "" {
				continue
			}
			if shown == 3 {
				break
			}
			shown++
			lines = append(lines, fmt.Sprintf("%s has %s.", op.Name, op.Needs))
		}
	}

	lines = append(lines, o.Lines...)

	if s.nothingNeedsYou {
		lines = append(lines, "Nothing needs you today.")
	}

	y := s.Yesterday
	if y.Incidents == 0 && y.CheckIns == 0 && y.RefusedCheckIns == 0 {
		lines = append(lines, "Yesterday there were no incidents and no check-ins.")
	} else {
		bits := []string{}
		inc := plural(y.Incidents, "incident", "incidents")
		if y.CriticalIncidents > 0 {
			inc += fmt.Sprintf(" (%d critical)", y.CriticalIncidents)
		}
		bits = append(bits, inc, plural(y.CheckIns, "check-in", "check-ins"))
		if y.RefusedCheckIns > 0 {
			bits = append(bits, plural(y.RefusedCheckIns, "refused check-in", "refused check-ins"))
		}
		lines = append(lines, "Yesterday: "+strings.Join(bits, ", ")+".")
	}
	if len(lines) > 10 {
		lines = lines[:10]
	}
	return lines
}

// headline is the few words after "Good morning:" in the notification title.
func headline(s MorningSummary) string {
	if s.nothingNeedsYou {
		return "nothing needs you today"
	}
	parts := []string{}
	if s.Problems.Total > 0 {
		t := plural(s.Problems.Total, "problem", "problems")
		if s.Problems.Critical > 0 {
			t += fmt.Sprintf(" (%d critical)", s.Problems.Critical)
		}
		parts = append(parts, t)
	}
	need := 0
	for _, o := range s.StartingToday {
		if o.Needs != "" {
			need++
		}
	}
	if need > 0 {
		parts = append(parts, plural(need, "operation needs attention", "operations need attention"))
	}
	if n := s.Overdue.EquipmentHolders + s.Overdue.SecretariatAction + s.Overdue.LettersWaiting + s.Overdue.RoutineUnanswered; n > 0 {
		parts = append(parts, fmt.Sprintf("%d overdue", n))
	}
	return strings.Join(parts, ", ")
}

// RunMorningDigest sends today's summary to every active Admin, once. It does nothing when the summary is switched
// off, when it is earlier than the chosen hour (Nigerian time), or when today's has already been sent. The day's row
// is inserted FIRST; only the caller that inserted it sends, so two runs or two servers never double-send and a
// restart after sending never sends again. It returns how many Admins were told.
func RunMorningDigest(db *gorm.DB, now time.Time) (sent int, err error) {
	cfg, err := loadSettings(db)
	if err != nil {
		return 0, fmt.Errorf("morning summary: could not read the settings: %v", err)
	}
	if !cfg.DigestEnabled() {
		return 0, nil
	}
	wat := now.In(WAT)
	if wat.Hour() < cfg.DigestHour() {
		return 0, nil
	}
	day := wat.Format("2006-01-02")
	won, err := repository.ClaimDigestDay(db, day, now)
	if err != nil {
		return 0, fmt.Errorf("morning summary: could not record the day: %v", err)
	}
	if !won {
		return 0, nil // already sent today (or another run is sending it)
	}
	sum, err := buildMorning(db, now)
	if err != nil {
		_ = repository.ReleaseDigestDay(db, day) // nobody was told: let a later run try again
		return 0, fmt.Errorf("morning summary: %v", err)
	}
	ids := adminIDs(db)
	if len(ids) == 0 {
		_ = repository.ReleaseDigestDay(db, day)
		return 0, nil
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	title := trim("Good morning: "+headline(sum), 200)
	body := trim(strings.Join(sum.Lines, " "), 500)
	for _, id := range ids {
		if _, nerr := notificationsUsecase.CreateNotification(id, NotifMorningSummary, title, body, "morning_summary", nil); nerr != nil {
			log.Println("findings: could not send the morning summary to admin", id, nerr)
			continue
		}
		sent++
	}
	return sent, nil
}

// RunMorningScheduled is what the scheduler calls after each findings round.
func RunMorningScheduled() {
	db := dbh()
	if db == nil {
		return
	}
	sent, err := RunMorningDigest(db, time.Now())
	if err != nil {
		log.Println("findings:", err)
		return
	}
	if sent > 0 {
		log.Printf("findings: morning summary sent to %d admin(s)\n", sent)
	}
}
