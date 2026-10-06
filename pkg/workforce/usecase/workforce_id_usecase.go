package usecase

import (
	"errors"
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// RevocationCoolingOffPeriod is the mandatory delay before a revoked ID
// slot can be reassigned. Not configurable at runtime by design — an admin
// cannot skip or shorten it through normal use of the system.
const RevocationCoolingOffPeriod = 72 * time.Hour

// AssignWorkforceID is the single entry point for giving an outside person an ID.
// The person is recorded (name, age, phone) and issued the ID in one step. It
// always prefers reusing the lowest-numbered eligible AVAILABLE slot for
// this exact (organization, location) scope before creating a brand-new
// sequence number — there is no manual counter to reset.
//
// Department no longer exists as something an admin picks or manages (the
// Organization/Location redesign) — every organization quietly gets one
// internal department (see getOrCreateDefaultDepartment) that every new ID
// slot is filed under, purely to satisfy the existing database shape. It
// never appears in the generated label or anywhere in the UI.
func AssignWorkforceID(organizationId uint, locationId uint, person workforceModel.PersonDetails, actor userModel.Users) (workforceModel.Workforce, error) {
	db := database.GetDB()

	person, err := person.Validated()
	if err != nil {
		return workforceModel.Workforce{}, err
	}

	var org workforceModel.Organization
	if err := db.First(&org, organizationId).Error; err != nil {
		return workforceModel.Workforce{}, fmt.Errorf("organization not found")
	}
	var location workforceModel.Location
	if err := db.First(&location, locationId).Error; err != nil {
		return workforceModel.Workforce{}, fmt.Errorf("location not found")
	}
	if location.OrganizationId != organizationId {
		return workforceModel.Workforce{}, fmt.Errorf("this location does not belong to the chosen organization")
	}

	dept, err := getOrCreateDefaultDepartment(db, organizationId, actor.ID)
	if err != nil {
		return workforceModel.Workforce{}, err
	}
	departmentId := dept.ID

	var work workforceModel.Workforce
	err = db.Transaction(func(tx *gorm.DB) error {
		// Locking the department row serializes every concurrent assignment
		// attempt for this organization (across all its locations) so the
		// "find lowest available slot / else next sequence" read below can
		// never race with another assignment for the same scope.
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&workforceModel.Departments{}, departmentId).Error; err != nil {
			return fmt.Errorf("internal department not found")
		}

		// The same person (same phone number) must not hold two active IDs in
		// one organization. Checked under the department lock so two taps
		// cannot both pass.
		if existing, found := activeHolderByPhone(tx, organizationId, person.PhoneNumber, 0); found {
			return fmt.Errorf("%s (%s) already holds ID %s in this organization.", existing.Name, existing.PhoneNumber, existing.Label)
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
				Label:          fmt.Sprintf("%s/%s/%04d", org.Code, location.Expression, maxSeq+1),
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
			Name:           person.Name,
			Age:            person.Age,
			PhoneNumber:    person.PhoneNumber,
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
			AssignedAt:     now,
			AssignedBy:     actor.ID,
			IsCurrentFlag:  &slot.ID,
		}
		return tx.Create(&assignment).Error
	})
	if err != nil {
		return workforceModel.Workforce{}, err
	}
	// The person is an outsider, not an app user: the entry names them, and (as
	// everywhere in the audit log) leaves the phone number out.
	auditWorkforce(actor, 0, "id_assign",
		fmt.Sprintf("%s gave ID %s to %s", actor.AuditName(), work.Label, work.Name))
	// The answer names the new member only: do not send the Admin's own account
	// details (roles, location, ...) back with it.
	work.Creator = nil
	return work, nil
}

// activeHolderByPhone finds another ACTIVE workforce person in the organization
// with the same (normalised) phone number. excludeId lets an edit ignore the
// person being edited.
func activeHolderByPhone(tx *gorm.DB, organizationId uint, phone string, excludeId uint) (workforceModel.Workforce, bool) {
	var existing workforceModel.Workforce
	q := tx.Where("organization_id = ? AND RIGHT(phone_number, 9) = ? AND is_active = ?", organizationId, workforceModel.PhoneKey(phone), true)
	if excludeId != 0 {
		q = q.Where("id <> ?", excludeId)
	}
	if err := q.First(&existing).Error; err != nil {
		return workforceModel.Workforce{}, false
	}
	return existing, true
}

// getOrCreateDefaultDepartment returns the one internal department used to
// satisfy Workforce/WorkforceIDSlot's existing DepartmentId column now that
// Department is no longer a concept an admin picks or manages (see the
// Organization/Location redesign). Created lazily the first time an
// organization needs it; any real departments an organization already has
// are left completely untouched — this never reuses or renames them.
func getOrCreateDefaultDepartment(db *gorm.DB, organizationId uint, creatorId uint) (workforceModel.Departments, error) {
	const internalExpression = "GENERAL"
	var dept workforceModel.Departments
	err := db.Where("organization_id = ? AND expression = ?", organizationId, internalExpression).First(&dept).Error
	if err == nil {
		return dept, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return workforceModel.Departments{}, err
	}
	dept = workforceModel.Departments{
		Name:           "General",
		Expression:     internalExpression,
		OrganizationId: organizationId,
		CreatorId:      creatorId,
	}
	if err := db.Create(&dept).Error; err != nil {
		// Lost a create race with another first-ever assignment for this
		// organization - the row now exists, so just read it back.
		if err2 := db.Where("organization_id = ? AND expression = ?", organizationId, internalExpression).First(&dept).Error; err2 == nil {
			return dept, nil
		}
		return workforceModel.Departments{}, exception.HandleDBError(err)
	}
	return dept, nil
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
	auditWorkforce(actor, 0, "id_revoke",
		fmt.Sprintf("%s revoked ID %s held by %s. Reason: %s", actor.AuditName(), work.Label, holderLabel(work), reason))
	return &work, nil
}

// holderLabel names the person who holds a workforce record: their own name, or,
// for an older record that has none, the app user it was linked to.
func holderLabel(w workforceModel.Workforce) string {
	if w.Name != "" {
		return w.Name
	}
	if w.UserId != nil {
		var u userModel.Users
		if database.GetDB().First(&u, *w.UserId).Error == nil {
			return u.AuditName()
		}
	}
	return "unnamed person"
}

// GetSlotHistory returns every assignment a slot has ever had, oldest first.
func GetSlotHistory(slotId uint) ([]workforceModel.WorkforceIDAssignment, error) {
	var history []workforceModel.WorkforceIDAssignment
	result := database.GetDB().Where("slot_id = ?", slotId).Order("assigned_at ASC").Find(&history)
	if result.Error != nil {
		return history, result.Error
	}
	// Show WHO held the ID, not a bare number.
	ids := make([]uint, 0, len(history))
	for _, h := range history {
		ids = append(ids, h.WorkforceId)
	}
	names := workforceNames(ids)
	for i := range history {
		history[i].PersonName = names[history[i].WorkforceId]
	}
	return history, nil
}

// workforceNames maps workforce record ids to the holder's name in one query.
func workforceNames(ids []uint) map[uint]string {
	out := map[uint]string{}
	if len(ids) == 0 {
		return out
	}
	var rows []workforceModel.Workforce
	if err := database.GetDB().Where("id IN ?", ids).Find(&rows).Error; err != nil {
		return out
	}
	for _, w := range rows {
		out[w.ID] = holderLabel(w)
	}
	return out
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
	if result.Error != nil {
		return slots, result.Error
	}
	// Name the person holding each active ID.
	holders := make([]uint, 0)
	for _, s := range slots {
		if s.CurrentHolderId != nil {
			holders = append(holders, *s.CurrentHolderId)
		}
	}
	names := workforceNames(holders)
	for i := range slots {
		if slots[i].CurrentHolderId != nil {
			slots[i].HolderName = names[*slots[i].CurrentHolderId]
		}
	}
	return slots, nil
}

func GetSlotById(id uint) (*workforceModel.WorkforceIDSlot, error) {
	var slot workforceModel.WorkforceIDSlot
	result := database.GetDB().First(&slot, id)
	return &slot, result.Error
}
