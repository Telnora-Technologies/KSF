package repository

// Every read the Operation Record makes. Nothing here writes, except the one audit line the use case adds itself.
// Queries are batched (IN lists, one query per table): there is no per-row lookup anywhere.

import (
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	bcModel "github.com/ksf-service/pkg/Broadcast/model"
	attModel "github.com/ksf-service/pkg/attendance/model"
	chatModel "github.com/ksf-service/pkg/chat/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	reModel "github.com/ksf-service/pkg/rule_engine/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	shModel "github.com/ksf-service/pkg/shifts/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	trModel "github.com/ksf-service/pkg/transport/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

const idChunk = 800

func db() *gorm.DB { return database.GetDB() }

func chunks(ids []uint) [][]uint {
	var out [][]uint
	for len(ids) > 0 {
		n := idChunk
		if len(ids) < n {
			n = len(ids)
		}
		out = append(out, ids[:n])
		ids = ids[n:]
	}
	return out
}

// GetOperation returns the operation, or gorm.ErrRecordNotFound.
func GetOperation(id uint) (*opModel.Operations, error) {
	var op opModel.Operations
	if err := db().First(&op, id).Error; err != nil {
		return nil, err
	}
	return &op, nil
}

// Incidents: every incident filed against the operation (archived ones included: this is the record).
func Incidents(opID uint) ([]incModel.Incident, error) {
	var rows []incModel.Incident
	err := db().Preload("IncidentLocation").Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func RoutineChecks(opID uint) ([]rcModel.RoutineCheck, error) {
	var rows []rcModel.RoutineCheck
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func RoutineRequests(opID uint) ([]rcModel.Request, error) {
	var rows []rcModel.Request
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func RoutineTargets(requestIDs []uint) ([]rcModel.RequestTarget, error) {
	var out []rcModel.RequestTarget
	for _, c := range chunks(requestIDs) {
		var rows []rcModel.RequestTarget
		if err := db().Where("request_id IN ?", c).Find(&rows).Error; err != nil {
			return nil, err
		}
		out = append(out, rows...)
	}
	return out, nil
}

func Attendance(opID uint) ([]attModel.Attendance, error) {
	var rows []attModel.Attendance
	err := db().Where("operation_id = ?", opID).Order("checked_in_at asc, id asc").Find(&rows).Error
	return rows, err
}

func CheckAttempts(opID uint) ([]attModel.CheckAttempt, error) {
	var rows []attModel.CheckAttempt
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func Roster(opID uint) ([]srModel.SpecialRoleAssignment, error) {
	var rows []srModel.SpecialRoleAssignment
	err := db().Where("operation_id = ?", opID).Find(&rows).Error
	return rows, err
}

// escapeLike makes a piece of text safe inside LIKE (the escape character is "!", which MySQL and SQLite both accept).
func escapeLike(s string) string {
	r := strings.NewReplacer("!", "!!", "%", "!%", "_", "!_")
	return r.Replace(s)
}

// AuditForOperation returns shared-audit-log rows that may be about the operation: lines that contain its name, and
// incident lines (the use case keeps only those whose incident code belongs to the operation). Only lines written on
// or after the operation was created (and, when "until" is given, before it) are looked at.
func AuditForOperation(op *opModel.Operations, until *time.Time) ([]userModel.Audit, error) {
	q := db().Model(&userModel.Audit{}).
		Where("created_at >= ?", op.CreatedAt.UTC().Add(-time.Minute)).
		Where("(details LIKE ? ESCAPE '!' OR action LIKE ?)", "%"+escapeLike(op.Name)+"%", "incident%")
	if until != nil {
		q = q.Where("created_at < ?", until.UTC())
	}
	var rows []userModel.Audit
	err := q.Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func BroadcastsForOperation(opID uint) ([]bcModel.Broadcast, error) {
	var ids []uint
	if err := db().Model(&bcModel.BroadcastTarget{}).Where("operation_id = ?", opID).Distinct().Pluck("broadcast_id", &ids).Error; err != nil {
		return nil, err
	}
	var out []bcModel.Broadcast
	for _, c := range chunks(ids) {
		var rows []bcModel.Broadcast
		if err := db().Where("id IN ?", c).Find(&rows).Error; err != nil {
			return nil, err
		}
		out = append(out, rows...)
	}
	return out, nil
}

func Shifts(opID uint) ([]shModel.Shift, error) {
	var rows []shModel.Shift
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

// RuleLogs: alert-rule firings tied to the operation through one of its incidents, or about one of its people while
// the operation was running.
func RuleLogs(incidentIDs, userIDs []uint, from, to time.Time) ([]reModel.TriggerLog, error) {
	seen := map[uint]bool{}
	var out []reModel.TriggerLog
	add := func(rows []reModel.TriggerLog) {
		for _, r := range rows {
			if !seen[r.ID] {
				seen[r.ID] = true
				out = append(out, r)
			}
		}
	}
	for _, c := range chunks(incidentIDs) {
		var rows []reModel.TriggerLog
		if err := db().Preload("Trigger").Where("related_incident_id IN ?", c).Find(&rows).Error; err != nil {
			return nil, err
		}
		add(rows)
	}
	for _, c := range chunks(userIDs) {
		var rows []reModel.TriggerLog
		if err := db().Preload("Trigger").Where("related_user_id IN ? AND created_at >= ? AND created_at < ?", c, from.UTC(), to.UTC()).Find(&rows).Error; err != nil {
			return nil, err
		}
		add(rows)
	}
	return out, nil
}

func InventoryMoves(opID uint) ([]invModel.Move, error) {
	var rows []invModel.Move
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func InventoryItems(ids []uint) (map[uint]invModel.Item, error) {
	out := map[uint]invModel.Item{}
	for _, c := range chunks(ids) {
		var rows []invModel.Item
		if err := db().Select("id", "name", "code").Where("id IN ?", c).Find(&rows).Error; err != nil {
			return nil, err
		}
		for _, r := range rows {
			out[r.ID] = r
		}
	}
	return out, nil
}

func InventoryRequests(opID uint) ([]invModel.Request, error) {
	var rows []invModel.Request
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func RollCalls(opID uint) ([]secModel.RollCall, error) {
	var rows []secModel.RollCall
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

// RollCallCounts returns, per roll call, how many entries carry each status (withdrawn entries are never counted).
func RollCallCounts(ids []uint) (map[uint]map[string]int, error) {
	out := map[uint]map[string]int{}
	type r struct {
		RollCallID uint
		Status     string
		N          int
	}
	for _, c := range chunks(ids) {
		var rows []r
		err := db().Model(&secModel.RollCallEntry{}).Select("roll_call_id, status, count(*) as n").
			Where("roll_call_id IN ? AND removed_at IS NULL", c).Group("roll_call_id, status").Scan(&rows).Error
		if err != nil {
			return nil, err
		}
		for _, x := range rows {
			if out[x.RollCallID] == nil {
				out[x.RollCallID] = map[string]int{}
			}
			out[x.RollCallID][x.Status] = x.N
		}
	}
	return out, nil
}

func TransportPrograms(opID uint) ([]trModel.TransportProgram, error) {
	var rows []trModel.TransportProgram
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

func GroupChats(opID uint) ([]chatModel.ChatConversation, error) {
	var rows []chatModel.ChatConversation
	err := db().Where("operation_id = ?", opID).Order("created_at asc, id asc").Find(&rows).Error
	return rows, err
}

// UserNames returns the people with the given ids (removed accounts included, so old records still show a name).
func UserNames(ids []uint) (map[uint]userModel.Users, error) {
	out := map[uint]userModel.Users{}
	for _, c := range chunks(ids) {
		var rows []userModel.Users
		if err := db().Unscoped().Select("id", "firstname", "lastname", "user_name").Where("id IN ?", c).Find(&rows).Error; err != nil {
			return nil, err
		}
		for _, r := range rows {
			out[r.ID] = r
		}
	}
	return out, nil
}

// PermanentRoles returns role names per person.
func PermanentRoles(ids []uint) (map[uint][]string, error) {
	out := map[uint][]string{}
	type r struct {
		UserID uint
		Name   string
	}
	for _, c := range chunks(ids) {
		var rows []r
		err := db().Table("user_roles AS ur").Select("ur.user_id AS user_id, ro.name AS name").
			Joins("JOIN roles AS ro ON ro.id = ur.role_id").Where("ur.user_id IN ?", c).Scan(&rows).Error
		if err != nil {
			return nil, err
		}
		for _, x := range rows {
			out[x.UserID] = append(out[x.UserID], x.Name)
		}
	}
	return out, nil
}

// LocationPoints returns remembered positions for the given people between two moments, oldest first.
func LocationPoints(ids []uint, from, to time.Time) ([]userModel.LocationHistory, error) {
	var out []userModel.LocationHistory
	for _, c := range chunks(ids) {
		var rows []userModel.LocationHistory
		err := db().Select("id", "created_at", "user_id", "latitude", "longitude").
			Where("user_id IN ? AND created_at >= ? AND created_at <= ?", c, from.UTC(), to.UTC()).
			Order("created_at asc, id asc").Find(&rows).Error
		if err != nil {
			return nil, err
		}
		out = append(out, rows...)
	}
	return out, nil
}

// AddAudit writes one line to the shared audit log (synchronously, so the caller can rely on it).
func AddAudit(actorID uint, action, details string) error {
	return db().Create(&userModel.Audit{UserId: actorID, Action: action, Details: details}).Error
}
