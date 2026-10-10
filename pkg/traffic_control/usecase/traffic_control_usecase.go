package usecase

import (
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// authorizeZoneManagement decides who may create or manage a parking zone -
// Admin unconditionally, or whoever currently leads the Traffic Unit role on
// an active operation. ParkingZone carries no operation id of its own (it's
// a physical lot, not tied to one event), so this only decides WHETHER the
// actor may act, not which zone - unlike Transport's per-route checks.
func authorizeZoneManagement(actor userModel.Users) error {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	_, isLead, err := specialRolesUsecase.IsCurrentlyATeamLeadOfRole(actor.ID, specialRolesModel.SpecialRole(userModel.ROLE_TRAFFIC_UNIT))
	if err != nil {
		return err
	}
	if !isLead {
		return fmt.Errorf("only an Admin or the Traffic Team Lead may manage parking zones")
	}
	return nil
}

// CheckNumberPlate answers the checkpoint question "can this plate go
// through" — is it registered, is its owner blacklisted, and is it cleared.
// Previously returned a full vehicle+owner+parking-history record (matching
// nothing the frontend's PlateCheckResponse type expects) and a 404 for an
// unregistered plate; a checkpoint lookup treats "not registered" as a real,
// normal answer, not an error, so this always returns 200.
func CheckNumberPlate(number string) (tcModel.PlateCheckResponse, error) {
	db := database.GetDB()
	// A blank plate is "not registered", never "the first vehicle" (a struct
	// condition with an empty field is dropped by GORM and matched any vehicle).
	if number == "" {
		return tcModel.PlateCheckResponse{Authorized: false, IsRegistered: false}, nil
	}
	var vehicle tcModel.Vehicle
	err := db.Preload(clause.Associations).Where("plate_number = ?", number).First(&vehicle).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return tcModel.PlateCheckResponse{Authorized: false, IsRegistered: false}, nil
		}
		return tcModel.PlateCheckResponse{}, exception.HandleDBError(err)
	}
	vehicle.PopulateOwnerFields()

	resp := tcModel.PlateCheckResponse{
		IsRegistered: true,
		Vehicle: &tcModel.PlateCheckVehicleInfo{
			ID:           vehicle.ID,
			PlateNumber:  vehicle.PlateNumber,
			Make:         vehicle.Make,
			Model:        vehicle.Model,
			Color:        vehicle.Color,
			OwnerName:    vehicle.OwnerName,
			OwnerContact: vehicle.OwnerContact,
		},
	}

	if vehicle.Owner != nil {
		resp.Owner = &tcModel.PlateCheckOwnerInfo{
			ID:      vehicle.Owner.ID,
			Name:    vehicle.Owner.Name,
			Contact: vehicle.Owner.Contact,
			Photo:   vehicle.Owner.Photo,
			Tag:     string(vehicle.Owner.Tag),
		}
		if entry, err := blacklistUsecase.FindActiveBlacklistEntryByNameOrContact(vehicle.Owner.Name, vehicle.Owner.Contact); err != nil {
			return tcModel.PlateCheckResponse{}, err
		} else if entry != nil {
			resp.IsBlacklisted = true
			resp.BlacklistReason = entry.Reason
		}
	}

	resp.Authorized = resp.IsRegistered && !resp.IsBlacklisted && vehicle.Status == tcModel.VehicleStatusCleared
	return resp, nil
}

// CreateParkingZone stores a new parking zone
func CreateParkingZone(req tcModel.ParkingZoneRequest, creator userModel.Users) (tcModel.ParkingZone, error) {
	if err := req.Validate(); err != nil {
		return tcModel.ParkingZone{}, err
	}
	if err := authorizeZoneManagement(creator); err != nil {
		return tcModel.ParkingZone{}, err
	}
	zone := tcModel.ParkingZone{
		Name:      req.Name,
		Address:   req.Address,
		Location:  req.Location,
		Creator:   &creator,
		CreatorId: creator.ID,
		Capacity:  req.Capacity,
		IsOpen:    true,
	}
	db := database.GetDB()
	if err := db.Save(&zone).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	return zone, nil
}

// GetAllParkingZones retrieves all parking zones
// GetAllParkingZones lists the zones the person may see. An officer on a zone sees only THEIR
// zone (a Traffic officer with no zone yet sees none); the Traffic Team Lead and Admin see every
// zone, and so does everyone who is not a Traffic officer (map readers such as Gideon).
func GetAllParkingZones(actor userModel.Users) ([]tcModel.ParkingZone, error) {
	zones := []tcModel.ParkingZone{}
	db := database.GetDB()
	q := db.Order("created_at DESC")
	if authorizeZoneManagement(actor) != nil {
		var mine []uint
		db.Model(&tcModel.ZoneOfficerAssignment{}).Where("officer_id = ? AND is_active = ?", actor.ID, true).Pluck("zone_id", &mine)
		switch {
		case len(mine) > 0:
			q = q.Where("id IN ?", mine)
		case userUsecase.CallerHasRole(actor, userModel.ROLE_TRAFFIC_UNIT):
			return zones, nil
		}
	}
	if err := q.Find(&zones).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return attachRoutes(db, zones), nil
}

// CreateAssignment creates a new parking assignment (entry) for a Vehicle
// Prevents overlapping open assignments per vehicle (only one record with ExitTime NULL)
func CreateAssignment(req tcModel.CreateAssignmentRequest) (tcModel.ParkingZoneAssignment, error) {
	if err := req.Validate(); err != nil {
		return tcModel.ParkingZoneAssignment{}, err
	}
	db := database.GetDB()
	// validate vehicle exists
	var vehicle tcModel.Vehicle
	if err := db.Preload("Owner").First(&vehicle, req.VehicleID).Error; err != nil {
		return tcModel.ParkingZoneAssignment{}, errors.New("vehicle not found")
	}
	// CheckNumberPlate already rejects a blocked/blacklisted vehicle at the
	// checkpoint, but this separate "grant it a parking-zone entry" path had
	// no equivalent gate — the same blacklist-recheck rule already applied
	// throughout access_control applies here too.
	if vehicle.Status == tcModel.VehicleStatusBlocked {
		return tcModel.ParkingZoneAssignment{}, fmt.Errorf("this vehicle is blocked and cannot be assigned to a parking zone")
	}
	if vehicle.Owner != nil {
		if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(vehicle.Owner.Name, vehicle.Owner.Contact); err != nil {
			return tcModel.ParkingZoneAssignment{}, err
		} else if blacklisted {
			return tcModel.ParkingZoneAssignment{}, fmt.Errorf("this vehicle's owner is on the blacklist and cannot be granted parking access")
		}
	}
	entry := time.Now()
	if req.EntryTime != nil && !req.EntryTime.IsZero() {
		entry = *req.EntryTime
	}

	var rec tcModel.ParkingZoneAssignment
	err := db.Transaction(func(tx *gorm.DB) error {
		// Lock the zone row for the rest of the transaction — the capacity
		// check and the occupancy increment used to be two separate,
		// unlocked statements, leaving a window where two concurrent
		// entries into a near-full zone could both pass the check before
		// either increment landed, over-filling the zone past its capacity.
		var zone tcModel.ParkingZone
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&zone, req.ZoneID).Error; err != nil {
			return errors.New("parking zone not found")
		}
		if !zone.IsOpen {
			return errors.New("parking zone is closed")
		}
		if zone.Capacity > 0 && zone.Occupied >= zone.Capacity {
			return errors.New("parking zone is full")
		}
		var open tcModel.ParkingZoneAssignment
		if err := tx.Where("vehicle_id = ? AND exit_time IS NULL", req.VehicleID).First(&open).Error; err == nil {
			return errors.New("vehicle already has an open parking assignment")
		}
		rec = tcModel.ParkingZoneAssignment{
			ZoneID:    req.ZoneID,
			VehicleID: req.VehicleID,
			EntryTime: entry,
		}
		if err := tx.Save(&rec).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if err := tx.Model(&zone).UpdateColumn("occupied", zone.Occupied+1).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	})
	if err != nil {
		return tcModel.ParkingZoneAssignment{}, err
	}
	return rec, nil
}

// CreateVehicle registers a new vehicle and assigns an owner (OtherUser)
func CreateVehicle(req tcModel.VehicleRequest, creator userModel.Users) (tcModel.Vehicle, error) {
	db := database.GetDB()

	vehicle := tcModel.Vehicle{
		PlateNumber: req.PlateNumber,
		VehicleType: req.VehicleType,
		Make:        req.Make,
		Model:       req.Model,
		Color:       req.Color,
		Notes:       req.Notes,
		Status:      tcModel.VehicleStatusPending,
	}

	var owner *userModel.OtherUsers
	switch {
	case req.OwnerId != nil && *req.OwnerId != 0:
		var o userModel.OtherUsers
		if err := db.First(&o, *req.OwnerId).Error; err != nil {
			return tcModel.Vehicle{}, exception.HandleDBError(err)
		}
		owner = &o
	case req.OwnerName != "" || req.OwnerContact != "":
		// Registering by name/contact directly (no pre-existing owner_id) —
		// find an existing OtherUsers record by contact, or create one.
		var o userModel.OtherUsers
		found := req.OwnerContact != "" && db.Where("contact = ?", req.OwnerContact).First(&o).Error == nil
		if !found {
			o = userModel.OtherUsers{
				Name:      req.OwnerName,
				Contact:   req.OwnerContact,
				Tag:       string(userModel.TAG_REGULAR),
				CreatorId: creator.ID,
			}
			if err := db.Create(&o).Error; err != nil {
				return tcModel.Vehicle{}, exception.HandleDBError(err)
			}
		}
		owner = &o
	}

	if owner != nil {
		// Every access_control vehicle/pass/badge creation path already
		// checks the blacklist before granting access — this equivalent
		// vehicle-registration path never did, so a blacklisted individual
		// could still be registered as a vehicle owner here.
		if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(owner.Name, owner.Contact); err != nil {
			return tcModel.Vehicle{}, err
		} else if blacklisted {
			return tcModel.Vehicle{}, fmt.Errorf("this individual is on the blacklist and cannot be registered as a vehicle owner")
		}
		vehicle.OwnerId = &owner.ID
		vehicle.Owner = owner
	}
	if err := db.Save(&vehicle).Error; err != nil {
		return tcModel.Vehicle{}, exception.HandleDBError(err)
	}
	vehicle.PopulateOwnerFields()
	return vehicle, nil
}

// GetAllVehicles lists all registered vehicles
func GetAllVehicles() ([]tcModel.Vehicle, error) {
	db := database.GetDB()
	var vehicles []tcModel.Vehicle
	if err := db.Preload(clause.Associations).Order("created_at DESC").Find(&vehicles).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	for i := range vehicles {
		vehicles[i].PopulateOwnerFields()
	}
	return vehicles, nil
}

// UpdateVehicleOwner assigns/updates a vehicle owner
func UpdateVehicleOwner(vehicleId uint, ownerId uint) (tcModel.Vehicle, error) {
	db := database.GetDB()
	var vehicle tcModel.Vehicle
	if err := db.First(&vehicle, vehicleId).Error; err != nil {
		return tcModel.Vehicle{}, exception.HandleDBError(err)
	}
	var owner userModel.OtherUsers
	if err := db.First(&owner, ownerId).Error; err != nil {
		return tcModel.Vehicle{}, exception.HandleDBError(err)
	}
	// CreateVehicle blacklist-checks a new owner; this owner-change path
	// let a clean vehicle be reassigned straight to a blacklisted person,
	// bypassing that check entirely.
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(owner.Name, owner.Contact); err != nil {
		return tcModel.Vehicle{}, err
	} else if blacklisted {
		return tcModel.Vehicle{}, fmt.Errorf("this individual is on the blacklist and cannot be registered as a vehicle owner")
	}
	vehicle.OwnerId = &ownerId
	vehicle.Owner = &owner
	if err := db.Save(&vehicle).Error; err != nil {
		return tcModel.Vehicle{}, exception.HandleDBError(err)
	}
	vehicle.PopulateOwnerFields()
	return vehicle, nil
}

// UpdateVehicleStatus sets a vehicle's clearance status (pending/cleared/blocked).
func UpdateVehicleStatus(vehicleId uint, status string) (tcModel.Vehicle, error) {
	if !tcModel.IsValidVehicleStatus(status) {
		return tcModel.Vehicle{}, errors.New("invalid status: must be one of pending, cleared, blocked")
	}
	db := database.GetDB()
	var vehicle tcModel.Vehicle
	if err := db.First(&vehicle, vehicleId).Error; err != nil {
		return tcModel.Vehicle{}, exception.HandleDBError(err)
	}
	vehicle.Status = status
	if err := db.Save(&vehicle).Error; err != nil {
		return tcModel.Vehicle{}, exception.HandleDBError(err)
	}
	return vehicle, nil
}

// MarkAssignmentExit sets the exit time for an assignment if not already set
func MarkAssignmentExit(id uint, exit *time.Time) (tcModel.ParkingZoneAssignment, error) {
	db := database.GetDB()
	var rec tcModel.ParkingZoneAssignment
	if err := db.Where("id = ?", id).First(&rec).Error; err != nil {
		return tcModel.ParkingZoneAssignment{}, exception.HandleDBError(err)
	}
	if rec.ExitTime != nil {
		return tcModel.ParkingZoneAssignment{}, errors.New("assignment already closed")
	}
	t := time.Now()
	if exit != nil && !exit.IsZero() {
		t = *exit
	}
	rec.ExitTime = &t
	if err := db.Save(&rec).Error; err != nil {
		return tcModel.ParkingZoneAssignment{}, exception.HandleDBError(err)
	}
	// decrement occupancy for the zone
	var zone tcModel.ParkingZone
	if err := db.First(&zone, rec.ZoneID).Error; err == nil {
		if zone.Occupied > 0 {
			_ = db.Model(&zone).UpdateColumn("occupied", zone.Occupied-1).Error
		}
	}
	return rec, nil
}

// GetZoneCapacity returns capacity and current occupancy for a zone
func GetZoneCapacity(zoneId uint) (tcModel.ParkingZone, error) {
	db := database.GetDB()
	var zone tcModel.ParkingZone
	if err := db.First(&zone, zoneId).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	return zone, nil
}

// UpdateZoneCapacity sets a new capacity for a zone (cannot be less than current occupied)
func UpdateZoneCapacity(zoneId uint, capacity int, actor userModel.Users) (tcModel.ParkingZone, error) {
	if err := authorizeZoneManagement(actor); err != nil {
		return tcModel.ParkingZone{}, err
	}
	db := database.GetDB()
	var zone tcModel.ParkingZone
	if err := db.First(&zone, zoneId).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	if capacity < zone.Occupied {
		return tcModel.ParkingZone{}, errors.New("capacity cannot be less than current occupancy")
	}
	zone.Capacity = capacity
	if err := db.Save(&zone).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	return zone, nil
}

// SetZoneOpenClose sets zone open state
func SetZoneOpenClose(zoneId uint, open bool, actor userModel.Users) (tcModel.ParkingZone, error) {
	if err := authorizeZoneManagement(actor); err != nil {
		return tcModel.ParkingZone{}, err
	}
	db := database.GetDB()
	var zone tcModel.ParkingZone
	if err := db.First(&zone, zoneId).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	zone.IsOpen = open
	if err := db.Save(&zone).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	return zone, nil
}

// ==================== ZONE OFFICER ASSIGNMENT ====================

// AssignOfficerToZone rosters a Traffic Unit officer onto a zone - a
// standing assignment the Traffic Team Lead (or Admin) sets independently,
// deliberately NOT tied to the officer's shift check-in (owner decision).
// An officer covers one zone at a time; assigning them to a new zone
// replaces their previous active assignment rather than stacking.
func AssignOfficerToZone(zoneId, officerId uint, assignedBy userModel.Users) (tcModel.ZoneOfficerAssignment, error) {
	if err := authorizeZoneManagement(assignedBy); err != nil {
		return tcModel.ZoneOfficerAssignment{}, err
	}
	db := database.GetDB()
	var zone tcModel.ParkingZone
	if err := db.First(&zone, zoneId).Error; err != nil {
		return tcModel.ZoneOfficerAssignment{}, exception.HandleDBError(err)
	}
	officer, err := userrepo.GetUserById(officerId)
	if err != nil {
		return tcModel.ZoneOfficerAssignment{}, fmt.Errorf("officer not found")
	}
	// GetUserById's Preload(clause.Associations) only loads the Roles slice
	// itself, not the nested Role inside each row, so CallerHasRole below
	// would always see a roleless user - GetRoles() is the one path that
	// populates it correctly (same fix used at every other call site that
	// checks a role fetched via GetUserById rather than the auth middleware).
	if err := officer.GetRoles(); err != nil {
		return tcModel.ZoneOfficerAssignment{}, err
	}
	if !userUsecase.CallerHasRole(officer, userModel.ROLE_TRAFFIC_UNIT) {
		return tcModel.ZoneOfficerAssignment{}, fmt.Errorf("selected user does not hold the Traffic Unit role")
	}

	if err := db.Model(&tcModel.ZoneOfficerAssignment{}).
		Where("officer_id = ? AND is_active = ?", officerId, true).
		Update("is_active", false).Error; err != nil {
		return tcModel.ZoneOfficerAssignment{}, exception.HandleDBError(err)
	}

	assignment := tcModel.ZoneOfficerAssignment{
		ZoneID:     zoneId,
		OfficerID:  officerId,
		AssignedBy: assignedBy.ID,
		IsActive:   true,
		AssignedAt: time.Now(),
	}
	if err := db.Create(&assignment).Error; err != nil {
		return tcModel.ZoneOfficerAssignment{}, exception.HandleDBError(err)
	}

	// This used to just create the roster row and stop - the officer was
	// never told they'd been put on a zone at all, unlike every other roster
	// change in the app (special_role_assignments already notifies "added to
	// a roster"/"removed from a roster" on every add/remove).
	title := "New zone assignment"
	body := fmt.Sprintf("%s %s assigned you to %s.", assignedBy.Firstname, assignedBy.Lastname, zone.Name)
	if _, err := notificationsUsecase.CreateNotification(officerId, notificationsModel.NotifOperationalUpdate, title, body, "parking_zone", &zoneId); err != nil {
		log.Printf("zone assignment %d: notifying officer %d failed: %v", assignment.ID, officerId, err)
	}

	return assignment, nil
}

// RemoveOfficerFromZone un-rosters an officer from a zone (soft delete).
func RemoveOfficerFromZone(zoneId, officerId uint, actor userModel.Users) error {
	if err := authorizeZoneManagement(actor); err != nil {
		return err
	}
	if err := database.GetDB().Model(&tcModel.ZoneOfficerAssignment{}).
		Where("zone_id = ? AND officer_id = ? AND is_active = ?", zoneId, officerId, true).
		Update("is_active", false).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetZoneOfficers lists everyone currently assigned to a zone.
func GetZoneOfficers(zoneId uint) ([]tcModel.ZoneOfficerAssignment, error) {
	var rows []tcModel.ZoneOfficerAssignment
	if err := database.GetDB().Preload(clause.Associations).
		Where("zone_id = ? AND is_active = ?", zoneId, true).
		Find(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return rows, nil
}

// GetMyZoneAssignment returns the logged-in officer's own current zone
// assignment, or nil if they aren't currently assigned to one.
func GetMyZoneAssignment(officerId uint) (*tcModel.ZoneOfficerAssignment, error) {
	var row tcModel.ZoneOfficerAssignment
	err := database.GetDB().Preload(clause.Associations).
		Where("officer_id = ? AND is_active = ?", officerId, true).
		First(&row).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return &row, nil
}

// GetEligibleZoneOfficers lists everyone holding the Traffic Unit role -
// what the Lead picks a zone's officers from. Zones carry no operation id
// (see ParkingZone), so this is system-wide rather than scoped to one
// operation's roster, the same simplification AssignOfficerToZone itself
// uses. Traffic Unit is a roster-granted role (see RosterGrantedRoles), so
// most members hold it only through an active-operation roster row, not a
// permanent user_roles row - both sources have to be combined or the list
// comes back empty for exactly the people a Lead needs to assign.
func GetEligibleZoneOfficers() ([]userModel.Users, error) {
	var ids []uint
	if err := database.GetDB().Model(&userModel.UserRoles{}).
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name = ?", userModel.ROLE_TRAFFIC_UNIT).
		Pluck("user_roles.user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	rosterIds, err := specialRolesUsecase.ActiveRosterUserIdsForRole(string(userModel.ROLE_TRAFFIC_UNIT))
	if err != nil {
		return nil, err
	}
	ids = append(ids, rosterIds...)
	if len(ids) == 0 {
		return []userModel.Users{}, nil
	}
	var users []userModel.Users
	if err := database.GetDB().Where("id IN ?", ids).Find(&users).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return users, nil
}

// RecordVehicleActivity records a vehicle entry or exit
func RecordVehicleActivity(req tcModel.VehicleActivityRequest) (tcModel.VehicleActivity, error) {
	if err := req.Validate(); err != nil {
		return tcModel.VehicleActivity{}, err
	}
	db := database.GetDB()

	// Verify vehicle exists
	var vehicle tcModel.Vehicle
	if err := db.Preload("Owner").First(&vehicle, req.VehicleID).Error; err != nil {
		return tcModel.VehicleActivity{}, errors.New("vehicle not found")
	}

	// For entry: check if vehicle is already inside (has entry without exit),
	// and — same blacklist-recheck rule as everywhere else the app grants
	// physical access — that the vehicle isn't blocked or its owner
	// blacklisted since it was registered.
	if req.ActivityType == "entry" {
		var lastActivity tcModel.VehicleActivity
		if err := db.Where("vehicle_id = ?", req.VehicleID).
			Order("entry_time DESC").
			First(&lastActivity).Error; err == nil {
			if lastActivity.ExitTime == nil {
				return tcModel.VehicleActivity{}, errors.New("vehicle already has an active entry (no exit recorded)")
			}
		}
		if vehicle.Status == tcModel.VehicleStatusBlocked {
			return tcModel.VehicleActivity{}, fmt.Errorf("this vehicle is blocked and cannot be recorded entering")
		}
		if vehicle.Owner != nil {
			if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(vehicle.Owner.Name, vehicle.Owner.Contact); err != nil {
				return tcModel.VehicleActivity{}, err
			} else if blacklisted {
				return tcModel.VehicleActivity{}, fmt.Errorf("this vehicle's owner is on the blacklist and cannot be recorded entering")
			}
		}
	}

	// For exit: find the last entry without exit and close it
	if req.ActivityType == "exit" {
		var lastEntry tcModel.VehicleActivity
		if err := db.Where("vehicle_id = ? AND exit_time IS NULL", req.VehicleID).
			Order("entry_time DESC").
			First(&lastEntry).Error; err != nil {
			return tcModel.VehicleActivity{}, errors.New("no active entry found for this vehicle")
		}
		// Update the existing entry with exit time. Uses its own ExitTime
		// field now — this used to repurpose req.EntryTime (a field named
		// for the opposite event) to backdate an exit, which was confusing
		// and easy for a caller to get wrong.
		now := time.Now()
		if req.ExitTime != nil && !req.ExitTime.IsZero() {
			now = *req.ExitTime
		}
		lastEntry.ExitTime = &now
		if req.Location != "" {
			lastEntry.Location = req.Location
		}
		if req.Notes != "" {
			lastEntry.Notes = req.Notes
		}
		if err := db.Save(&lastEntry).Error; err != nil {
			return tcModel.VehicleActivity{}, exception.HandleDBError(err)
		}
		return lastEntry, nil
	}

	// Create new entry record
	entryTime := time.Now()
	if req.EntryTime != nil && !req.EntryTime.IsZero() {
		entryTime = *req.EntryTime
	}

	activity := tcModel.VehicleActivity{
		VehicleID:    req.VehicleID,
		ActivityType: req.ActivityType,
		EntryTime:    entryTime,
		Location:     req.Location,
		Notes:        req.Notes,
	}

	if err := db.Save(&activity).Error; err != nil {
		return tcModel.VehicleActivity{}, exception.HandleDBError(err)
	}

	// Load vehicle relationship
	if err := db.Preload("Vehicle").First(&activity, activity.ID).Error; err != nil {
		return tcModel.VehicleActivity{}, exception.HandleDBError(err)
	}

	return activity, nil
}

// GetVehicleActivityStatistics returns statistics for a vehicle
func GetVehicleActivityStatistics(vehicleId uint) (tcModel.VehicleActivityStatistics, error) {
	db := database.GetDB()

	// Verify vehicle exists
	var vehicle tcModel.Vehicle
	if err := db.First(&vehicle, vehicleId).Error; err != nil {
		return tcModel.VehicleActivityStatistics{}, errors.New("vehicle not found")
	}

	// Count total entries
	var totalEntries int64
	db.Model(&tcModel.VehicleActivity{}).
		Where("vehicle_id = ? AND activity_type = ?", vehicleId, "entry").
		Count(&totalEntries)

	// Count total exits
	var totalExits int64
	db.Model(&tcModel.VehicleActivity{}).
		Where("vehicle_id = ? AND exit_time IS NOT NULL", vehicleId).
		Count(&totalExits)

	// Check if currently inside (has entry without exit)
	var lastActivity tcModel.VehicleActivity
	currentlyInside := false
	var lastEntryTime *time.Time
	var lastExitTime *time.Time

	if err := db.Where("vehicle_id = ?", vehicleId).
		Order("entry_time DESC").
		First(&lastActivity).Error; err == nil {
		lastEntryTime = &lastActivity.EntryTime
		if lastActivity.ExitTime == nil {
			currentlyInside = true
		} else {
			lastExitTime = lastActivity.ExitTime
		}
	}

	// Get last exit time if vehicle is not currently inside
	if !currentlyInside {
		var lastExit tcModel.VehicleActivity
		if err := db.Where("vehicle_id = ? AND exit_time IS NOT NULL", vehicleId).
			Order("exit_time DESC").
			First(&lastExit).Error; err == nil {
			lastExitTime = lastExit.ExitTime
		}
	}

	return tcModel.VehicleActivityStatistics{
		VehicleID:       vehicleId,
		PlateNumber:     vehicle.PlateNumber,
		TotalEntries:    totalEntries,
		TotalExits:      totalExits,
		CurrentlyInside: currentlyInside,
		LastEntryTime:   lastEntryTime,
		LastExitTime:    lastExitTime,
	}, nil
}

// GetVehicleActivityHistory returns activity history for a vehicle
func GetVehicleActivityHistory(vehicleId uint, limit int) ([]tcModel.VehicleActivity, error) {
	db := database.GetDB()

	// Verify vehicle exists
	var vehicle tcModel.Vehicle
	if err := db.First(&vehicle, vehicleId).Error; err != nil {
		return nil, errors.New("vehicle not found")
	}

	var activities []tcModel.VehicleActivity
	query := db.Where("vehicle_id = ?", vehicleId).
		Order("entry_time DESC").
		Preload("Vehicle")

	if limit > 0 {
		query = query.Limit(limit)
	}

	if err := query.Find(&activities).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return activities, nil
}
