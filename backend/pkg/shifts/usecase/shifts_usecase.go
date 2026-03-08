package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/shifts/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// CreateShift creates a new shift
func CreateShift(shift model.Shift) (model.Shift, error) {
	// validate core fields and time range
	if err := shift.ValidateCreate(); err != nil {
		return model.Shift{}, err
	}

	// If an assignee is provided, ensure the user exists
	if shift.AssignedPersonnelId != nil && *shift.AssignedPersonnelId != 0 {
		us, err := userrepo.GetUserById(*shift.AssignedPersonnelId)
		if err != nil {
			return model.Shift{}, err
		}
		shift.AssignedPersonnel = &us
	}

	db := database.GetDB()
	if err := db.Save(&shift).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	if shift.Creator != nil {
		userrepo.UpdateAuditLog(*shift.Creator, "shift", fmt.Sprintf("admin created a new shift: %s to %s", shift.StartTime.Format(time.RFC3339), shift.EndTime.Format(time.RFC3339)))
	}
	return shift, nil
}

// ModifyShiftTime updates the start and end time of a shift
func ModifyShiftTime(shiftId uint, start time.Time, end time.Time) (model.Shift, error) {
	if !end.After(start) {
		return model.Shift{}, fmt.Errorf("end_time must be after start_time")
	}
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	shift.StartTime = start
	shift.EndTime = end
	if err := db.Save(&shift).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	if shift.Creator != nil {
		userrepo.UpdateAuditLog(*shift.Creator, "shift", fmt.Sprintf("admin modified shift time to: %s - %s", start.Format(time.RFC3339), end.Format(time.RFC3339)))
	}
	return shift, nil
}

// AssignShiftToPersonnel assigns a shift to a personnel by user ID
func AssignShiftToPersonnel(shiftId uint, userId uint) (model.Shift, error) {
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}

	us, err := userrepo.GetUserById(userId)
	if err != nil {
		return model.Shift{}, err
	}
	// Attach assigned personnel
	shift.AssignedPersonnelId = &us.ID
	shift.AssignedPersonnel = &us
	if err := db.Save(&shift).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	if shift.Creator != nil {
		userrepo.UpdateAuditLog(*shift.Creator, "shift", fmt.Sprintf("admin assigned shift to personnel: %s %s", us.Firstname, us.Lastname))
	}
	return shift, nil
}

// AddSpecialDutyTag adds or updates the special duty tag for a shift
func AddSpecialDutyTag(shiftId uint, tag string) (model.Shift, error) {
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	shift.SpecialDutyTag = tag
	if err := db.Save(&shift).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	if shift.Creator != nil {
		userrepo.UpdateAuditLog(*shift.Creator, "shift", fmt.Sprintf("admin updated special duty tag to: %s", tag))
	}
	return shift, nil
}

// Helper to optionally validate time ranges with external consumers
func ValidateTimeRange(start, end time.Time) error {
	if start.IsZero() || end.IsZero() {
		return fmt.Errorf("start_time and end_time are required")
	}
	if !end.After(start) {
		return fmt.Errorf("end_time must be after start_time")
	}
	return nil
}

// GetShiftsByUser returns all shifts assigned to a specific user
func GetShiftsByUser(userId uint) ([]model.Shift, error) {
	if userId == 0 {
		return nil, fmt.Errorf("invalid user id")
	}
	// ensure user exists
	if _, err := userrepo.GetUserById(userId); err != nil {
		return nil, err
	}

	db := database.GetDB()
	var shifts []model.Shift
	// filter by AssignedPersonnelId
	err := db.
		Preload(clause.Associations).
		Where("assigned_personnel_id = ?", userId).
		Order("start_time ASC").
		Find(&shifts).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return []model.Shift{}, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return shifts, nil
}

func GetAllShifts() ([]model.Shift, error) {
	db := database.GetDB()
	var shifts []model.Shift
	err := db.
		Preload(clause.Associations).
		Order("start_time ASC").
		Find(&shifts).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return []model.Shift{}, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return shifts, nil
}
