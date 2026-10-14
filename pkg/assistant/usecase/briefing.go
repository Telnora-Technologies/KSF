package usecase

// The Assistant's briefing: what needs the Admin's attention right now, worked out from the real
// data (no AI): operations about to start with nobody in charge, running operations with no Gideon,
// people who have not checked in, routine-check problems, serious open incidents. Each item that
// can be fixed comes with a button that starts the right action with the operation already chosen.
// It is shown when the Assistant opens, and on request ("briefing", "what needs attention").

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	opUsecase "github.com/ksf-service/pkg/operations/usecase"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	rcUsecase "github.com/ksf-service/pkg/routine_check/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

const maxBriefingItems = 12

type briefingItem struct {
	line string
	fix  *model.Option
}

type briefingOp struct {
	ID        uint
	Name      string
	Status    string
	EventDate string
	StartTime string
	EndDate   *string
	EndTime   string
	GideonID  uint
}

func idText(id uint) string { return strconv.FormatUint(uint64(id), 10) }

func countWhere(db *gorm.DB, table, where string, args ...interface{}) int64 {
	if !db.Migrator().HasTable(table) {
		return 0
	}
	var n int64
	db.Table(table).Where(where, args...).Count(&n)
	return n
}

func (b briefingOp) asOperation() opModel.Operations {
	return opModel.Operations{ID: b.ID, Name: b.Name, EventDate: b.EventDate, StartTime: b.StartTime, EndDate: b.EndDate, EndTime: b.EndTime}
}

// buildBriefing collects what needs attention. It never fails: an item whose data cannot be read is
// simply left out.
func buildBriefing(db *gorm.DB, actor userModel.Users) []briefingItem {
	now := time.Now().In(timeutil.WAT)
	today := now.Format("2006-01-02")
	var items []briefingItem

	var ops []briefingOp
	db.Table("operations").
		Select("id, name, status, event_date, start_time, end_date, end_time, gideon_id").
		Where("status IN ?", []string{opModel.OperationStatusScheduled, opModel.OperationStatusActive}).
		Order("event_date, start_time").Limit(60).Scan(&ops)

	for _, op := range ops {
		id := idText(op.ID)
		switch op.Status {
		case opModel.OperationStatusScheduled:
			start, ok := opUsecase.StartMoment(op.asOperation())
			if !ok || start.After(now.AddDate(0, 0, 7)) {
				continue
			}
			var problems []string
			var fix *model.Option
			if op.GideonID == 0 {
				problems = append(problems, "no Gideon yet")
				fix = &model.Option{Value: "fix-gideon-" + id, Label: "Assign a Gideon to " + op.Name, Flow: "assign-gideon", Fields: map[string]string{"operation": id}}
			}
			if countWhere(db, "special_role_assignments", "operation_id = ?", op.ID) == 0 {
				problems = append(problems, "nobody on the roster")
				if fix == nil {
					fix = &model.Option{Value: "fix-roster-" + id, Label: "Put people on " + op.Name, Flow: "add-roster", Fields: map[string]string{"operation": id}}
				}
			}
			soon := start.Before(now.Add(24 * time.Hour))
			if len(problems) == 0 && !soon {
				continue
			}
			line := fmt.Sprintf("• %s is scheduled to start %s (Nigerian time)", op.Name, opUsecase.StartText(op.asOperation()))
			if len(problems) > 0 {
				line += ": " + strings.Join(problems, ", ")
			}
			items = append(items, briefingItem{line + ".", fix})
		case opModel.OperationStatusActive:
			if op.GideonID == 0 {
				items = append(items, briefingItem{
					fmt.Sprintf("• %s is running with no Gideon.", op.Name),
					&model.Option{Value: "fix-gideon-" + id, Label: "Assign a Gideon to " + op.Name, Flow: "assign-gideon", Fields: map[string]string{"operation": id}},
				})
			}
			var rostered int64
			if db.Migrator().HasTable("special_role_assignments") {
				db.Table("special_role_assignments").Where("operation_id = ?", op.ID).Distinct("user_id").Count(&rostered)
			}
			if rostered > 0 && db.Migrator().HasTable("attendances") {
				var checked int64
				db.Table("attendances").Where("operation_id = ?", op.ID).Distinct("user_id").Count(&checked)
				if checked < rostered {
					items = append(items, briefingItem{
						fmt.Sprintf("• %s: %d of %d people on the roster have not checked in yet.", op.Name, rostered-checked, rostered),
						&model.Option{Value: "who-" + id, Label: "Who has checked in on " + op.Name, Flow: "who-checked-in", Fields: map[string]string{"operation": id}},
					})
				}
			}
			last := op.EventDate
			if op.EndDate != nil && *op.EndDate != "" {
				last = *op.EndDate
			}
			if op.EndTime != "" && last == today {
				items = append(items, briefingItem{line: fmt.Sprintf("• %s is due to end today at %s.", op.Name, op.EndTime)})
			}
		}
	}

	if checks, err := rcUsecase.List(actor, 0, "", rcModel.StatusIssue); err == nil && len(checks) > 0 {
		items = append(items, briefingItem{
			fmt.Sprintf("• %d routine check issue(s) were reported today.", len(checks)),
			&model.Option{Value: "fix-issues", Label: "Show routine check issues", Flow: "routine-issues"},
		})
	}
	if n := countWhere(db, "incidents", "archived = ? AND LOWER(status) IN ? AND LOWER(severity) IN ?", false, []string{"open", "in progress"}, []string{"high", "critical"}); n > 0 {
		items = append(items, briefingItem{line: fmt.Sprintf("• %d serious incident(s) (high or critical) are still open.", n)})
	}
	if n := countWhere(db, "sec_documents", "status = ?", "awaiting"); n > 0 {
		items = append(items, briefingItem{
			fmt.Sprintf("• %d letter(s) from the Secretary wait for your approval.", n),
			&model.Option{Value: "fix-approve", Label: "Approve the letters", Flow: "sec-approve"},
		})
	}
	if n := countWhere(db, "sec_actions", "status = ? AND due_date <> '' AND due_date < ?", "open", today); n > 0 {
		items = append(items, briefingItem{
			fmt.Sprintf("• %d action(s) given out in meetings are overdue.", n),
			&model.Option{Value: "fix-open-actions", Label: "Show the open actions", Flow: "sec-open-actions"},
		})
	}
	if n := countWhere(db, "guide_questions", "created_at > ?", time.Now().AddDate(0, 0, -7)); n > 0 {
		items = append(items, briefingItem{line: fmt.Sprintf("• Staff asked the KSF Guide %d question(s) it could not answer in the last 7 days.", n)})
	}

	if len(items) > maxBriefingItems {
		items = items[:maxBriefingItems]
	}
	return items
}

func briefingResult(items []briefingItem) result {
	if len(items) == 0 {
		return result{Messages: []string{"Nothing needs your attention right now."}}
	}
	msgs := []string{fmt.Sprintf("%d thing(s) need your attention:", len(items))}
	var fixes []model.Option
	for _, it := range items {
		msgs = append(msgs, it.line)
		if it.fix != nil {
			fixes = append(fixes, *it.fix)
		}
	}
	return result{Messages: msgs, Follow: fixes}
}

func lookupBriefing(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	return briefingResult(buildBriefing(db, actor)), nil
}

func greetingFor(actor userModel.Users) string {
	hour := time.Now().In(timeutil.WAT).Hour()
	part := "Good evening"
	switch {
	case hour < 5:
		part = "Hello"
	case hour < 12:
		part = "Good morning"
	case hour < 17:
		part = "Good afternoon"
	}
	if first := strings.TrimSpace(actor.Firstname); first != "" {
		return part + ", " + first + "."
	}
	return part + "."
}

// opening is what the Admin sees when the Assistant opens: a greeting, what needs attention (with
// buttons to fix it), and the menu of things it can do.
func opening(db *gorm.DB, actor userModel.Users) model.Response {
	return withTutorOffer(db, actor, openingBase(db, actor))
}

func openingBase(db *gorm.DB, actor userModel.Users) model.Response {
	if !isAdmin(actor) {
		return roleOpening(db, actor)
	}
	resp := model.Response{Fields: fields{}, Done: true}
	br := briefingResult(buildBriefing(db, actor))
	resp.Messages = append([]string{greetingFor(actor)}, br.Messages...)
	// One short line from the morning summary (problems open, operations on today), only when there is something to say.
	if line := morningOpeningLine(actor); line != "" {
		resp.Messages = append([]string{resp.Messages[0], line}, resp.Messages[1:]...)
	}
	// An Admin who also holds the Finance role sees the private Finance line; an Admin alone never does.
	if lines, fix := financeOpening(db, actor); len(lines) > 0 {
		resp.Messages = append(resp.Messages, lines...)
		br.Follow = append(br.Follow, fix...)
	}
	resp.Messages = append(resp.Messages, "What would you like me to do?")
	resp.Menu = append(br.Follow, menu(db, actor)...)
	return resp
}
