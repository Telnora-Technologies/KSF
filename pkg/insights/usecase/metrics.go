package usecase

// The catalogue of things that can be charted, and where each number comes from. Every metric reads real tables
// with a plain query; nothing is estimated except the forecast, which is labelled as one. A table that does not exist
// yet (a module not in use) simply gives no data.

import (
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
)

type rec struct {
	T time.Time
	K string
	V float64
}

type metricDef struct {
	ID, Title, Desc, Unit string
	DefaultType           string
	DefaultGroup          string
	Groups                []string
	Agg                   string // count, sum, avg
	Polarity              int    // +1 good when it goes up, -1 bad when it goes up, 0 neutral
	Forecast              bool
	Special               string // attendance_rate, overdue_actions
	Load                  func(db *gorm.DB, opID uint, group string, from, to time.Time) []rec
}

func has(db *gorm.DB, table string) bool { return db.Migrator().HasTable(table) }

type row struct {
	T time.Time
	K string
	V float64
}

func scan(db *gorm.DB, sql string, args ...interface{}) []rec {
	var rows []row
	if err := db.Raw(sql, args...).Scan(&rows).Error; err != nil {
		return nil
	}
	out := make([]rec, 0, len(rows))
	for _, r := range rows {
		out = append(out, rec{T: r.T, K: strings.TrimSpace(r.K), V: r.V})
	}
	return out
}

func opFilter(col string, opID uint) (string, []interface{}) {
	if opID == 0 {
		return "", nil
	}
	return " AND " + col + " = ?", []interface{}{opID}
}

var catalog = []metricDef{
	{
		ID: "checkins", Title: "Check-ins", Desc: "How many people checked in, from the phones' own records.", Unit: "check-ins",
		DefaultType: "line", DefaultGroup: "operation", Groups: []string{"operation", "team"}, Agg: "count", Polarity: 1, Forecast: true,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "attendances") {
				return nil
			}
			f, fa := opFilter("a.operation_id", op)
			key := "'all'"
			join := "LEFT JOIN operations o ON o.id = a.operation_id"
			switch g {
			case "operation":
				key = "COALESCE(o.name,'No operation')"
			case "team":
				key = "COALESCE(s.role,'no team')"
				join += " LEFT JOIN special_role_assignments s ON s.user_id = a.user_id AND s.operation_id = a.operation_id"
			}
			return scan(db, "SELECT a.checked_in_at AS t, "+key+" AS k, 1 AS v FROM attendances a "+join+" WHERE a.checked_in_at >= ? AND a.checked_in_at < ?"+f, append([]interface{}{from, to}, fa...)...)
		},
	},
	{
		ID: "hours", Title: "Hours worked", Desc: "Hours recorded when people check out.", Unit: "hours",
		DefaultType: "bar", DefaultGroup: "operation", Groups: []string{"operation"}, Agg: "sum", Polarity: 0, Forecast: true,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "attendances") {
				return nil
			}
			f, fa := opFilter("a.operation_id", op)
			key := "'all'"
			if g == "operation" {
				key = "COALESCE(o.name,'No operation')"
			}
			return scan(db, "SELECT a.checked_in_at AS t, "+key+" AS k, a.hours_worked AS v FROM attendances a LEFT JOIN operations o ON o.id = a.operation_id WHERE a.checked_in_at >= ? AND a.checked_in_at < ?"+f, append([]interface{}{from, to}, fa...)...)
		},
	},
	{
		ID: "attendance_rate", Title: "Attendance rate by operation", Desc: "Of the people on each operation's roster, how many checked in.", Unit: "%",
		DefaultType: "hbar", Groups: []string{}, Special: "attendance_rate", Polarity: 1,
	},
	{
		ID: "incidents", Title: "Incidents", Desc: "Incident reports filed.", Unit: "incidents",
		DefaultType: "line", DefaultGroup: "severity", Groups: []string{"severity", "status", "type", "operation"}, Agg: "count", Polarity: -1, Forecast: true,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "incidents") {
				return nil
			}
			f, fa := opFilter("i.operation_id", op)
			key := "'all'"
			switch g {
			case "severity":
				key = "LOWER(COALESCE(NULLIF(i.severity,''),'unknown'))"
			case "status":
				key = "LOWER(COALESCE(NULLIF(i.status,''),'unknown'))"
			case "type":
				key = "COALESCE(NULLIF(i.type,''),'unknown')"
			case "operation":
				key = "COALESCE(o.name,'No operation')"
			}
			return scan(db, "SELECT i.created_at AS t, "+key+" AS k, 1 AS v FROM incidents i LEFT JOIN operations o ON o.id = i.operation_id WHERE i.created_at >= ? AND i.created_at < ?"+f, append([]interface{}{from, to}, fa...)...)
		},
	},
	{
		ID: "response_time", Title: "Incident response time", Desc: "Average minutes from an incident being filed to someone accepting it.", Unit: "minutes",
		DefaultType: "line", Groups: []string{}, Agg: "avg", Polarity: -1, Forecast: true,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "incidents") {
				return nil
			}
			f, fa := opFilter("i.operation_id", op)
			type r2 struct {
				C time.Time
				A *time.Time
			}
			var rows []r2
			db.Raw("SELECT i.created_at AS c, i.time_accepted AS a FROM incidents i WHERE i.created_at >= ? AND i.created_at < ? AND i.time_accepted IS NOT NULL"+f,
				append([]interface{}{from, to}, fa...)...).Scan(&rows)
			var out []rec
			for _, r := range rows {
				if r.A != nil && r.A.After(r.C) {
					out = append(out, rec{T: r.C, K: "all", V: r.A.Sub(r.C).Minutes()})
				}
			}
			return out
		},
	},
	{
		ID: "routine_checks", Title: "Routine checks", Desc: "Routine checks sent, split into all-OK and issue.", Unit: "checks",
		DefaultType: "bar", DefaultGroup: "status", Groups: []string{"status", "operation"}, Agg: "count", Polarity: 0, Forecast: true,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "routine_checks") {
				return nil
			}
			f, fa := opFilter("c.operation_id", op)
			key := "'all'"
			switch g {
			case "status":
				key = "LOWER(c.status)"
			case "operation":
				key = "COALESCE(o.name,'No operation')"
			}
			return scan(db, "SELECT c.created_at AS t, "+key+" AS k, 1 AS v FROM routine_checks c LEFT JOIN operations o ON o.id = c.operation_id WHERE c.created_at >= ? AND c.created_at < ?"+f, append([]interface{}{from, to}, fa...)...)
		},
	},
	{
		ID: "refused_checkins", Title: "Check-ins turned away", Desc: "Check-in or check-out attempts the server refused, and why.", Unit: "attempts",
		DefaultType: "line", DefaultGroup: "reason", Groups: []string{"reason", "kind", "operation"}, Agg: "count", Polarity: -1, Forecast: true,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "check_attempts") {
				return nil
			}
			f, fa := opFilter("c.operation_id", op)
			key := "'all'"
			switch g {
			case "reason":
				key = "COALESCE(NULLIF(c.reason,''),'other')"
			case "kind":
				key = "c.kind"
			case "operation":
				key = "COALESCE(o.name,'No operation')"
			}
			return scan(db, "SELECT c.created_at AS t, "+key+" AS k, 1 AS v FROM check_attempts c LEFT JOIN operations o ON o.id = c.operation_id WHERE c.created_at >= ? AND c.created_at < ?"+f, append([]interface{}{from, to}, fa...)...)
		},
	},
	{
		ID: "operations", Title: "Operations created", Desc: "New operations by when they were created.", Unit: "operations",
		DefaultType: "bar", DefaultGroup: "status", Groups: []string{"status"}, Agg: "count", Polarity: 0,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			key := "'all'"
			if g == "status" {
				key = "o.status"
			}
			return scan(db, "SELECT o.created_at AS t, "+key+" AS k, 1 AS v FROM operations o WHERE o.created_at >= ? AND o.created_at < ?", from, to)
		},
	},
	{
		ID: "users", Title: "New users", Desc: "Accounts added.", Unit: "users",
		DefaultType: "bar", DefaultGroup: "status", Groups: []string{"status"}, Agg: "count", Polarity: 0,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			key := "'all'"
			if g == "status" {
				key = "u.status"
			}
			return scan(db, "SELECT u.created_at AS t, "+key+" AS k, 1 AS v FROM users u WHERE u.deleted_at IS NULL AND u.created_at >= ? AND u.created_at < ?", from, to)
		},
	},
	{
		ID: "broadcasts", Title: "Broadcasts sent", Desc: "Broadcast messages sent to the force.", Unit: "broadcasts",
		DefaultType: "bar", DefaultGroup: "type", Groups: []string{"type"}, Agg: "count", Polarity: 0,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "broadcasts") {
				return nil
			}
			key := "'all'"
			if g == "type" {
				key = "b.type"
			}
			return scan(db, "SELECT b.created_at AS t, "+key+" AS k, 1 AS v FROM broadcasts b WHERE b.created_at >= ? AND b.created_at < ?", from, to)
		},
	},
	{
		ID: "equipment", Title: "Equipment movements", Desc: "Issues, returns, write-offs and other stock movements.", Unit: "movements",
		DefaultType: "bar", DefaultGroup: "kind", Groups: []string{"kind", "operation"}, Agg: "count", Polarity: 0, Forecast: true,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "inventory_moves") {
				return nil
			}
			f, fa := opFilter("m.operation_id", op)
			key := "'all'"
			switch g {
			case "kind":
				key = "m.kind"
			case "operation":
				key = "COALESCE(o.name,'No operation')"
			}
			return scan(db, "SELECT m.created_at AS t, "+key+" AS k, 1 AS v FROM inventory_moves m LEFT JOIN operations o ON o.id = m.operation_id WHERE m.undo_of IS NULL AND m.created_at >= ? AND m.created_at < ?"+f, append([]interface{}{from, to}, fa...)...)
		},
	},
	{
		ID: "actions", Title: "Secretariat actions created", Desc: "Actions given out in meetings and by the Secretary.", Unit: "actions",
		DefaultType: "bar", DefaultGroup: "status", Groups: []string{"status"}, Agg: "count", Polarity: 0,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "sec_actions") {
				return nil
			}
			key := "'all'"
			if g == "status" {
				key = "a.status"
			}
			return scan(db, "SELECT a.created_at AS t, "+key+" AS k, 1 AS v FROM sec_actions a WHERE a.created_at >= ? AND a.created_at < ?", from, to)
		},
	},
	{
		ID: "overdue_actions", Title: "Overdue actions by owner", Desc: "Open actions past their date, by who holds them.", Unit: "actions",
		DefaultType: "hbar", Special: "overdue_actions", Polarity: -1, Groups: []string{},
	},
	{
		ID: "letters", Title: "Letters sealed", Desc: "Letters, memos and circulars approved and numbered.", Unit: "documents",
		DefaultType: "bar", DefaultGroup: "kind", Groups: []string{"kind"}, Agg: "count", Polarity: 0,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "sec_documents") {
				return nil
			}
			key := "'all'"
			if g == "kind" {
				key = "d.kind"
			}
			return scan(db, "SELECT d.sealed_at AS t, "+key+" AS k, 1 AS v FROM sec_documents d WHERE d.status = 'sealed' AND d.sealed_at >= ? AND d.sealed_at < ?", from, to)
		},
	},
	{
		ID: "rollcalls", Title: "Roll-call attendance", Desc: "Who was present, late, absent or excused at roll calls (meetings and gatherings).", Unit: "people",
		DefaultType: "bar", DefaultGroup: "status", Groups: []string{"status", "kind"}, Agg: "count", Polarity: 0,
		Load: func(db *gorm.DB, op uint, g string, from, to time.Time) []rec {
			if !has(db, "sec_roll_calls") {
				return nil
			}
			key := "'all'"
			switch g {
			case "status":
				key = "e.status"
			case "kind":
				key = "c.kind"
			}
			return scan(db, "SELECT c.created_at AS t, "+key+" AS k, 1 AS v FROM sec_roll_call_entries e JOIN sec_roll_calls c ON c.id = e.roll_call_id WHERE e.removed_at IS NULL AND c.status = 'closed' AND c.created_at >= ? AND c.created_at < ?", from, to)
		},
	},
}

func metricByID(id string) *metricDef {
	for i := range catalog {
		if catalog[i].ID == id {
			return &catalog[i]
		}
	}
	return nil
}

func hasGroup(m *metricDef, g string) bool {
	for _, x := range m.Groups {
		if x == g {
			return true
		}
	}
	return false
}

func prettyKey(k string) string {
	k = strings.ReplaceAll(strings.TrimSpace(k), "_", " ")
	if k == "" {
		return "Other"
	}
	return strings.ToUpper(k[:1]) + k[1:]
}

func unitWord(u string, n float64) string {
	if u == "%" {
		return "%"
	}
	return fmt.Sprintf(" %s", u)
}
