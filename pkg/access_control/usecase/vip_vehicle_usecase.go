package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	acModel "github.com/ksf-service/pkg/access_control/model"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
)

// CreateVIPVehicle creates a new VIP vehicle
func CreateVIPVehicle(req acModel.VIPVehicleRequest, registrar userModel.Users) (acModel.VIPVehicle, error) {
	if err := req.Validate(); err != nil {
		return acModel.VIPVehicle{}, err
	}

	// Nothing in this path previously consulted the blacklist, so a
	// blacklisted individual could still register a vehicle for premises access.
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(req.OwnerName, req.OwnerPhone); err != nil {
		return acModel.VIPVehicle{}, err
	} else if blacklisted {
		return acModel.VIPVehicle{}, fmt.Errorf("this individual is on the blacklist and cannot register a vehicle")
	}

	db := database.GetDB()

	// Check if plate number already exists
	var existing acModel.VIPVehicle
	if err := db.Where("plate_number = ?", req.PlateNumber).First(&existing).Error; err == nil {
		return acModel.VIPVehicle{}, fmt.Errorf("vehicle with plate number %s already exists", req.PlateNumber)
	}

	// Set default VIP level if not provided
	vipLevel := req.VIPLevel
	if vipLevel == "" {
		vipLevel = "standard"
	}

	// A7c: the photo used to upload in a background goroutine, only ever
	// logged on failure - the caller always got back "registered" even when
	// the photo never made it to S3, leaving a VIP vehicle with no photo (or
	// stuck holding the raw, un-uploaded data) and nobody ever told.
	// Uploading here, before the save, means a failure is a real error the
	// caller sees immediately instead of a silent gap.
	photo := req.Photo
	if photo != "" {
		data, contentType, err := misc.ParseBase64Image(photo)
		if err != nil {
			return acModel.VIPVehicle{}, fmt.Errorf("could not read the photo: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "vip_vehicles/",
		})
		if err != nil {
			return acModel.VIPVehicle{}, fmt.Errorf("photo could not be attached: %w", err)
		}
		photo = link
	}

	vehicle := acModel.VIPVehicle{
		VipMemberId:      req.VipMemberId,
		PlateNumber:      req.PlateNumber,
		VehicleType:      req.VehicleType,
		VehicleMake:      req.VehicleMake,
		VehicleModel:     req.VehicleModel,
		VehicleColor:     req.VehicleColor,
		VehicleYear:      req.VehicleYear,
		OwnerName:        req.OwnerName,
		OwnerPhone:       req.OwnerPhone,
		OwnerEmail:       req.OwnerEmail,
		OwnerAddress:     req.OwnerAddress,
		OwnerTitle:       req.OwnerTitle,
		OwnerAffiliation: req.OwnerAffiliation,
		DriverName:       req.DriverName,
		DriverPhone:      req.DriverPhone,
		VIPLevel:         vipLevel,
		AccessAreas:      req.AccessAreas,
		ParkingSlot:      req.ParkingSlot,
		IsMotorcade:      req.IsMotorcade,
		MotorcadeID:      req.MotorcadeID,
		Status:           "active",
		ExpiresAt:        req.ExpiresAt,
		Photo:            photo,
		Notes:            req.Notes,
		Tags:             req.Tags,
		RegisteredById:   registrar.ID,
	}

	// Save vehicle first to get ID
	if err := db.Save(&vehicle).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// Generate vehicle code
	vehicle.GenerateVehicleCode()
	if err := db.Save(&vehicle).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// Create registration activity
	activity := acModel.VIPVehicleActivity{
		VehicleID:     vehicle.ID,
		ActivityType:  acModel.VEHICLE_ACTIVITY_REGISTERED,
		PerformedById: registrar.ID,
		Notes:         fmt.Sprintf("Vehicle registered: %s", vehicle.PlateNumber),
	}
	db.Save(&activity)

	// Load relationships
	if err := db.Preload("RegisteredBy").First(&vehicle, vehicle.ID).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// Log the action
	userrepo.UpdateAuditLog(registrar, "create_vip_vehicle",
		fmt.Sprintf("Registered VIP vehicle %s (%s) for %s", vehicle.PlateNumber, vehicle.VehicleCode, vehicle.OwnerName))

	return vehicle, nil
}

// GetAllVIPVehicles retrieves all VIP vehicles
func GetAllVIPVehicles(status string) ([]acModel.VIPVehicle, error) {
	db := database.GetDB()
	var vehicles []acModel.VIPVehicle

	query := db.Preload("RegisteredBy").Order("created_at DESC")

	if status != "" {
		query = query.Where("status = ?", status)
	}

	if err := query.Find(&vehicles).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return vehicles, nil
}

// GetVIPVehicleByID retrieves a VIP vehicle by ID
func GetVIPVehicleByID(id uint) (acModel.VIPVehicle, error) {
	db := database.GetDB()
	var vehicle acModel.VIPVehicle

	if err := db.Preload("RegisteredBy").First(&vehicle, id).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	return vehicle, nil
}

// GetVIPVehicleByVipMemberID retrieves the vehicle linked to a VIP directory
// entry, if one was registered together with them through the merged VIP
// form. Not every VIP has a vehicle, so a real "not found" here is an
// expected, ordinary outcome for the caller to handle quietly, not an error.
func GetVIPVehicleByVipMemberID(memberId uint) (acModel.VIPVehicle, error) {
	db := database.GetDB()
	var vehicle acModel.VIPVehicle

	if err := db.Preload("RegisteredBy").Where("vip_member_id = ?", memberId).First(&vehicle).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	return vehicle, nil
}

// GetVIPVehicleByPlate retrieves a VIP vehicle by plate number
func GetVIPVehicleByPlate(plateNumber string) (acModel.VIPVehicle, error) {
	db := database.GetDB()
	var vehicle acModel.VIPVehicle

	if err := db.Preload("RegisteredBy").Where("plate_number = ?", plateNumber).First(&vehicle).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	return vehicle, nil
}

// GetVehiclesOnPremises retrieves all vehicles currently on premises
func GetVehiclesOnPremises() ([]acModel.VIPVehicle, error) {
	db := database.GetDB()
	var vehicles []acModel.VIPVehicle

	if err := db.Preload("RegisteredBy").
		Where("is_on_premises = ?", true).
		Order("last_entry_time DESC").
		Find(&vehicles).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return vehicles, nil
}

// UpdateVIPVehicle updates an existing VIP vehicle
func UpdateVIPVehicle(id uint, req acModel.VIPVehicleRequest, updater userModel.Users) (acModel.VIPVehicle, error) {
	db := database.GetDB()

	var vehicle acModel.VIPVehicle
	if err := db.First(&vehicle, id).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// Check if plate number is being changed and if it conflicts
	if req.PlateNumber != vehicle.PlateNumber {
		var existing acModel.VIPVehicle
		if err := db.Where("plate_number = ? AND id != ?", req.PlateNumber, id).First(&existing).Error; err == nil {
			return acModel.VIPVehicle{}, fmt.Errorf("vehicle with plate number %s already exists", req.PlateNumber)
		}
	}

	// CreateVIPVehicle blacklist-checks the owner at registration; this
	// edit path never re-checked, so a vehicle's owner could be changed to
	// a blacklisted name/phone with no gate at all.
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(req.OwnerName, req.OwnerPhone); err != nil {
		return acModel.VIPVehicle{}, err
	} else if blacklisted {
		return acModel.VIPVehicle{}, fmt.Errorf("this individual is on the blacklist and cannot own a VIP vehicle")
	}

	// Update fields
	vehicle.VipMemberId = req.VipMemberId
	vehicle.PlateNumber = req.PlateNumber
	vehicle.VehicleType = req.VehicleType
	vehicle.VehicleMake = req.VehicleMake
	vehicle.VehicleModel = req.VehicleModel
	vehicle.VehicleColor = req.VehicleColor
	vehicle.VehicleYear = req.VehicleYear
	vehicle.OwnerName = req.OwnerName
	vehicle.OwnerPhone = req.OwnerPhone
	vehicle.OwnerEmail = req.OwnerEmail
	vehicle.OwnerAddress = req.OwnerAddress
	vehicle.OwnerTitle = req.OwnerTitle
	vehicle.OwnerAffiliation = req.OwnerAffiliation
	vehicle.DriverName = req.DriverName
	vehicle.DriverPhone = req.DriverPhone
	if req.VIPLevel != "" {
		vehicle.VIPLevel = req.VIPLevel
	}
	vehicle.AccessAreas = req.AccessAreas
	vehicle.ParkingSlot = req.ParkingSlot
	vehicle.IsMotorcade = req.IsMotorcade
	vehicle.MotorcadeID = req.MotorcadeID
	vehicle.ExpiresAt = req.ExpiresAt
	vehicle.Notes = req.Notes
	vehicle.Tags = req.Tags

	// A7c: same fix as CreateVIPVehicle above - upload synchronously, before
	// the save, so a failure is a real error instead of a silent gap.
	if req.Photo != "" && req.Photo != vehicle.Photo {
		data, contentType, err := misc.ParseBase64Image(req.Photo)
		if err != nil {
			return acModel.VIPVehicle{}, fmt.Errorf("could not read the photo: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "vip_vehicles/",
		})
		if err != nil {
			return acModel.VIPVehicle{}, fmt.Errorf("photo could not be attached: %w", err)
		}
		vehicle.Photo = link
	}

	if err := db.Save(&vehicle).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// Create update activity
	activity := acModel.VIPVehicleActivity{
		VehicleID:     vehicle.ID,
		ActivityType:  acModel.VEHICLE_ACTIVITY_UPDATED,
		PerformedById: updater.ID,
		Notes:         "Vehicle information updated",
	}
	db.Save(&activity)

	// Load relationships
	if err := db.Preload("RegisteredBy").First(&vehicle, vehicle.ID).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(updater, "update_vip_vehicle",
		fmt.Sprintf("Updated VIP vehicle %s for %s", vehicle.PlateNumber, vehicle.OwnerName))

	return vehicle, nil
}

// MarkVehicleEntry marks a VIP vehicle as arrived/entered
func MarkVehicleEntry(vehicleID uint, req acModel.MarkEntryRequest, recorder userModel.Users) (acModel.VIPVehicleActivity, error) {
	db := database.GetDB()

	var vehicle acModel.VIPVehicle
	if err := db.First(&vehicle, vehicleID).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	if vehicle.Status == "blacklisted" {
		return acModel.VIPVehicleActivity{}, fmt.Errorf("this vehicle is blocked and cannot be granted entry")
	}

	// Status is only ever set to "blacklisted" by BlockVIPVehicle — it does
	// not get synced if the owner is later added to the blacklist by name/
	// contact through a separate path. Every other create/edit/unblock path
	// on this model live-checks the blacklist directly; entry (the actual
	// moment of physical access) previously didn't, so a VIP vehicle whose
	// owner was blacklisted after registration could still be waved through.
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(vehicle.OwnerName, vehicle.OwnerPhone); err != nil {
		return acModel.VIPVehicleActivity{}, err
	} else if blacklisted {
		return acModel.VIPVehicleActivity{}, fmt.Errorf("this vehicle's owner is on the blacklist and cannot be granted entry")
	}

	// Update vehicle status
	now := time.Now()
	vehicle.IsOnPremises = true
	vehicle.LastEntryTime = &now
	vehicle.EntryGate = req.Gate

	if err := db.Save(&vehicle).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	// Create entry activity
	activity := acModel.VIPVehicleActivity{
		VehicleID:     vehicleID,
		ActivityType:  acModel.VEHICLE_ACTIVITY_ENTRY,
		Gate:          req.Gate,
		PerformedById: recorder.ID,
		Notes:         req.Notes,
		Location:      req.Location,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Vehicle").Preload("Vehicle.RegisteredBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(recorder, "mark_vehicle_entry",
		fmt.Sprintf("Marked VIP vehicle %s entry at gate %s", vehicle.PlateNumber, req.Gate))

	return activity, nil
}

// MarkVehicleExit marks a VIP vehicle as exited
func MarkVehicleExit(vehicleID uint, req acModel.MarkExitRequest, recorder userModel.Users) (acModel.VIPVehicleActivity, error) {
	db := database.GetDB()

	var vehicle acModel.VIPVehicle
	if err := db.First(&vehicle, vehicleID).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	// Update vehicle status
	now := time.Now()
	vehicle.IsOnPremises = false
	vehicle.LastExitTime = &now
	vehicle.ExitGate = req.Gate

	if err := db.Save(&vehicle).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	// Create exit activity
	activity := acModel.VIPVehicleActivity{
		VehicleID:     vehicleID,
		ActivityType:  acModel.VEHICLE_ACTIVITY_EXIT,
		Gate:          req.Gate,
		PerformedById: recorder.ID,
		Notes:         req.Notes,
		Location:      req.Location,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Vehicle").Preload("Vehicle.RegisteredBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.VIPVehicleActivity{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(recorder, "mark_vehicle_exit",
		fmt.Sprintf("Marked VIP vehicle %s exit at gate %s", vehicle.PlateNumber, req.Gate))

	return activity, nil
}

// BlockVIPVehicle blocks/blacklists a VIP vehicle
func BlockVIPVehicle(id uint, blocker userModel.Users, reason string) (acModel.VIPVehicle, error) {
	db := database.GetDB()

	var vehicle acModel.VIPVehicle
	if err := db.First(&vehicle, id).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	vehicle.Status = "blacklisted"
	if reason != "" {
		vehicle.Notes = fmt.Sprintf("%s [Blocked: %s]", vehicle.Notes, reason)
	}

	if err := db.Save(&vehicle).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// Create block activity
	activity := acModel.VIPVehicleActivity{
		VehicleID:     vehicle.ID,
		ActivityType:  acModel.VEHICLE_ACTIVITY_BLOCKED,
		PerformedById: blocker.ID,
		Notes:         reason,
	}
	db.Save(&activity)

	// Load relationships
	if err := db.Preload("RegisteredBy").First(&vehicle, vehicle.ID).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(blocker, "block_vip_vehicle",
		fmt.Sprintf("Blocked VIP vehicle %s. Reason: %s", vehicle.PlateNumber, reason))

	notifyAccessControlTeam(blocker, vehicle.ID, "Vehicle blocked",
		fmt.Sprintf("%s %s blocked vehicle %s. Reason: %s", blocker.Firstname, blocker.Lastname, vehicle.PlateNumber, reason))

	return vehicle, nil
}

// UnblockVIPVehicle unblocks a VIP vehicle
func UnblockVIPVehicle(id uint, unblocker userModel.Users) (acModel.VIPVehicle, error) {
	db := database.GetDB()

	var vehicle acModel.VIPVehicle
	if err := db.First(&vehicle, id).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// A vehicle blocked because its owner was later blacklisted could be
	// unblocked with no recheck at all — same fix already applied to
	// ActivateEntryBadge, since unblocking is how a previously-cut-off
	// owner's vehicle gets its access back.
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(vehicle.OwnerName, vehicle.OwnerPhone); err != nil {
		return acModel.VIPVehicle{}, err
	} else if blacklisted {
		return acModel.VIPVehicle{}, fmt.Errorf("this vehicle's owner is on the blacklist and cannot be unblocked")
	}

	vehicle.Status = "active"

	if err := db.Save(&vehicle).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	// Create unblock activity
	activity := acModel.VIPVehicleActivity{
		VehicleID:     vehicle.ID,
		ActivityType:  acModel.VEHICLE_ACTIVITY_UNBLOCKED,
		PerformedById: unblocker.ID,
		Notes:         "Vehicle unblocked",
	}
	db.Save(&activity)

	// Load relationships
	if err := db.Preload("RegisteredBy").First(&vehicle, vehicle.ID).Error; err != nil {
		return acModel.VIPVehicle{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(unblocker, "unblock_vip_vehicle",
		fmt.Sprintf("Unblocked VIP vehicle %s", vehicle.PlateNumber))

	return vehicle, nil
}

// GetVehicleActivities retrieves activity history for a vehicle
func GetVehicleActivities(vehicleID uint) ([]acModel.VIPVehicleActivity, error) {
	db := database.GetDB()
	var activities []acModel.VIPVehicleActivity

	if err := db.Preload("Vehicle").Preload("PerformedBy").
		Where("vehicle_id = ?", vehicleID).
		Order("created_at DESC").
		Find(&activities).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return activities, nil
}

// DeleteVIPVehicle soft deletes a VIP vehicle (sets status to inactive)
func DeleteVIPVehicle(id uint, deleter userModel.Users) error {
	db := database.GetDB()

	var vehicle acModel.VIPVehicle
	if err := db.First(&vehicle, id).Error; err != nil {
		return exception.HandleDBError(err)
	}

	vehicle.Status = "inactive"
	if err := db.Save(&vehicle).Error; err != nil {
		return exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(deleter, "delete_vip_vehicle",
		fmt.Sprintf("Deactivated VIP vehicle %s", vehicle.PlateNumber))

	return nil
}

// SearchVIPVehicles searches vehicles by plate number, owner name, or tags
func SearchVIPVehicles(query string) ([]acModel.VIPVehicle, error) {
	db := database.GetDB()
	var vehicles []acModel.VIPVehicle

	searchPattern := "%" + query + "%"
	if err := db.Preload("RegisteredBy").
		Where("plate_number LIKE ? OR owner_name LIKE ? OR tags LIKE ? OR vehicle_code LIKE ?",
			searchPattern, searchPattern, searchPattern, searchPattern).
		Where("status != ?", "inactive").
		Order("created_at DESC").
		Find(&vehicles).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return vehicles, nil
}
