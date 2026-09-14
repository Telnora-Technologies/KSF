package usecase

import (
	"fmt"
	"log"

	"github.com/ksf-service/config/database"
	unitModel "github.com/ksf-service/pkg/units/model"
	unitRepo "github.com/ksf-service/pkg/units/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm/clause"
)

// userHasRole checks whether a user holds a given functional role by name
// (e.g. "traffic_unit"). Used to enforce that a unit's UnitType actually
// matches the roles of whoever is attached to it as member/head.
func userHasRole(userId uint, roleName string) bool {
	if roleName == "" {
		return true
	}
	var count int64
	database.GetDB().
		Model(&userModel.UserRoles{}).
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", userId, roleName).
		Count(&count)
	return count > 0
}

// UnitsUseCase handles business logic
func CreateUnit(unit unitModel.Units, user userModel.Users) (units unitModel.Units, err error) {
	if !unitModel.IsValidUnitType(unit.UnitType) {
		return unitModel.Units{}, fmt.Errorf("invalid unit_type: %s", unit.UnitType)
	}
	_, err = unitRepo.CreateOrUpdateUnit(&unit)
	userrepo.UpdateAuditLog(user, "create_unit", fmt.Sprintf("Admin user created unit: %s", unit.Name))
	if err != nil {
		return unitModel.Units{}, err
	}
	return unit, nil
}

func EditUnit(unit unitModel.Units, user userModel.Users) (units unitModel.Units, err error) {
	db := database.GetDB()
	if unit.ID == 0 {
		return unitModel.Units{}, fmt.Errorf("invalid unit id")
	}
	if !unitModel.IsValidUnitType(unit.UnitType) {
		return unitModel.Units{}, fmt.Errorf("invalid unit_type: %s", unit.UnitType)
	}
	var unts = unitModel.Units{ID: unit.ID}
	result := db.Find(&unts)
	if result.RowsAffected == 0 {
		return unitModel.Units{}, fmt.Errorf("unit not found")
	}
	if result.Error != nil {
		return unitModel.Units{}, exception.HandleDBError(result.Error)
	}
	//save
	unit.CreatedBy = unts.CreatedBy
	unit.CreatedAt = unts.CreatedAt
	unit.Status = unts.Status
	error := db.Save(&unit).Error
	if error != nil {
		return unitModel.Units{}, exception.HandleDBError(error)
	}
	userrepo.UpdateAuditLog(user, "edit_unit", fmt.Sprintf("Admin user edited unit: %s", unit.Name))
	return unit, nil
}

func DeleteUnit(id uint, user userModel.Users) error {
	db := database.GetDB()
	result := db.Find(&unitModel.Units{ID: id})
	if result.RowsAffected == 0 {
		return fmt.Errorf("unit not found")
	}
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	error := db.Delete(&unitModel.Units{ID: id}).Error
	if error != nil {
		return exception.HandleDBError(error)
	}
	userrepo.UpdateAuditLog(user, "delete_unit", fmt.Sprintf("Admin user deleted unit with ID: %d", id))
	return nil
}

func DeleteSubUnit(id uint, user userModel.Users) error {
	db := database.GetDB()
	result := db.Find(&unitModel.SubUnits{ID: id})
	if result.RowsAffected == 0 {
		return fmt.Errorf("sub unit not found")
	}
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	error := db.Delete(&unitModel.SubUnits{ID: id}).Error
	if error != nil {
		return exception.HandleDBError(error)
	}
	userrepo.UpdateAuditLog(user, "delete_sub_unit", fmt.Sprintf("Admin user deleted sub unit with ID: %d", id))
	return nil
}

func EditSubUnit(unit unitModel.SubUnits, user userModel.Users) (units unitModel.SubUnits, err error) {
	db := database.GetDB()
	if unit.ID == 0 {
		return unitModel.SubUnits{}, fmt.Errorf("invalid sub unit id")
	}
	var subunit = unitModel.SubUnits{ID: unit.ID}
	result := db.Find(&subunit)
	if result.RowsAffected == 0 {
		return unitModel.SubUnits{}, fmt.Errorf("sub unit not found")
	}
	if result.Error != nil {
		return unitModel.SubUnits{}, exception.HandleDBError(result.Error)
	}
	//save
	unit.UnitID = subunit.UnitID
	unit.CreatedAt = subunit.CreatedAt
	unit.CreatedBy = subunit.CreatedBy
	unit.Status = subunit.Status
	error := db.Save(&unit).Error
	if error != nil {
		return unitModel.SubUnits{}, exception.HandleDBError(error)
	}
	userrepo.UpdateAuditLog(user, "edit_sub_unit", fmt.Sprintf("Admin user edited sub unit: %s", unit.Name))
	return unit, nil
}

func CreateSubUnit(unit unitModel.SubUnits, user userModel.Users) (units unitModel.SubUnits, err error) {
	_, err = unitRepo.CreateOrUpdateSubUnit(&unit)
	if err != nil {
		return unitModel.SubUnits{}, err
	}
	userrepo.UpdateAuditLog(user, "create_sub_unit", fmt.Sprintf("Admin user created sub unit: %s", unit.Name))
	return unit, nil
}

func GetAllUnits() []unitModel.Units {
	db := database.GetDB()
	var units []unitModel.Units
	db.Order("created_at DESC").Find(&units)

	// Populate unit head info and user count for each unit
	for i := range units {
		// Get unit head info
		if units[i].UnitHeadId != nil {
			var user userModel.Users
			if err := db.First(&user, *units[i].UnitHeadId).Error; err == nil {
				units[i].UnitHead = &unitModel.UnitHeadInfo{
					ID:        user.ID,
					Firstname: user.Firstname,
					Lastname:  user.Lastname,
					Photo:     user.Photo,
				}
			}
		}

		// Get user count for this unit
		var count int64
		if err := db.Model(&unitModel.UserUnits{}).Where("unit_id = ?", units[i].ID).Count(&count).Error; err == nil {
			units[i].UserCount = int(count)
		}
	}

	return units
}

func GetAllSubUnits() []unitModel.SubUnits {
	db := database.GetDB()
	var units []unitModel.SubUnits
	db.Preload(clause.Associations).Order("created_at DESC").Find(&units)

	// Populate user count for each sub-unit
	for i := range units {
		var count int64
		if err := db.Model(&unitModel.UserSubUnits{}).Where("sub_unit_id = ?", units[i].ID).Count(&count).Error; err == nil {
			units[i].UserCount = int(count)
		}
	}

	return units
}

func AttachUnitsToUser(user uint, units []uint, admin userModel.Users) (person userModel.Users, err error) {
	db := database.GetDB()

	// Enforce that the user holds the functional role each typed unit
	// requires before they can be attached as a member.
	for _, unitID := range units {
		var unitObj unitModel.Units
		if err := db.First(&unitObj, unitID).Error; err != nil {
			return userModel.Users{}, fmt.Errorf("unit %d not found", unitID)
		}
		if unitObj.UnitType != "" && !userHasRole(user, unitObj.UnitType) {
			return userModel.Users{}, fmt.Errorf("user must hold the '%s' role to join unit '%s'", unitObj.UnitType, unitObj.Name)
		}
	}

	// Check if user already has a unit membership (one unit per user rule)
	var existingMembership unitModel.UserUnits
	if err := db.Where("user_id = ?", user).First(&existingMembership).Error; err == nil {
		// User already has a unit, remove them first
		if err := db.Where("user_id = ?", user).Delete(&unitModel.UserUnits{}).Error; err != nil {
			return userModel.Users{}, exception.HandleDBError(err)
		}
	}

	//loop the unit ids and send
	var userunits []unitModel.UserUnits
	for _, unitID := range units {
		item := unitModel.UserUnits{
			UserId: user,
			UnitID: unitID,
		}
		//push to userroles
		userunits = append(userunits, item)
	}
	if save := db.Create(&userunits); save.Error != nil {
		return userModel.Users{}, exception.HandleDBError(save.Error)
	}
	us, err := userrepo.GetUserById(user)
	if err != nil {
		return userModel.Users{}, err
	}
	us.AttachUnit()
	userrepo.UpdateAuditLog(admin, "attach_units", fmt.Sprintf("Admin user attached units to user ID: %d", user))
	return us, nil
}

// GetusersByUnit lists a unit's members. Previously reachable by any
// authenticated user for ANY unit ID (no ownership check at all) — every
// real caller in the frontend passes the caller's own unit.id, so scoping
// this to "your own unit, or Admin/Gideon" preserves every existing screen
// while closing the "browse any unit's roster" gap. userUsecase can't be
// imported here (it already imports this package), so Admin/Gideon are
// checked with the local userHasRole helper instead.
func GetusersByUnit(unit uint, actor userModel.Users) (users []userModel.Users, total int, err error) {
	if !userHasRole(actor.ID, string(userModel.ROLE_ADMIN)) && !userHasRole(actor.ID, string(userModel.ROLE_GIDEON)) {
		isMember, err := IsUserMemberOfUnit(actor.ID, unit)
		if err != nil {
			return []userModel.Users{}, 0, err
		}
		if !isMember {
			isHead, err := IsUnitHeadOf(actor.ID, unit)
			if err != nil {
				return []userModel.Users{}, 0, err
			}
			if !isHead {
				return []userModel.Users{}, 0, fmt.Errorf("you can only view members of your own unit")
			}
		}
	}
	var userunits []unitModel.UserUnits
	result := database.GetDB().Where("unit_id = ?", unit).Find(&userunits)
	if result.Error != nil {
		return []userModel.Users{}, 0, exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return []userModel.Users{}, 0, nil
	}
	var userIDs []uint
	for _, uu := range userunits {
		userIDs = append(userIDs, uu.UserId)
	}
	log.Println("User IDs:", userIDs)
	if err := database.GetDB().Where("id IN ?", userIDs).Find(&users).Error; err != nil {
		return []userModel.Users{}, 0, exception.HandleDBError(err)
	}
	return users, len(users), nil
}

// GetusersBySubUnit lists a sub-unit's members — same fix as
// GetusersByUnit above, scoped to sub-unit membership instead.
func GetusersBySubUnit(unit uint, actor userModel.Users) (users []userModel.Users, total int, err error) {
	if !userHasRole(actor.ID, string(userModel.ROLE_ADMIN)) && !userHasRole(actor.ID, string(userModel.ROLE_GIDEON)) {
		isMember, err := IsUserMemberOfSubUnit(actor.ID, unit)
		if err != nil {
			return []userModel.Users{}, 0, err
		}
		if !isMember {
			return []userModel.Users{}, 0, fmt.Errorf("you can only view members of your own sub-unit")
		}
	}
	var userunits []unitModel.UserSubUnits
	result := database.GetDB().Where("sub_unit_id = ?", unit).Find(&userunits)
	if result.Error != nil {
		return []userModel.Users{}, 0, exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return []userModel.Users{}, 0, nil
	}
	var userIDs []uint
	for _, uu := range userunits {
		userIDs = append(userIDs, uu.UserId)
	}
	if err := database.GetDB().Where("id IN ?", userIDs).Find(&users).Error; err != nil {
		return []userModel.Users{}, 0, exception.HandleDBError(err)
	}
	return users, len(users), nil
}

func AttachSubUnitsToUser(user uint, units []uint, admin userModel.Users) (person userModel.Users, err error) {
	db := database.GetDB()

	// Check if user already has sub-unit memberships
	var existingMemberships []unitModel.UserSubUnits
	if err := db.Where("user_id = ?", user).Find(&existingMemberships).Error; err == nil && len(existingMemberships) > 0 {
		// User already has sub-units, remove them first
		if err := db.Where("user_id = ?", user).Delete(&unitModel.UserSubUnits{}).Error; err != nil {
			return userModel.Users{}, exception.HandleDBError(err)
		}
	}

	//loop the unit ids and send
	var userunits []unitModel.UserSubUnits
	for _, unitID := range units {
		item := unitModel.UserSubUnits{
			UserId:    user,
			SubUnitID: unitID,
		}
		//push to userroles
		userunits = append(userunits, item)
	}
	if save := db.Create(&userunits); save.Error != nil {
		return userModel.Users{}, exception.HandleDBError(save.Error)
	}
	us, err := userrepo.GetUserById(user)
	if err != nil {
		return userModel.Users{}, err
	}
	us.AttachSubUnit()
	userrepo.UpdateAuditLog(admin, "attach_sub_units", fmt.Sprintf("Admin user attached sub units to user ID: %d", user))
	return us, nil
}

// AssignUnitHead assigns a user as the head of a unit
func AssignUnitHead(unitId uint, userId uint, admin userModel.Users) (unit unitModel.Units, err error) {
	db := database.GetDB()

	// Start transaction
	tx := db.Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// Verify unit exists
	var unitObj unitModel.Units
	if err := tx.First(&unitObj, unitId).Error; err != nil {
		tx.Rollback()
		return unitModel.Units{}, fmt.Errorf("unit not found")
	}

	// Verify user exists
	user, err := userrepo.GetUserById(userId)
	if err != nil {
		tx.Rollback()
		return unitModel.Units{}, fmt.Errorf("user not found")
	}

	// A typed unit (e.g. "traffic_unit") can only be headed by someone who
	// already holds that functional role — otherwise "head of Traffic Unit"
	// would just be a name match with no real connection to the role.
	if unitObj.UnitType != "" && !userHasRole(userId, unitObj.UnitType) {
		tx.Rollback()
		return unitModel.Units{}, fmt.Errorf("user must hold the '%s' role to be head of unit '%s'", unitObj.UnitType, unitObj.Name)
	}

	// Check 1: Handle user already being head of another unit (auto-transfer)
	var existingHeadUnit unitModel.Units
	if err := tx.Where("unit_head_id = ? AND id != ?", userId, unitId).First(&existingHeadUnit).Error; err == nil {
		// User is head of another unit - remove them as head
		existingHeadUnit.UnitHeadId = nil
		if err := tx.Save(&existingHeadUnit).Error; err != nil {
			tx.Rollback()
			return unitModel.Units{}, exception.HandleDBError(err)
		}

		// Remove ROLE_UNIT_HEAD from user
		var unitHeadRole userModel.Roles
		if err := tx.Where("name = ?", userModel.ROLE_UNIT_HEAD).First(&unitHeadRole).Error; err == nil {
			tx.Where("user_id = ? AND role_id = ?", userId, unitHeadRole.ID).Delete(&userModel.UserRoles{})
		}

		// Log the removal
		audit := &userModel.Audit{
			Action:  "remove_unit_head",
			Details: fmt.Sprintf("%s %s (ID: %d) removed as head of unit '%s' (ID: %d) to become head of unit '%s' (ID: %d)", user.Firstname, user.Lastname, userId, existingHeadUnit.Name, existingHeadUnit.ID, unitObj.Name, unitId),
			User:    &admin,
		}
		tx.Save(&audit)
	}

	// Check 2: Handle current unit head (if any) - remove their role
	if unitObj.UnitHeadId != nil && *unitObj.UnitHeadId != userId {
		var oldHead userModel.Users
		if err := tx.First(&oldHead, *unitObj.UnitHeadId).Error; err == nil {
			// Remove ROLE_UNIT_HEAD from old head
			var unitHeadRole userModel.Roles
			if err := tx.Where("name = ?", userModel.ROLE_UNIT_HEAD).First(&unitHeadRole).Error; err == nil {
				tx.Where("user_id = ? AND role_id = ?", *unitObj.UnitHeadId, unitHeadRole.ID).Delete(&userModel.UserRoles{})
			}

			// Log the removal
			audit := &userModel.Audit{
				Action:  "remove_unit_head",
				Details: fmt.Sprintf("%s %s (ID: %d) removed as head of unit '%s' (ID: %d) by %s %s (ID: %d)", oldHead.Firstname, oldHead.Lastname, oldHead.ID, unitObj.Name, unitId, admin.Firstname, admin.Lastname, admin.ID),
				User:    &admin,
			}
			tx.Save(&audit)
		}
	}

	// Check 3: Handle unit membership (one unit per user)
	var currentMembership unitModel.UserUnits
	membershipErr := tx.Where("user_id = ?", userId).First(&currentMembership).Error

	if membershipErr == nil {
		// User is member of a unit
		if currentMembership.UnitID != unitId {
			// Remove from old unit
			if err := tx.Where("user_id = ?", userId).Delete(&unitModel.UserUnits{}).Error; err != nil {
				tx.Rollback()
				return unitModel.Units{}, exception.HandleDBError(err)
			}

			// Log removal from old unit
			audit := &userModel.Audit{
				Action:  "transfer_user_to_unit",
				Details: fmt.Sprintf("Transferred %s %s (ID: %d) from unit ID %d to unit '%s' (ID: %d) to become Unit Head", user.Firstname, user.Lastname, userId, currentMembership.UnitID, unitObj.Name, unitId),
				User:    &admin,
			}
			tx.Save(&audit)
		}
	}

	// Check 4: Add to new unit if not already member
	if membershipErr != nil || currentMembership.UnitID != unitId {
		newMembership := unitModel.UserUnits{
			UserId: userId,
			UnitID: unitId,
		}
		if err := tx.Create(&newMembership).Error; err != nil {
			tx.Rollback()
			return unitModel.Units{}, exception.HandleDBError(err)
		}

		// Log addition to unit
		audit := &userModel.Audit{
			Action:  "added_to_unit_as_head",
			Details: fmt.Sprintf("Added %s %s (ID: %d) as member of unit '%s' (ID: %d) specifically to serve as Unit Head", user.Firstname, user.Lastname, userId, unitObj.Name, unitId),
			User:    &admin,
		}
		tx.Save(&audit)
	}

	// Assign ROLE_UNIT_HEAD to user if not already has it
	var unitHeadRole userModel.Roles
	if err := tx.Where("name = ?", userModel.ROLE_UNIT_HEAD).First(&unitHeadRole).Error; err != nil {
		tx.Rollback()
		return unitModel.Units{}, fmt.Errorf("unit_head role not found in system")
	}

	// Check if user already has the role
	var existingRole userModel.UserRoles
	if err := tx.Where("user_id = ? AND role_id = ?", userId, unitHeadRole.ID).First(&existingRole).Error; err != nil {
		// User doesn't have the role, assign it
		userRole := userModel.UserRoles{
			UserId: userId,
			RoleID: &unitHeadRole.ID,
		}
		if err := tx.Create(&userRole).Error; err != nil {
			tx.Rollback()
			return unitModel.Units{}, exception.HandleDBError(err)
		}
	}

	// Update unit with new unit head
	unitObj.UnitHeadId = &userId
	if err := tx.Save(&unitObj).Error; err != nil {
		tx.Rollback()
		return unitModel.Units{}, exception.HandleDBError(err)
	}

	// Commit transaction
	if err := tx.Commit().Error; err != nil {
		return unitModel.Units{}, exception.HandleDBError(err)
	}

	// Reload the unit to get updated data
	if err := db.First(&unitObj, unitId).Error; err != nil {
		return unitModel.Units{}, exception.HandleDBError(err)
	}

	// Log the action
	userrepo.UpdateAuditLog(admin, "assign_unit_head",
		fmt.Sprintf("Admin user assigned %s %s (ID: %d) as head of unit: %s (ID: %d)",
			user.Firstname, user.Lastname, userId, unitObj.Name, unitId))

	return unitObj, nil
}

// RemoveUserFromUnit removes a user from a unit
func RemoveUserFromUnit(userId uint, unitId uint, admin userModel.Users) error {
	db := database.GetDB()

	// Verify unit exists
	var unitObj unitModel.Units
	if err := db.First(&unitObj, unitId).Error; err != nil {
		return fmt.Errorf("unit not found")
	}

	// Verify user exists
	user, err := userrepo.GetUserById(userId)
	if err != nil {
		return fmt.Errorf("user not found")
	}

	// Delete the UserUnit record
	result := db.Where("user_id = ? AND unit_id = ?", userId, unitId).Delete(&unitModel.UserUnits{})
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}

	if result.RowsAffected == 0 {
		return fmt.Errorf("user is not assigned to this unit")
	}

	// Log the action
	userrepo.UpdateAuditLog(admin, "remove_user_from_unit",
		fmt.Sprintf("Admin user removed %s %s (ID: %d) from unit: %s (ID: %d)",
			user.Firstname, user.Lastname, userId, unitObj.Name, unitId))

	return nil
}

// RemoveUserFromSubUnit removes a user from a sub-unit
func RemoveUserFromSubUnit(userId uint, subUnitId uint, admin userModel.Users) error {
	db := database.GetDB()

	// Verify sub-unit exists
	var subUnitObj unitModel.SubUnits
	if err := db.First(&subUnitObj, subUnitId).Error; err != nil {
		return fmt.Errorf("sub-unit not found")
	}

	// Verify user exists
	user, err := userrepo.GetUserById(userId)
	if err != nil {
		return fmt.Errorf("user not found")
	}

	// Delete the UserSubUnit record
	result := db.Where("user_id = ? AND sub_unit_id = ?", userId, subUnitId).Delete(&unitModel.UserSubUnits{})
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}

	if result.RowsAffected == 0 {
		return fmt.Errorf("user is not assigned to this sub-unit")
	}

	// Log the action
	userrepo.UpdateAuditLog(admin, "remove_user_from_sub_unit",
		fmt.Sprintf("Admin user removed %s %s (ID: %d) from sub-unit: %s (ID: %d)",
			user.Firstname, user.Lastname, userId, subUnitObj.Name, subUnitId))

	return nil
}

// GetUnitsHeadedByUser returns every unit where the given user is the head —
// used to scope a Unit Head's shift-scheduling and broadcast permissions to
// only the unit(s) they actually lead.
func GetUnitsHeadedByUser(userId uint) ([]unitModel.Units, error) {
	var units []unitModel.Units
	if err := database.GetDB().Where("unit_head_id = ?", userId).Find(&units).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return units, nil
}

// IsUnitHeadOf reports whether headUserId is the head of the given unit.
func IsUnitHeadOf(headUserId uint, unitId uint) (bool, error) {
	var count int64
	if err := database.GetDB().Model(&unitModel.Units{}).
		Where("id = ? AND unit_head_id = ?", unitId, headUserId).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// IsUserMemberOfUnit reports whether userId belongs to unitId.
func IsUserMemberOfUnit(userId uint, unitId uint) (bool, error) {
	var count int64
	if err := database.GetDB().Model(&unitModel.UserUnits{}).
		Where("unit_id = ? AND user_id = ?", unitId, userId).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// IsUserMemberOfSubUnit reports whether userId belongs to subUnitId.
func IsUserMemberOfSubUnit(userId uint, subUnitId uint) (bool, error) {
	var count int64
	if err := database.GetDB().Model(&unitModel.UserSubUnits{}).
		Where("sub_unit_id = ? AND user_id = ?", subUnitId, userId).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// IsUserMemberOfUnitsHeadedBy reports whether targetUserId belongs to any
// unit headed by headUserId.
func IsUserMemberOfUnitsHeadedBy(headUserId uint, targetUserId uint) (bool, error) {
	units, err := GetUnitsHeadedByUser(headUserId)
	if err != nil {
		return false, err
	}
	if len(units) == 0 {
		return false, nil
	}
	unitIds := make([]uint, len(units))
	for i, u := range units {
		unitIds[i] = u.ID
	}
	var count int64
	if err := database.GetDB().Model(&unitModel.UserUnits{}).
		Where("unit_id IN ? AND user_id = ?", unitIds, targetUserId).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// GetMemberIDsOfUnitsHeadedBy returns the user IDs of everyone in any unit
// headUserId heads — the batch form of IsUserMemberOfUnitsHeadedBy, for
// callers that need to scope a list query (e.g. "every shift belonging to
// my unit's members") instead of checking one target at a time.
func GetMemberIDsOfUnitsHeadedBy(headUserId uint) ([]uint, error) {
	units, err := GetUnitsHeadedByUser(headUserId)
	if err != nil {
		return nil, err
	}
	if len(units) == 0 {
		return nil, nil
	}
	unitIds := make([]uint, len(units))
	for i, u := range units {
		unitIds[i] = u.ID
	}
	var memberIds []uint
	if err := database.GetDB().Model(&unitModel.UserUnits{}).
		Where("unit_id IN ?", unitIds).
		Pluck("user_id", &memberIds).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return memberIds, nil
}

// RemoveUnitHead removes the unit head from a unit
func RemoveUnitHead(unitId uint, admin userModel.Users) (unitModel.Units, error) {
	db := database.GetDB()

	// Start transaction
	tx := db.Begin()
	if tx.Error != nil {
		return unitModel.Units{}, exception.HandleDBError(tx.Error)
	}

	// Verify unit exists
	var unitObj unitModel.Units
	if err := tx.First(&unitObj, unitId).Error; err != nil {
		tx.Rollback()
		return unitModel.Units{}, fmt.Errorf("unit not found")
	}

	// Check if unit has a head
	if unitObj.UnitHeadId == nil {
		tx.Rollback()
		return unitModel.Units{}, fmt.Errorf("unit does not have a head")
	}

	oldHeadId := *unitObj.UnitHeadId

	// Get user details for logging
	user, err := userrepo.GetUserById(oldHeadId)
	if err != nil {
		tx.Rollback()
		return unitModel.Units{}, fmt.Errorf("user not found")
	}

	// Remove the unit head
	unitObj.UnitHeadId = nil
	if err := tx.Save(&unitObj).Error; err != nil {
		tx.Rollback()
		return unitModel.Units{}, exception.HandleDBError(err)
	}

	// Remove ROLE_UNIT_HEAD from user
	var unitHeadRole userModel.Roles
	if err := tx.Where("name = ?", userModel.ROLE_UNIT_HEAD).First(&unitHeadRole).Error; err == nil {
		if err := tx.Where("user_id = ? AND role_id = ?", oldHeadId, unitHeadRole.ID).Delete(&userModel.UserRoles{}).Error; err != nil {
			tx.Rollback()
			return unitModel.Units{}, exception.HandleDBError(err)
		}
	}

	// Commit transaction
	if err := tx.Commit().Error; err != nil {
		return unitModel.Units{}, exception.HandleDBError(err)
	}

	// Log the action
	userrepo.UpdateAuditLog(admin, "remove_unit_head",
		fmt.Sprintf("Admin user removed %s %s (ID: %d) as head of unit: %s (ID: %d)",
			user.Firstname, user.Lastname, oldHeadId, unitObj.Name, unitId))

	return unitObj, nil
}
