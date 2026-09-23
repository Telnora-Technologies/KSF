package usecase

import (
	"errors"
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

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
func GetAllParkingZones() ([]tcModel.ParkingZone, error) {
	var zones []tcModel.ParkingZone
	db := database.GetDB()
	if err := db.Order("created_at DESC").Find(&zones).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return zones, nil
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
func UpdateZoneCapacity(zoneId uint, capacity int) (tcModel.ParkingZone, error) {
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
func SetZoneOpenClose(zoneId uint, open bool) (tcModel.ParkingZone, error) {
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
