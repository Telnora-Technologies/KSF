package usecase

// Permanent delete of an operation together with everything recorded under it.
//
// This is the only place that removes incidents, check-ins and the rest of an operation's
// records. It is Admin-only (the route sits behind AuthMiddlewareAdmin), shows exact counts
// first (PurgePreview), needs the operation's name typed back as confirmation, runs in ONE
// database transaction (all or nothing), and leaves an audit line. Raw table names are used
// on purpose: the owning packages import this one, so importing their models would be a cycle.

import (
	"errors"
	"fmt"
	"strings"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

// PurgeCount is one line of the "this is what will be deleted" list.
type PurgeCount struct {
	Label string `json:"label"`
	Count int64  `json:"count"`
}

// PurgeSummary is what the preview shows and what the delete reports it removed.
type PurgeSummary struct {
	OperationID   uint         `json:"operation_id"`
	OperationName string       `json:"operation_name"`
	Status        string       `json:"status"`
	Counts        []PurgeCount `json:"counts"`
	Total         int64        `json:"total"`
	// Detached counts transport programs that were only linked to this operation: they are
	// kept (transport has its own programs) and simply stop pointing at it.
	Detached int64 `json:"detached_transport_programs"`
}

// purgeStep removes one kind of record. Where is the filter ("operation_id = ?" style,
// always given the operation id as its one argument).
type purgeStep struct {
	label string
	table string
	where string
}

// purgeSteps is in a safe order: children before the rows they point at. Steps whose label is
// empty are removed with their parent and not listed on their own.
var purgeSteps = []purgeStep{
	{"Incident reports", "incidents", "operation_id = ?"},
	{"Check-ins and check-outs", "attendances", "operation_id = ?"},
	{"", "routine_check_request_targets", "request_id IN (SELECT id FROM routine_check_requests WHERE operation_id = ?)"},
	{"Routine check requests", "routine_check_requests", "operation_id = ?"},
	{"Routine checks", "routine_checks", "operation_id = ?"},
	{"Broadcast targets", "broadcast_targets", "operation_id = ?"},
	{"", "chat_messages", "conversation_id IN (SELECT id FROM chat_conversations WHERE operation_id = ?)"},
	{"", "chat_conversation_members", "conversation_id IN (SELECT id FROM chat_conversations WHERE operation_id = ?)"},
	{"Chats", "chat_conversations", "operation_id = ?"},
	{"Shifts", "shifts", "operation_id = ?"},
	{"Roster (people and team leads)", "special_role_assignments", "operation_id = ?"},
}

func tableHas(tx *gorm.DB, table string) bool { return tx.Migrator().HasTable(table) }

func countStep(tx *gorm.DB, s purgeStep, opID uint) (int64, error) {
	if !tableHas(tx, s.table) {
		return 0, nil
	}
	var n int64
	if err := tx.Table(s.table).Where(s.where, opID).Count(&n).Error; err != nil {
		return 0, exception.HandleDBError(err)
	}
	return n, nil
}

func loadOperationForPurge(tx *gorm.DB, id uint) (model.Operations, error) {
	var op model.Operations
	if err := tx.First(&op, id).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	return op, nil
}

func detachableTransportPrograms(tx *gorm.DB, opID uint) int64 {
	if !tableHas(tx, "transport_programs") {
		return 0
	}
	var n int64
	tx.Table("transport_programs").Where("operation_id = ?", opID).Count(&n)
	return n
}

// PurgePreview counts everything that deleting the operation would remove. It changes nothing.
func PurgePreview(operationID uint, actor userModel.Users) (PurgeSummary, error) {
	db := database.GetDB()
	op, err := loadOperationForPurge(db, operationID)
	if err != nil {
		return PurgeSummary{}, err
	}
	sum := PurgeSummary{OperationID: op.ID, OperationName: op.Name, Status: op.Status, Counts: []PurgeCount{}}
	for _, s := range purgeSteps {
		if s.label == "" {
			continue
		}
		n, err := countStep(db, s, op.ID)
		if err != nil {
			return PurgeSummary{}, err
		}
		sum.Counts = append(sum.Counts, PurgeCount{Label: s.label, Count: n})
		sum.Total += n
	}
	sum.Detached = detachableTransportPrograms(db, op.ID)
	return sum, nil
}

// PurgeOperation permanently deletes the operation and all its records. confirmName must be
// the operation's exact name (typed by the Admin). All or nothing.
func PurgeOperation(operationID uint, confirmName string, actor userModel.Users) (PurgeSummary, error) {
	db := database.GetDB()
	op, err := loadOperationForPurge(db, operationID)
	if err != nil {
		return PurgeSummary{}, err
	}
	if strings.TrimSpace(confirmName) != op.Name {
		return PurgeSummary{}, errors.New("the name you typed does not match the operation's name, so nothing was deleted")
	}

	sum := PurgeSummary{OperationID: op.ID, OperationName: op.Name, Status: op.Status, Counts: []PurgeCount{}}
	err = db.Transaction(func(tx *gorm.DB) error {
		// An incident's location is its own row: collect them before the incidents go.
		var locationIDs []uint
		if tableHas(tx, "incidents") {
			if err := tx.Table("incidents").Where("operation_id = ? AND incident_location_id IS NOT NULL", op.ID).
				Pluck("incident_location_id", &locationIDs).Error; err != nil {
				return exception.HandleDBError(err)
			}
		}
		for _, s := range purgeSteps {
			if !tableHas(tx, s.table) {
				continue
			}
			res := tx.Exec("DELETE FROM "+s.table+" WHERE "+s.where, op.ID)
			if res.Error != nil {
				return fmt.Errorf("could not delete %s: %w", s.table, exception.HandleDBError(res.Error))
			}
			if s.label != "" {
				sum.Counts = append(sum.Counts, PurgeCount{Label: s.label, Count: res.RowsAffected})
				sum.Total += res.RowsAffected
			}
		}
		if len(locationIDs) > 0 && tableHas(tx, "incident_locations") {
			if err := tx.Exec("DELETE FROM incident_locations WHERE id IN ?", locationIDs).Error; err != nil {
				return exception.HandleDBError(err)
			}
		}
		// Transport programs belong to transport: keep them, just cut the link.
		if tableHas(tx, "transport_programs") {
			res := tx.Exec("UPDATE transport_programs SET operation_id = NULL WHERE operation_id = ?", op.ID)
			if res.Error != nil {
				return exception.HandleDBError(res.Error)
			}
			sum.Detached = res.RowsAffected
		}
		// The operation itself (the table has no soft-delete column, so this is final).
		if err := tx.Delete(&model.Operations{}, op.ID).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	})
	if err != nil {
		return PurgeSummary{}, err
	}

	userrepo.UpdateAuditLog(actor, "operation", fmt.Sprintf("admin permanently deleted operation \"%s\" with %d records", op.Name, sum.Total))
	if op.GideonId != 0 {
		syncGideonRoleRevoke(op.GideonId)
	}
	return sum, nil
}
