package usecase

import (
	"errors"
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// RevocationCoolingOffPeriod is the mandatory delay before a revoked ID
// slot can be reassigned. Not configurable at runtime by design — an admin
// cannot skip or shorten it through normal use of the system.
const RevocationCoolingOffPeriod = 72 * time.Hour

// AssignWorkforceID is the single entry point for handing someone an ID.
// It always prefers reusing the lowest-numbered eligible AVAILABLE slot for
// this exact (organization, department, location) scope before creating a
// brand-new sequence number — there is no manual counter to reset.
func AssignWorkforceID(departmentId uint, locationId uint, userId uint, actor userModel.Users) (workforceModel.Workforce, error) {
	db := database.GetDB()

	var dept workforceModel.Departments
	if err := db.Preload("Organization").First(&dept, departmentId).Error; err != nil {
		return workforceModel.Workforce{}, fmt.Errorf("department not found")
	}
	var location workforceModel.Location
	if err := db.First(&location, locationId).Error; err != nil {
		return workforceModel.Workforce{}, fmt.Errorf("location not found")
	}
	var user userModel.Users
	if err := db.First(&user, userId).Error; err != nil {
		return workforceModel.Workforce{}, fmt.Errorf("user not found")
	}
	organizationId := dept.OrganizationId

	var work workforceModel.Workforce
	err := db.Transaction(func(tx *gorm.DB) error {
		// Locking the department row serializes every concurrent assignment
		// attempt for this department (across all its locations) so the
		// "find lowest available slot / else next sequence" read below can
		// never race with another assignment for the same scope.
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&workforceModel.Departments{}, departmentId).Error; err != nil {
			return fmt.Errorf("department not found")
		}

		now := time.Now()
		// A REVOKED slot doesn't flip itself to AVAILABLE the instant its
		// cooling-off timer expires — there's no background job driving the
		// lifecycle. So "eligible for reuse" is evaluated directly here
		// (REVOKED past its available_at counts as eligible), and the DB
		// status is promoted to AVAILABLE at the same time so the slot list
		// reflects reality rather than a stale REVOKED label.
		if err := tx.Model(&workforceModel.WorkforceIDSlot{}).
			Where("organization_id = ? AND department_id = ? AND location_id = ? AND status = ? AND available_at <= ?",
				organizationId, departmentId, locationId, "REVOKED", now).
			Updates(map[string]interface{}{"status": "AVAILABLE", "available_at": nil}).Error; err != nil {
			return err
		}

		var slot workforceModel.WorkforceIDSlot
		findErr := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("organization_id = ? AND department_id = ? AND location_id = ? AND status = ?",
				organizationId, departmentId, locationId, "AVAILABLE").
			Order("sequence ASC").
			First(&slot).Error

		if findErr == nil {
			slot.Status = "ACTIVE"
			slot.AvailableAt = nil
			if err := tx.Save(&slot).Error; err != nil {
				return err
			}
		} else if errors.Is(findErr, gorm.ErrRecordNotFound) {
			var maxSeq uint
			tx.Model(&workforceModel.WorkforceIDSlot{}).
				Where("organization_id = ? AND department_id = ? AND location_id = ?", organizationId, departmentId, locationId).
				Select("COALESCE(MAX(sequence), 0)").Scan(&maxSeq)
			slot = workforceModel.WorkforceIDSlot{
				OrganizationId: organizationId,
				DepartmentId:   departmentId,
				LocationId:     locationId,
				Sequence:       maxSeq + 1,
				Label:          fmt.Sprintf("%s/%s/%s/%04d", dept.Organization.Code, dept.Expression, location.Expression, maxSeq+1),
				Status:         "ACTIVE",
			}
			if err := tx.Create(&slot).Error; err != nil {
				return err
			}
		} else {
			return findErr
		}

		work = workforceModel.Workforce{
			Creator:        &actor,
			CreatorId:      actor.ID,
			Label:          slot.Label,
			UserId:         userId,
			DepartmentId:   departmentId,
			LocationId:     locationId,
			OrganizationId: organizationId,
			SlotId:         slot.ID,
			IsActive:       true,
		}
		if err := tx.Create(&work).Error; err != nil {
			return err
		}

		slot.CurrentHolderId = &work.ID
		if err := tx.Save(&slot).Error; err != nil {
			return err
		}

		assignment := workforceModel.WorkforceIDAssignment{
			OrganizationId: organizationId,
			SlotId:         slot.ID,
			WorkforceId:    work.ID,
			UserId:         userId,
			AssignedAt:     now,
			AssignedBy:     actor.ID,
			IsCurrentFlag:  &slot.ID,
		}
		return tx.Create(&assignment).Error
	})
	if err != nil {
		return workforceModel.Workforce{}, err
	}
	return work, nil
}

// RevokeWorkforceID removes a person from their currently held ID. The slot
// is marked REVOKED with a 72-hour cooling-off window rather than freed
// immediately or destroyed, and the closing assignment history row records
// who revoked it and why.
func RevokeWorkforceID(workforceId uint, reason string, actor userModel.Users) (*workforceModel.Workforce, error) {
	db := database.GetDB()
	var work workforceModel.Workforce
	if err := db.First(&work, workforceId).Error; err != nil {
		return nil, fmt.Errorf("workforce record not found")
	}
	if !work.IsActive {
		return nil, fmt.Errorf("this workforce record is already inactive")
	}

	err := db.Transaction(func(tx *gorm.DB) error {
		var slot workforceModel.WorkforceIDSlot
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&slot, work.SlotId).Error; err != nil {
			return fmt.Errorf("id slot not found")
		}
		if slot.Status != "ACTIVE" {
			return fmt.Errorf("id slot is not currently active")
		}

		now := time.Now()
		availableAt := now.Add(RevocationCoolingOffPeriod)
		slot.Status = "REVOKED"
		slot.AvailableAt = &availableAt
		slot.CurrentHolderId = nil
		if err := tx.Save(&slot).Error; err != nil {
			return err
		}

		var assignment workforceModel.WorkforceIDAssignment
		if err := tx.Where("slot_id = ? AND is_current_flag = ?", slot.ID, slot.ID).First(&assignment).Error; err != nil {
			return fmt.Errorf("open assignment not found for this id")
		}
		assignment.RevokedAt = &now
		assignment.RevokedBy = &actor.ID
		assignment.RevocationReason = reason
		assignment.IsCurrentFlag = nil
		if err := tx.Save(&assignment).Error; err != nil {
			return err
		}

		work.IsActive = false
		work.UpdatedAt = now
		return tx.Save(&work).Error
	})
	if err != nil {
		return nil, err
	}
	return &work, nil
}

// GetSlotHistory returns every assignment a slot has ever had, oldest first.
func GetSlotHistory(slotId uint) ([]workforceModel.WorkforceIDAssignment, error) {
	var history []workforceModel.WorkforceIDAssignment
	result := database.GetDB().Where("slot_id = ?", slotId).Order("assigned_at ASC").Find(&history)
	return history, result.Error
}

// ListSlotsByOrganization returns every ID slot belonging to one
// organization, regardless of department/location, for the admin ID
// Management overview screen.
func ListSlotsByOrganization(organizationId uint) ([]workforceModel.WorkforceIDSlot, error) {
	db := database.GetDB()
	// Same lazy REVOKED->AVAILABLE promotion as AssignWorkforceID, so the
	// list reflects a slot's real eligibility even before anyone tries to
	// reassign it.
	db.Model(&workforceModel.WorkforceIDSlot{}).
		Where("organization_id = ? AND status = ? AND available_at <= ?", organizationId, "REVOKED", time.Now()).
		Updates(map[string]interface{}{"status": "AVAILABLE", "available_at": nil})

	var slots []workforceModel.WorkforceIDSlot
	result := db.Where("organization_id = ?", organizationId).Order("department_id, location_id, sequence").Find(&slots)
	return slots, result.Error
}

func GetSlotById(id uint) (*workforceModel.WorkforceIDSlot, error) {
	var slot workforceModel.WorkforceIDSlot
	result := database.GetDB().First(&slot, id)
	return &slot, result.Error
}
