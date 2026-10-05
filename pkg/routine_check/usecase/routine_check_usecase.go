package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/routine_check/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

func viewsQuery(db *gorm.DB) *gorm.DB {
	return db.Table("routine_checks").
		Select("routine_checks.*, users.firstname AS firstname, users.lastname AS lastname, COALESCE(operations.name, '') AS operation_name").
		Joins("JOIN users ON users.id = routine_checks.user_id").
		Joins("LEFT JOIN operations ON operations.id = routine_checks.operation_id")
}

// Create files a routine check. An "issue" also alerts the operation's Gideon
// (their bell and phone/browser push); the answer says whether anyone was told,
// so the sender is never led to believe an alert went out when it did not.
func Create(actor userModel.Users, req model.CreateRequest) (model.View, error) {
	if err := req.Validate(); err != nil {
		return model.View{}, err
	}
	opID, err := attendanceUsecase.PickOperation(actor, req.OperationId)
	if err != nil {
		return model.View{}, err
	}
	db := database.GetDB()
	rec := model.RoutineCheck{
		UserId:      actor.ID,
		OperationId: opID,
		Day:         attendanceModel.DayKey(time.Now()),
		Status:      req.Status,
		Notes:       req.Notes,
	}
	if err := db.Create(&rec).Error; err != nil {
		return model.View{}, exception.HandleDBError(err)
	}

	alerted := false
	if rec.Status == model.StatusIssue {
		alerted = alertGideon(db, actor, rec)
	}

	var view model.View
	if err := viewsQuery(db).Where("routine_checks.id = ?", rec.ID).Scan(&view).Error; err != nil {
		return model.View{}, exception.HandleDBError(err)
	}
	view.Alerted = alerted
	return view, nil
}

// alertGideon tells the Gideon commanding the operation. Nobody is told when
// the operation has no Gideon, or when the sender is that Gideon.
func alertGideon(db *gorm.DB, actor userModel.Users, rec model.RoutineCheck) bool {
	if rec.OperationId == 0 {
		return false
	}
	var gideonID uint
	if err := db.Table("operations").Select("gideon_id").Where("id = ?", rec.OperationId).Scan(&gideonID).Error; err != nil || gideonID == 0 || gideonID == actor.ID {
		return false
	}
	var opName string
	db.Table("operations").Select("name").Where("id = ?", rec.OperationId).Scan(&opName)

	title := "Routine check: issue reported"
	body := fmt.Sprintf("%s %s reported an issue on %s: %s", actor.Firstname, actor.Lastname, opName, rec.Notes)
	refID := rec.ID
	if _, err := notificationsUsecase.CreateNotification(gideonID, notificationsModel.NotifOperationalUpdate, title, body, "routine_check", &refID); err != nil {
		return false
	}
	return true
}

// List returns the routine checks the person may see for one day (same
// visibility as attendance: Admin and M&E everything, Gideon their operations,
// everyone else their own and their team's). operationID 0 = all visible
// operations; day "" = today; status "" = both kinds.
func List(actor userModel.Users, operationID uint, day, status string) ([]model.View, error) {
	if day == "" {
		day = attendanceModel.DayKey(time.Now())
	} else if _, err := time.Parse("2006-01-02", day); err != nil {
		return nil, fmt.Errorf("day must look like 2026-10-05")
	}
	if status != "" && status != model.StatusOK && status != model.StatusIssue {
		return nil, fmt.Errorf("status must be \"ok\" or \"issue\"")
	}
	db := database.GetDB()
	q := viewsQuery(db).Where("routine_checks.day = ?", day)
	if operationID != 0 {
		q = q.Where("routine_checks.operation_id = ?", operationID)
	}
	if status != "" {
		q = q.Where("routine_checks.status = ?", status)
	}
	q, err := attendanceUsecase.VisibleTo(actor, q, "routine_checks.user_id", "routine_checks.operation_id", false)
	if err != nil {
		return nil, err
	}
	var views []model.View
	if err := q.Order("routine_checks.created_at DESC").Scan(&views).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if views == nil {
		views = []model.View{}
	}
	return views, nil
}
