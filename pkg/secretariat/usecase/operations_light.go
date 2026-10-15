package usecase

// The light operations list for the Secretary's pickers (the "which operation?" choosers). The full list,
// AllOperationsAttendance, counts the roster and the check-ins of every operation one by one, which is far too much
// work for a picker that only shows a name, the dates and the status.

import (
	userModel "github.com/ksf-service/pkg/users/model"
)

// OperationChoice is one operation in a picker.
type OperationChoice struct {
	ID     uint   `json:"id"`
	Name   string `json:"name"`
	Status string `json:"status"`
	Dates  string `json:"dates"` // "2026-10-20" or "2026-10-20 to 2026-10-22"
}

// OperationChoices lists the operations for a picker with one query. scope "running" (default: running and coming-up)
// or "all" (every operation that is not archived, newest first, at most 100).
func OperationChoices(actor userModel.Users, scope string) ([]OperationChoice, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	q := `SELECT id, name, status, event_date, end_date FROM operations WHERE status IN ('active','scheduled') ORDER BY event_date DESC, id DESC`
	if scope == "all" {
		q = `SELECT id, name, status, event_date, end_date FROM operations WHERE status <> 'archived' ORDER BY event_date DESC, id DESC LIMIT 100`
	}
	var rows []struct {
		ID        uint
		Name      string
		Status    string
		EventDate string
		EndDate   *string
	}
	if err := dbh().Raw(q).Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]OperationChoice, 0, len(rows))
	for _, r := range rows {
		dates := r.EventDate
		if r.EndDate != nil && *r.EndDate != "" && *r.EndDate != r.EventDate {
			dates += " to " + *r.EndDate
		}
		out = append(out, OperationChoice{ID: r.ID, Name: r.Name, Status: r.Status, Dates: dates})
	}
	return out, nil
}
