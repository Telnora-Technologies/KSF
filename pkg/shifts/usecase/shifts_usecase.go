package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/shifts/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// isAdmin reports whether u holds the Admin role. Admin is the only role
// exempt from shift scoping: a Gideon is operation-only and, like anyone else
// without unit/team authority, sees only their own shifts.
func isAdmin(u userModel.Users) bool {
	for _, r := range u.Roles {
		if r.Role != nil && r.Role.Name == userModel.ROLE_ADMIN {
			return true
		}
	}
	return false
}

// validateAssigneeInScope enforces that a Team Lead may only schedule shifts
// for members of an operation+role group they currently lead. Only Admin is
// exempt. Gideon used to be exempt here too (via isAdminOrGideon), letting a
// Gideon create or reassign a shift for any personnel in the system — shifts
// aren't linked to an operation at all (no OperationId field on the model),
// so there's no way to scope a Gideon's shift authority to "their operation"
// the way incidents and broadcasts are scoped; Gideon simply doesn't manage
// shifts for now.
//
// C2c: the permanent Unit Head's equivalent, unit-scoped branch
// (IsUserMemberOfUnitsHeadedBy) was removed here — Team Lead's per-operation
// scoping already covers the same kind of case independently, so removing it
// changes nothing for anyone who only ever had it through Team Lead standing.
func validateAssigneeInScope(creator userModel.Users, assigneeId uint) error {
	if creator.ID == 0 || isAdmin(creator) {
		return nil
	}
	isLead, err := specialRolesUsecase.IsUserMemberOfGroupsLedBy(creator.ID, assigneeId)
	if err != nil {
		return err
	}
	if !isLead {
		return fmt.Errorf("you can only schedule shifts for members of a team you lead")
	}
	return nil
}

// shiftOverlapQuery scopes tx to shifts assigned to personnelId that overlap
// [start, end], optionally excluding one shift's own row (excludeShiftId,
// pass 0 to not exclude any). The six-argument time-range predicate used to
// be hand-duplicated across CheckConflicts, AssignShiftToPersonnel, and
// BatchCreateShifts — kept in one place now so a future fix to the overlap
// rule can't be applied to one copy and missed in the others.
//
// G1: the old predicate used <= / >= at the boundaries, so a shift ending
// exactly when the next one starts (a normal back-to-back handover, not a
// real clash) was wrongly flagged as an overlap. Strict < / > only flags a
// genuine overlap. Also used to check against every shift regardless of
// status, so a Cancelled or already-Completed shift kept "occupying" its old
// time slot forever — excluded here since neither one is actually happening.
// formatShiftTime renders a shift time for a person-facing notification.
// G1: notification/reminder text used to show the raw time.RFC3339 form
// (e.g. "2026-09-24T09:00:00Z"), which reads like debug output, not
// something a person glances at on their phone.
func formatShiftTime(t time.Time) string {
	return t.Format("2006-01-02 15:04")
}

func shiftOverlapQuery(tx *gorm.DB, personnelId uint, start, end time.Time, excludeShiftId uint) *gorm.DB {
	q := tx.Where("assigned_personnel_id = ? AND status NOT IN (?, ?) AND start_time < ? AND end_time > ?",
		personnelId, model.ShiftStatusCancelled, model.ShiftStatusCompleted, end, start)
	if excludeShiftId != 0 {
		q = q.Where("id != ?", excludeShiftId)
	}
	return q
}

// lockPersonnelRow takes a row lock on the personnel's own user record for
// the rest of tx. Locking the conflicting *shift* rows isn't enough to
// prevent double-booking: SELECT ... FOR UPDATE only locks rows that already
// match the query, and during a race between two concurrent assignments,
// neither of the two (different) shift rows yet has assigned_personnel_id
// set to this person — so neither transaction's locking read sees the
// other's in-flight write, and both can commit. Locking the personnel row
// instead gives concurrent assignments to the same person a single shared
// lock to serialize on, however many different shift rows are involved.
func lockPersonnelRow(tx *gorm.DB, personnelId uint) error {
	return tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&userModel.Users{}, personnelId).Error
}

// CreateShift creates a new shift
// NewShiftFromRequest builds a NEW shift from only the fields the caller may
// choose. The request body is decoded straight into the database model, so a
// caller could otherwise send an existing shift's `id` (overwriting it), or a
// status, check-in time or hours already filled in. Those, and the creator,
// belong to the server.
func NewShiftFromRequest(in model.Shift) model.Shift {
	return model.Shift{
		Name:                in.Name,
		Unit:                in.Unit,
		DutyLocation:        in.DutyLocation,
		SupervisorId:        in.SupervisorId,
		StartTime:           in.StartTime,
		EndTime:             in.EndTime,
		AssignedPersonnelId: in.AssignedPersonnelId,
		SpecialDutyTag:      in.SpecialDutyTag,
		OperationId:         in.OperationId,
	}
}

func CreateShift(shift model.Shift) (model.Shift, error) {
	// validate core fields and time range
	if err := shift.ValidateCreate(); err != nil {
		return model.Shift{}, err
	}

	if shift.AssignedPersonnelId != nil && *shift.AssignedPersonnelId != 0 {
		personnelId := *shift.AssignedPersonnelId

		if shift.Creator != nil {
			if err := validateAssigneeInScope(*shift.Creator, personnelId); err != nil {
				return model.Shift{}, err
			}
		}

		us, err := userrepo.GetUserById(personnelId)
		if err != nil {
			return model.Shift{}, err
		}
		if err := userrepo.EnsureAccountActive(us); err != nil {
			return model.Shift{}, err
		}

		// Same check-then-save race AssignShiftToPersonnel/BatchCreateShifts
		// were fixed for — a separate CheckConflicts then db.Save left a
		// window where two concurrent creates for the same personnel could
		// each see zero conflicts and both commit, double-booking them.
		// Locking the personnel row serializes concurrent creates for them.
		creator := shift.Creator
		shift.Creator = nil // avoid cascading the creator's row while the lock below is held
		db := database.GetDB()
		err = db.Transaction(func(tx *gorm.DB) error {
			if err := lockPersonnelRow(tx, personnelId); err != nil {
				return exception.HandleDBError(err)
			}
			var conflicts []model.Shift
			if err := shiftOverlapQuery(tx.Clauses(clause.Locking{Strength: "UPDATE"}), personnelId, shift.StartTime, shift.EndTime, 0).
				Find(&conflicts).Error; err != nil {
				return exception.HandleDBError(err)
			}
			if len(conflicts) > 0 {
				return fmt.Errorf("personnel already has overlapping shifts")
			}
			if err := tx.Save(&shift).Error; err != nil {
				return exception.HandleDBError(err)
			}
			return nil
		})
		shift.Creator = creator
		if err != nil {
			return model.Shift{}, err
		}
		shift.AssignedPersonnel = &us

		// G1: creating a shift with someone already assigned used to be the
		// one way a person's very first shift could land on them completely
		// silently — AssignShiftToPersonnel (assigning to an EXISTING shift)
		// already notified, this path just never did.
		shiftId64 := shift.ID
		notificationsUsecase.CreateNotification(us.ID, notificationsModel.NotifNewAssignment,
			"New shift assignment", fmt.Sprintf("You have been assigned a shift from %s to %s", formatShiftTime(shift.StartTime), formatShiftTime(shift.EndTime)),
			"shift", &shiftId64)
	} else {
		db := database.GetDB()
		if err := db.Save(&shift).Error; err != nil {
			return model.Shift{}, exception.HandleDBError(err)
		}
	}

	if shift.Creator != nil {
		userrepo.UpdateAuditLog(*shift.Creator, "shift", fmt.Sprintf("admin created a new shift: %s to %s", formatShiftTime(shift.StartTime), formatShiftTime(shift.EndTime)))
	}
	return shift, nil
}

// ModifyShiftTime updates the start and end time of a shift
func ModifyShiftTime(shiftId uint, start time.Time, end time.Time, actor userModel.Users) (model.Shift, error) {
	if !end.After(start) {
		return model.Shift{}, fmt.Errorf("end_time must be after start_time")
	}
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	// Same missing scoping gap AddSpecialDutyTag/CompleteShift were fixed
	// for (round-11) — this endpoint shares their AuthMiddlewareAdminOrGideonOrUnitHead
	// role gate but never got the follow-up fix, so a Unit Head could retime
	// any shift in the system, not just their own unit's.
	scopeTarget := shift.CreatorId
	if shift.AssignedPersonnelId != nil {
		scopeTarget = *shift.AssignedPersonnelId
	}
	if err := validateAssigneeInScope(actor, scopeTarget); err != nil {
		return model.Shift{}, err
	}

	if shift.AssignedPersonnelId != nil {
		personnelId := *shift.AssignedPersonnelId
		// Moving an assigned shift's time can create the same double-booking
		// AssignShiftToPersonnel guards against — this had no conflict check
		// at all, so locking the personnel row and re-checking overlaps here
		// closes that gap the same way.
		err := db.Transaction(func(tx *gorm.DB) error {
			if err := lockPersonnelRow(tx, personnelId); err != nil {
				return exception.HandleDBError(err)
			}
			var conflicts []model.Shift
			if err := shiftOverlapQuery(tx.Clauses(clause.Locking{Strength: "UPDATE"}), personnelId, start, end, shift.ID).
				Find(&conflicts).Error; err != nil {
				return exception.HandleDBError(err)
			}
			if len(conflicts) > 0 {
				return fmt.Errorf("personnel already has an overlapping shift")
			}
			if err := tx.Model(&model.Shift{}).Where("id = ?", shift.ID).
				Updates(map[string]interface{}{"start_time": start, "end_time": end}).Error; err != nil {
				return exception.HandleDBError(err)
			}
			return nil
		})
		if err != nil {
			return model.Shift{}, err
		}
	} else if err := db.Model(&model.Shift{}).Where("id = ?", shift.ID).
		Updates(map[string]interface{}{"start_time": start, "end_time": end}).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}

	shift.StartTime = start
	shift.EndTime = end
	if shift.Creator != nil {
		userrepo.UpdateAuditLog(*shift.Creator, "shift", fmt.Sprintf("admin modified shift time to: %s - %s", formatShiftTime(start), formatShiftTime(end)))
	}
	// G1: retiming a shift used to leave the assigned person to find out only
	// by re-opening the app - nothing told them their already-scheduled shift
	// had actually moved.
	if shift.AssignedPersonnelId != nil {
		shiftId64 := shift.ID
		notificationsUsecase.CreateNotification(*shift.AssignedPersonnelId, notificationsModel.NotifOperationalUpdate,
			"Shift time changed", fmt.Sprintf("Your shift has been rescheduled to %s - %s", formatShiftTime(start), formatShiftTime(end)),
			"shift", &shiftId64)
	}
	return shift, nil
}

// AssignShiftToPersonnel assigns a shift to a personnel by user ID
func AssignShiftToPersonnel(shiftId uint, userId uint, actor userModel.Users) (model.Shift, error) {
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}

	// Every other single-shift mutation (retime, tag, complete, delete)
	// checks that the SHIFT ITSELF (its current assignee or creator) is in
	// the actor's scope before allowing the change — this only ever
	// checked the NEW assignee, so a Unit Head could pull a different
	// unit's shift into their own by reassigning it to one of their own
	// people, without ever having authority over that shift to begin with.
	if err := validateAssigneeInScope(actor, scopeTargetOf(shift)); err != nil {
		return model.Shift{}, err
	}
	if err := validateAssigneeInScope(actor, userId); err != nil {
		return model.Shift{}, err
	}

	us, err := userrepo.GetUserById(userId)
	if err != nil {
		return model.Shift{}, err
	}
	if err := userrepo.EnsureAccountActive(us); err != nil {
		return model.Shift{}, err
	}

	// Same overlap check CreateShift performs, but done as a locking read
	// inside a transaction with the write — a separate check-then-save (like
	// AcceptIncident had before its own fix in this codebase) leaves a race
	// window where two concurrent assignments can each see zero conflicts
	// and both commit, double-booking the same personnel.
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := lockPersonnelRow(tx, userId); err != nil {
			return exception.HandleDBError(err)
		}

		var conflicts []model.Shift
		if err := shiftOverlapQuery(tx.Clauses(clause.Locking{Strength: "UPDATE"}), userId, shift.StartTime, shift.EndTime, shift.ID).
			Find(&conflicts).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if len(conflicts) > 0 {
			return fmt.Errorf("personnel already has an overlapping shift")
		}

		// Update only the assignment column: shift still carries the
		// Creator/AssignedPersonnel associations preloaded before this
		// transaction started, and tx.Save would cascade-upsert those
		// unrelated user rows while the personnel lock above is still held,
		// stretching lock contention under concurrent load for no reason.
		if err := tx.Model(&model.Shift{}).Where("id = ?", shift.ID).
			Update("assigned_personnel_id", userId).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	})
	if err != nil {
		return model.Shift{}, err
	}
	// Mirrors exactly the one column the transaction wrote (assigned_personnel_id) —
	// if this function starts writing other columns inside the transaction,
	// mirror those here too, or switch to re-reading the row after commit.
	shift.AssignedPersonnelId = &us.ID
	shift.AssignedPersonnel = &us
	if shift.Creator != nil {
		userrepo.UpdateAuditLog(*shift.Creator, "shift", fmt.Sprintf("admin assigned shift to personnel: %s %s", us.Firstname, us.Lastname))
	}
	shiftId64 := shift.ID
	notificationsUsecase.CreateNotification(us.ID, notificationsModel.NotifNewAssignment,
		"New shift assignment", fmt.Sprintf("You have been assigned a shift from %s to %s", formatShiftTime(shift.StartTime), formatShiftTime(shift.EndTime)),
		"shift", &shiftId64)
	return shift, nil
}

// AddSpecialDutyTag adds or updates the special duty tag for a shift
func AddSpecialDutyTag(shiftId uint, tag string, actor userModel.Users) (model.Shift, error) {
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	// Reachable by AuthMiddlewareAdminOrGideonOrUnitHead — without this, a
	// Unit Head could tag any shift in the system, not just shifts assigned
	// to members of a unit they head. Falls back to scoping by the shift's
	// creator when it has no assignee yet — CreatorId is always set,
	// unlike AssignedPersonnelId — so an unassigned shift isn't left
	// reachable by every Unit Head regardless of unit.
	scopeTarget := shift.CreatorId
	if shift.AssignedPersonnelId != nil {
		scopeTarget = *shift.AssignedPersonnelId
	}
	if err := validateAssigneeInScope(actor, scopeTarget); err != nil {
		return model.Shift{}, err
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

// AuthorizeViewShifts reports whether viewer may see targetUserId's full
// shift list: their own shifts always; anyone else's only for Admin, or the
// same unit-head/team-lead scoping validateAssigneeInScope already enforces
// for scheduling that person's shifts in the first place. Replaces a former
// unscoped check that let anyone holding the Unit Head role view ANY
// employee's shifts org-wide, not just their own unit's.
func AuthorizeViewShifts(viewer userModel.Users, targetUserId uint) error {
	if viewer.ID == targetUserId {
		return nil
	}
	if err := validateAssigneeInScope(viewer, targetUserId); err != nil {
		return fmt.Errorf("you can only view your own shifts, or those of someone in a unit or team you lead")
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

// CheckConflicts checks if a user has overlapping shifts
func CheckConflicts(userId uint, start, end time.Time) ([]model.Shift, error) {
	db := database.GetDB()
	var shifts []model.Shift
	err := shiftOverlapQuery(db, userId, start, end, 0).Find(&shifts).Error
	return shifts, err
}

// BatchCreateShifts handles multiple assignments at once
func BatchCreateShifts(creator userModel.Users, req model.BatchShiftRequest) ([]model.Shift, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	for _, pid := range req.PersonnelIds {
		if err := validateAssigneeInScope(creator, pid); err != nil {
			return nil, err
		}
		if err := userrepo.RequireActiveAccount(pid); err != nil {
			return nil, err
		}
	}

	creatorId := creator.ID
	db := database.GetDB()
	var createdShifts []model.Shift

	err := db.Transaction(func(tx *gorm.DB) error {
		for _, pid := range req.PersonnelIds {
			// Same phantom-row race AssignShiftToPersonnel was fixed for: an
			// unlocked count-then-create leaves a window where two concurrent
			// batch-creates for the same personnel can each see zero
			// conflicts and both commit, double-booking them. Locking the
			// personnel row serializes concurrent creates for that person.
			if err := lockPersonnelRow(tx, pid); err != nil {
				return exception.HandleDBError(err)
			}

			var count int64
			if err := shiftOverlapQuery(tx.Clauses(clause.Locking{Strength: "UPDATE"}), pid, req.StartTime, req.EndTime, 0).
				Model(&model.Shift{}).Count(&count).Error; err != nil {
				return exception.HandleDBError(err)
			}

			if count > 0 {
				return fmt.Errorf("personnel ID %d has a conflict", pid)
			}

			shift := model.Shift{
				CreatorId:           creatorId,
				StartTime:           req.StartTime,
				EndTime:             req.EndTime,
				AssignedPersonnelId: &pid,
				SpecialDutyTag:      req.SpecialDutyTag,
				Status:              "Upcoming",
				OperationId:         req.OperationId,
			}
			if err := tx.Create(&shift).Error; err != nil {
				return err
			}
			createdShifts = append(createdShifts, shift)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	// G1: batch-created shifts used to notify nobody at all - sent only
	// after the whole transaction commits, so a batch that fails partway
	// through (a later personnel's conflict rolling everything back) never
	// notifies anyone about shifts that no longer exist.
	for _, shift := range createdShifts {
		if shift.AssignedPersonnelId == nil {
			continue
		}
		shiftId64 := shift.ID
		notificationsUsecase.CreateNotification(*shift.AssignedPersonnelId, notificationsModel.NotifNewAssignment,
			"New shift assignment", fmt.Sprintf("You have been assigned a shift from %s to %s", formatShiftTime(shift.StartTime), formatShiftTime(shift.EndTime)),
			"shift", &shiftId64)
	}

	return createdShifts, nil
}

// CompleteShift marks a shift as completed (admin override).
// If the shift was never checked out, stamp CheckOutTime now so HoursWorked stays consistent.
func CompleteShift(shiftId uint, actor userModel.Users) (model.Shift, error) {
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	// Same missing scoping gap as AddSpecialDutyTag — a Unit Head could
	// otherwise complete any shift, not just their own unit's. Same
	// creator-fallback for an unassigned shift.
	scopeTarget := shift.CreatorId
	if shift.AssignedPersonnelId != nil {
		scopeTarget = *shift.AssignedPersonnelId
	}
	if err := validateAssigneeInScope(actor, scopeTarget); err != nil {
		return model.Shift{}, err
	}
	shift.Status = model.ShiftStatusCompleted
	if shift.CheckOutTime == nil {
		now := time.Now()
		shift.CheckOutTime = &now
		if shift.CheckInTime != nil {
			shift.HoursWorked = now.Sub(*shift.CheckInTime).Hours()
		}
	}
	if err := db.Save(&shift).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	return shift, nil
}

// StartShift lets the assigned personnel check in to their shift. Uses a
// conditional UPDATE (WHERE status = Upcoming) instead of check-then-save —
// two concurrent check-in taps (double-tap, or two devices) could otherwise
// both pass the status check and both write, e.g. overwriting CheckInTime.
func StartShift(shiftId uint, userId uint) (model.Shift, error) {
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	if shift.AssignedPersonnelId == nil || *shift.AssignedPersonnelId != userId {
		return model.Shift{}, fmt.Errorf("only the assigned personnel can start this shift")
	}

	now := time.Now()
	result := db.Model(&model.Shift{}).
		Where("id = ? AND status = ?", shiftId, model.ShiftStatusUpcoming).
		Updates(map[string]interface{}{
			"check_in_time":    now,
			"status":           model.ShiftStatusActive,
			"is_late_check_in": now.After(shift.StartTime.Add(model.CheckInGraceWindow)),
		})
	if result.Error != nil {
		return model.Shift{}, exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return model.Shift{}, fmt.Errorf("shift cannot be started from its current status: %s", shift.Status)
	}

	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	return shift, nil
}

// EndShift lets the assigned personnel check out of their shift. Same
// conditional-UPDATE fix as StartShift.
func EndShift(shiftId uint, userId uint) (model.Shift, error) {
	db := database.GetDB()
	var shift model.Shift
	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	if shift.AssignedPersonnelId == nil || *shift.AssignedPersonnelId != userId {
		return model.Shift{}, fmt.Errorf("only the assigned personnel can end this shift")
	}

	now := time.Now()
	hoursWorked := shift.HoursWorked
	if shift.CheckInTime != nil {
		hoursWorked = now.Sub(*shift.CheckInTime).Hours()
	}
	result := db.Model(&model.Shift{}).
		Where("id = ? AND status = ?", shiftId, model.ShiftStatusActive).
		Updates(map[string]interface{}{
			"check_out_time":    now,
			"status":            model.ShiftStatusCompleted,
			"is_early_check_out": now.Before(shift.EndTime.Add(-model.CheckInGraceWindow)),
			"hours_worked":      hoursWorked,
		})
	if result.Error != nil {
		return model.Shift{}, exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return model.Shift{}, fmt.Errorf("shift cannot be ended from its current status: %s", shift.Status)
	}

	if err := db.Preload(clause.Associations).First(&shift, shiftId).Error; err != nil {
		return model.Shift{}, exception.HandleDBError(err)
	}
	return shift, nil
}

// GetUpcomingShiftsNeedingReminder returns assigned, still-Upcoming shifts starting within
// the given window from now — used by the shift-reminder scheduler.
func GetUpcomingShiftsNeedingReminder(within time.Duration) ([]model.Shift, error) {
	db := database.GetDB()
	now := time.Now()
	var shifts []model.Shift
	err := db.Preload(clause.Associations).
		Where("status = ? AND assigned_personnel_id IS NOT NULL AND start_time BETWEEN ? AND ?",
			model.ShiftStatusUpcoming, now, now.Add(within)).
		Find(&shifts).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return shifts, nil
}

// GetOnDutyPersonnel returns all currently active (checked-in) shifts, optionally filtered by unit.
// GetOnDutyPersonnel had no actor-based scoping at all — it relied entirely
// on the route's role gate for protection, so loosening that gate to let a
// Team Lead reach it would otherwise have exposed the whole org's on-duty
// roster to them. Now scoped the same way GetAllShifts is: Admin/Gideon see
// everyone, everyone else sees only shifts assigned to (or created by,
// when unassigned) themselves, their unit's members, or their team's
// members.
func GetOnDutyPersonnel(unit string, actor userModel.Users) ([]model.Shift, error) {
	db := database.GetDB()
	var shifts []model.Shift
	q := db.Preload(clause.Associations).Where("status = ?", model.ShiftStatusActive)
	if unit != "" {
		q = q.Where("unit = ?", unit)
	}
	if !isAdmin(actor) {
		scopeIds, err := onDutyScopeIds(actor)
		if err != nil {
			return nil, err
		}
		q = q.Where("assigned_personnel_id IN ? OR (assigned_personnel_id IS NULL AND creator_id IN ?)", scopeIds, scopeIds)
	}
	if err := q.Find(&shifts).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return shifts, nil
}

// onDutyScopeIds is the shared "self + team I lead" ID set used by
// GetAllShifts and GetOnDutyPersonnel.
//
// C2c: the permanent Unit Head's equivalent, unit-scoped branch
// (GetMemberIDsOfUnitsHeadedBy) was removed here — Team Lead's per-operation
// scoping already covers the same kind of case independently, so removing it
// changes nothing for anyone who only ever had it through Team Lead standing.
func onDutyScopeIds(actor userModel.Users) ([]uint, error) {
	ledIds, err := specialRolesUsecase.GetUserIdsLedBy(actor.ID)
	if err != nil {
		return nil, err
	}
	return append(ledIds, actor.ID), nil
}

// scopeTargetOf returns the user ID a shift is scoped by for Unit Head
// authorization purposes — its assignee, or its creator when unassigned.
func scopeTargetOf(shift model.Shift) uint {
	if shift.AssignedPersonnelId != nil {
		return *shift.AssignedPersonnelId
	}
	return shift.CreatorId
}

// DeleteShift removes a shift from the database. Same missing scoping gap
// as ModifyShiftTime — a Unit Head could otherwise delete any shift in the
// system, not just their own unit's.
func DeleteShift(shiftId uint, actor userModel.Users) error {
	db := database.GetDB()
	var shift model.Shift
	if err := db.First(&shift, shiftId).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if err := validateAssigneeInScope(actor, scopeTargetOf(shift)); err != nil {
		return err
	}
	if err := db.Delete(&model.Shift{}, shiftId).Error; err != nil {
		return exception.HandleDBError(err)
	}
	// G1: a deleted shift used to just vanish from the assigned person's list
	// with no explanation - they'd only notice it was gone, not why.
	if shift.AssignedPersonnelId != nil {
		notificationsUsecase.CreateNotification(*shift.AssignedPersonnelId, notificationsModel.NotifOperationalUpdate,
			"Shift cancelled", fmt.Sprintf("Your shift from %s to %s has been removed from the schedule", formatShiftTime(shift.StartTime), formatShiftTime(shift.EndTime)),
			"shift", nil)
	}
	return nil
}

// BatchDeleteShifts deletes multiple shifts by ID. Validates every shift is
// in the actor's scope before deleting any — a batch straddling the actor's
// unit and someone else's fails closed rather than silently deleting only
// the in-scope subset.
func BatchDeleteShifts(ids []uint, actor userModel.Users) error {
	db := database.GetDB()
	var shifts []model.Shift
	if err := db.Find(&shifts, ids).Error; err != nil {
		return exception.HandleDBError(err)
	}
	for _, shift := range shifts {
		if err := validateAssigneeInScope(actor, scopeTargetOf(shift)); err != nil {
			return err
		}
	}
	if err := db.Delete(&model.Shift{}, ids).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// BatchCompleteShifts marks multiple shifts as completed. Same fail-closed
// scoping as BatchDeleteShifts.
func BatchCompleteShifts(ids []uint, actor userModel.Users) error {
	db := database.GetDB()
	var shifts []model.Shift
	if err := db.Find(&shifts, ids).Error; err != nil {
		return exception.HandleDBError(err)
	}
	for _, shift := range shifts {
		if err := validateAssigneeInScope(actor, scopeTargetOf(shift)); err != nil {
			return err
		}
	}
	if err := db.Model(&model.Shift{}).Where("id IN ?", ids).Update("status", "Completed").Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetAllShifts returns every shift Admin/Gideon can see, or every shift
// belonging to a Unit Head's own unit(s) — previously unscoped, so a Unit
// Head saw and could act on the entire org's shift list.
func GetAllShifts(actor userModel.Users) ([]model.Shift, error) {
	db := database.GetDB()
	var shifts []model.Shift
	q := db.Preload(clause.Associations)
	if !isAdmin(actor) {
		scopeIds, err := onDutyScopeIds(actor)
		if err != nil {
			return nil, err
		}
		q = q.Where("assigned_personnel_id IN ? OR (assigned_personnel_id IS NULL AND creator_id IN ?)", scopeIds, scopeIds)
	}
	err := q.Find(&shifts).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return shifts, nil
}
