package usecase

import (
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	acModel "github.com/ksf-service/pkg/access_control/model"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"github.com/ksf-service/utils/safego"
)

// CreateVIPPass creates a new VIP pass
func CreateVIPPass(req acModel.VIPPassRequest, issuer userModel.Users) (acModel.VIPPass, error) {
	if err := req.Validate(); err != nil {
		return acModel.VIPPass{}, err
	}

	// Nothing in this path previously consulted the blacklist, so a
	// blacklisted individual could still be issued a valid VIP pass.
	applicantName := strings.TrimSpace(strings.Join([]string{req.FirstName, req.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(applicantName, req.ContactNumber); err != nil {
		return acModel.VIPPass{}, err
	} else if blacklisted {
		return acModel.VIPPass{}, fmt.Errorf("this individual is on the blacklist and cannot be issued a VIP pass")
	}

	db := database.GetDB()

	// Create VIP pass with photo (will upload to S3 in goroutine)
	vipPass := acModel.VIPPass{
		Prefix:                       req.Prefix,
		FirstName:                    req.FirstName,
		MiddleName:                   req.MiddleName,
		LastName:                     req.LastName,
		Aliases:                      req.Aliases,
		Suffix:                       req.Suffix,
		PhoneNumber:                  req.ContactNumber,
		Email:                        req.Email,
		Address:                      req.Address,
		StateOfOrigin:                req.StateOfOrigin,
		LGA:                          req.LGA,
		Gender:                       req.Gender,
		MaritalStatus:                req.MaritalStatus,
		HasChildren:                  req.HasChildren,
		NumberOfChildren:             req.NumberOfChildren,
		MembershipStatus:             req.MembershipStatus,
		YearJoined:                   req.YearJoined,
		DepartmentUnitAffiliation:    req.DepartmentUnitAffiliation,
		HospitalityNeeds:             req.HospitalityNeeds,
		PersonalAssistantName:        req.PersonalAssistantName,
		PersonalAssistantNumber:      req.PersonalAssistantNumber,
		PersonalAssistantAddress:     req.PersonalAssistantAddress,
		EmergencyContactName:         req.EmergencyContactName,
		EmergencyContactRelationship: req.EmergencyContactRelationship,
		EmergencyContactNumber:       req.EmergencyContactNumber,
		ParkingPrivileges:            req.ParkingPrivileges,
		PrivilegedSeatingPosition:    req.PrivilegedSeatingPosition,
		Motorcade:                    req.Motorcade,
		NumberOfCarsInMotorcade:      req.NumberOfCarsInMotorcade,
		PlateNumberOfPriorityCar:     req.PlateNumberOfPriorityCar,
		AccessLevel:                  "VIP",     // Always VIP
		Photo:                        req.Photo, // Store base64 temporarily
		Status:                       "active",
		ExpiresAt:                    req.ExpiresAt,
		IssuedById:                   issuer.ID,
		Notes:                        req.Notes,
		AllowedAreas:                 req.AllowedAreas,
	}

	// Save pass first to get ID for pass number generation
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Generate pass number
	vipPass.GeneratePassNumber()
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Upload photo to S3 in goroutine. Closes over just the ID, not the
	// shared vipPass struct — the caller re-reads vipPass via First() a few
	// lines below, concurrently with whatever this goroutine does to the
	// same variable, which is a real data race under -race.
	photo := req.Photo
	vipPassID := vipPass.ID
	go func() {
		defer safego.Recover("usecase.CreateVIPPass")

		data, contentType, err := misc.ParseBase64Image(photo)
		if err != nil {
			log.Println("Error parsing base64 image for VIP pass:", err)
			return
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "vip_passes/",
		})
		if err != nil {
			log.Println("Error uploading VIP pass image to S3:", err)
			return
		}
		log.Println("VIP pass image uploaded successfully:", link)

		var dbPass acModel.VIPPass
		if err := db.First(&dbPass, vipPassID).Error; err != nil {
			log.Println("Error loading VIP pass before saving photo:", err)
			return
		}
		dbPass.Photo = link
		if err := db.Save(&dbPass).Error; err != nil {
			log.Println("Error saving VIP pass photo URL:", err)
		}
	}()

	// Load relationships
	if err := db.Preload("IssuedBy").First(&vipPass, vipPass.ID).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Compute full name for logging
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))

	// Log the action
	userrepo.UpdateAuditLog(issuer, "create_vip_pass",
		fmt.Sprintf("Created VIP pass for %s (Pass: %s)", fullName, vipPass.PassNumber))

	return vipPass, nil
}

// GetAllVIPPasses retrieves all VIP passes
func GetAllVIPPasses(status string) ([]acModel.VIPPass, error) {
	db := database.GetDB()
	var passes []acModel.VIPPass

	query := db.Preload("IssuedBy").Order("created_at DESC")

	if status != "" {
		query = query.Where("status = ?", status)
	}

	if err := query.Find(&passes).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return passes, nil
}

// GetVIPPassByID retrieves a VIP pass by ID
func GetVIPPassByID(id uint) (acModel.VIPPass, error) {
	db := database.GetDB()
	var vipPass acModel.VIPPass

	if err := db.Preload("IssuedBy").First(&vipPass, id).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	return vipPass, nil
}

// GetVIPPassByPassNumber retrieves a VIP pass by pass number
func GetVIPPassByPassNumber(passNumber string) (acModel.VIPPass, error) {
	db := database.GetDB()
	var vipPass acModel.VIPPass

	if err := db.Preload("IssuedBy").Where("pass_number = ?", passNumber).First(&vipPass).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	return vipPass, nil
}

// UpdateVIPPass updates an existing VIP pass
func UpdateVIPPass(id uint, req acModel.VIPPassRequest, updater userModel.Users) (acModel.VIPPass, error) {
	db := database.GetDB()

	var vipPass acModel.VIPPass
	if err := db.First(&vipPass, id).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// CreateVIPPass blacklist-checks the applicant; this edit path never
	// re-checked, so a pass holder's identity could be edited to match a
	// blacklisted name/phone with no gate at all.
	updatedName := strings.TrimSpace(strings.Join([]string{req.FirstName, req.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(updatedName, req.ContactNumber); err != nil {
		return acModel.VIPPass{}, err
	} else if blacklisted {
		return acModel.VIPPass{}, fmt.Errorf("this individual is on the blacklist and cannot hold a VIP pass")
	}

	// Update fields
	vipPass.Prefix = req.Prefix
	vipPass.FirstName = req.FirstName
	vipPass.MiddleName = req.MiddleName
	vipPass.LastName = req.LastName
	vipPass.Aliases = req.Aliases
	vipPass.Suffix = req.Suffix
	vipPass.PhoneNumber = req.ContactNumber
	vipPass.Email = req.Email
	vipPass.Address = req.Address
	vipPass.StateOfOrigin = req.StateOfOrigin
	vipPass.LGA = req.LGA
	vipPass.Gender = req.Gender
	vipPass.MaritalStatus = req.MaritalStatus
	vipPass.HasChildren = req.HasChildren
	vipPass.NumberOfChildren = req.NumberOfChildren
	vipPass.MembershipStatus = req.MembershipStatus
	vipPass.YearJoined = req.YearJoined
	vipPass.DepartmentUnitAffiliation = req.DepartmentUnitAffiliation
	vipPass.HospitalityNeeds = req.HospitalityNeeds
	vipPass.PersonalAssistantName = req.PersonalAssistantName
	vipPass.PersonalAssistantNumber = req.PersonalAssistantNumber
	vipPass.PersonalAssistantAddress = req.PersonalAssistantAddress
	vipPass.EmergencyContactName = req.EmergencyContactName
	vipPass.EmergencyContactRelationship = req.EmergencyContactRelationship
	vipPass.EmergencyContactNumber = req.EmergencyContactNumber
	vipPass.ParkingPrivileges = req.ParkingPrivileges
	vipPass.PrivilegedSeatingPosition = req.PrivilegedSeatingPosition
	vipPass.Motorcade = req.Motorcade
	vipPass.NumberOfCarsInMotorcade = req.NumberOfCarsInMotorcade
	vipPass.PlateNumberOfPriorityCar = req.PlateNumberOfPriorityCar
	vipPass.AccessLevel = "VIP" // Always VIP
	vipPass.ExpiresAt = req.ExpiresAt
	vipPass.Notes = req.Notes
	vipPass.AllowedAreas = req.AllowedAreas

	// Update photo if provided. Closes over just the ID, not the shared
	// vipPass struct — the caller does its own db.Save(&vipPass) a few
	// lines below, concurrently with whatever this goroutine does to the
	// same variable, which is a real data race under -race.
	if req.Photo != "" && req.Photo != vipPass.Photo {
		vipPass.Photo = req.Photo
		photo := req.Photo
		vipPassID := vipPass.ID
		go func() {
			defer safego.Recover("usecase.UpdateVIPPass")

			data, contentType, err := misc.ParseBase64Image(photo)
			if err != nil {
				log.Println("Error parsing base64 image for VIP pass update:", err)
				return
			}
			link, err := misc.UploadItemToS3(data, contentType, map[string]string{
				"path_prefix": "vip_passes/",
			})
			if err != nil {
				log.Println("Error uploading VIP pass image to S3:", err)
				return
			}

			var dbPass acModel.VIPPass
			if err := db.First(&dbPass, vipPassID).Error; err != nil {
				log.Println("Error loading VIP pass before saving photo:", err)
				return
			}
			dbPass.Photo = link
			if err := db.Save(&dbPass).Error; err != nil {
				log.Println("Error saving VIP pass photo URL:", err)
			}
		}()
	}

	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&vipPass, vipPass.ID).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))

	// Log the action
	userrepo.UpdateAuditLog(updater, "update_vip_pass",
		fmt.Sprintf("Updated VIP pass %s for %s", vipPass.PassNumber, fullName))

	return vipPass, nil
}

// RevokeVIPPass revokes a VIP pass (sets status to revoked)
func RevokeVIPPass(id uint, revoker userModel.Users) (acModel.VIPPass, error) {
	db := database.GetDB()

	var vipPass acModel.VIPPass
	if err := db.First(&vipPass, id).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	vipPass.Status = "revoked"
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&vipPass, vipPass.ID).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))
	userrepo.UpdateAuditLog(revoker, "revoke_vip_pass",
		fmt.Sprintf("Revoked VIP pass %s for %s", vipPass.PassNumber, fullName))

	return vipPass, nil
}

// ActivateVIPPass reactivates a revoked or expired VIP pass
func ActivateVIPPass(id uint, activator userModel.Users) (acModel.VIPPass, error) {
	db := database.GetDB()

	var vipPass acModel.VIPPass
	if err := db.First(&vipPass, id).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// A pass revoked because its holder was later blacklisted could be
	// reactivated with no recheck at all — same fix already applied to
	// ActivateEntryBadge, since reactivation is how a previously-cut-off
	// person gets their access back.
	reactivatedName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(reactivatedName, vipPass.PhoneNumber); err != nil {
		return acModel.VIPPass{}, err
	} else if blacklisted {
		return acModel.VIPPass{}, fmt.Errorf("this individual is on the blacklist and cannot be reactivated")
	}

	vipPass.Status = "active"
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&vipPass, vipPass.ID).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))
	userrepo.UpdateAuditLog(activator, "activate_vip_pass",
		fmt.Sprintf("Activated VIP pass %s for %s", vipPass.PassNumber, fullName))

	return vipPass, nil
}

// SuspendVIPPass suspends a VIP pass temporarily
func SuspendVIPPass(id uint, suspender userModel.Users, reason string) (acModel.VIPPass, error) {
	db := database.GetDB()

	var vipPass acModel.VIPPass
	if err := db.First(&vipPass, id).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	vipPass.Status = "suspended"
	if reason != "" {
		vipPass.Notes = fmt.Sprintf("%s [Suspended: %s]", vipPass.Notes, reason)
	}
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&vipPass, vipPass.ID).Error; err != nil {
		return acModel.VIPPass{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))
	userrepo.UpdateAuditLog(suspender, "suspend_vip_pass",
		fmt.Sprintf("Suspended VIP pass %s for %s. Reason: %s", vipPass.PassNumber, fullName, reason))

	return vipPass, nil
}

// GetExpiredVIPPasses returns all expired VIP passes
func GetExpiredVIPPasses() ([]acModel.VIPPass, error) {
	db := database.GetDB()
	var passes []acModel.VIPPass

	// Only sweep passes that are currently "active" and lapsed — matching
	// GetExpiredBadges. Without the status filter, this also matched
	// revoked/suspended passes whose ExpiresAt happened to be in the past,
	// and unconditionally overwrote their status to "expired," erasing the
	// actual revocation/suspension reason on the next routine read.
	now := time.Now()
	if err := db.Preload("IssuedBy").
		Where("expires_at IS NOT NULL AND expires_at < ? AND status = ?", now, "active").
		Order("expires_at DESC").
		Find(&passes).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	// Update status to expired
	for i := range passes {
		passes[i].Status = "expired"
		db.Save(&passes[i])
	}

	return passes, nil
}

// GetVIPPassesByAccessLevel retrieves all active VIP passes (all VIP passes have the same access level)
func GetVIPPassesByAccessLevel() ([]acModel.VIPPass, error) {
	db := database.GetDB()
	var passes []acModel.VIPPass

	if err := db.Preload("IssuedBy").
		Where("status = ?", "active").
		Order("created_at DESC").
		Find(&passes).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return passes, nil
}

// ReportVIPPassLost reports a VIP pass as lost
func ReportVIPPassLost(passID uint, reporter userModel.Users, notes string) (acModel.VIPPassActivity, error) {
	db := database.GetDB()

	// Verify pass exists
	var vipPass acModel.VIPPass
	if err := db.First(&vipPass, passID).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Update pass status to inactive and mark as lost
	vipPass.Status = "inactive"
	vipPass.IsLost = true
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Create activity record
	activity := acModel.VIPPassActivity{
		PassID:        passID,
		ActivityType:  acModel.PASS_ACTIVITY_TYPE_REPORTED_LOST,
		PerformedById: reporter.ID,
		Notes:         notes,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Pass").Preload("Pass.IssuedBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))
	userrepo.UpdateAuditLog(reporter, "report_vip_pass_lost",
		fmt.Sprintf("Reported VIP pass %s as lost for %s", vipPass.PassNumber, fullName))

	return activity, nil
}

// ReprintVIPPass records a VIP pass reprint
func ReprintVIPPass(passID uint, reprinter userModel.Users, notes string) (acModel.VIPPassActivity, error) {
	db := database.GetDB()

	// Verify pass exists
	var vipPass acModel.VIPPass
	if err := db.First(&vipPass, passID).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Update pass print status to reprinted
	vipPass.PrintStatus = "reprinted"
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Create activity record
	activity := acModel.VIPPassActivity{
		PassID:        passID,
		ActivityType:  acModel.PASS_ACTIVITY_TYPE_REPRINTED,
		PerformedById: reprinter.ID,
		Notes:         notes,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Pass").Preload("Pass.IssuedBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))
	userrepo.UpdateAuditLog(reprinter, "reprint_vip_pass",
		fmt.Sprintf("Reprinted VIP pass %s for %s", vipPass.PassNumber, fullName))

	return activity, nil
}

// MarkVIPPassPrinted records that a VIP pass was printed
func MarkVIPPassPrinted(passID uint, printer userModel.Users, notes string) (acModel.VIPPassActivity, error) {
	db := database.GetDB()

	// Verify pass exists
	var vipPass acModel.VIPPass
	if err := db.First(&vipPass, passID).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Update pass print status
	vipPass.PrintStatus = "printed"
	if err := db.Save(&vipPass).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Create activity record
	activity := acModel.VIPPassActivity{
		PassID:        passID,
		ActivityType:  acModel.PASS_ACTIVITY_TYPE_PASS_PRINTED,
		PerformedById: printer.ID,
		Notes:         notes,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Pass").Preload("Pass.IssuedBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.VIPPassActivity{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", vipPass.Prefix, vipPass.FirstName, vipPass.MiddleName, vipPass.LastName, vipPass.Suffix))
	userrepo.UpdateAuditLog(printer, "mark_vip_pass_printed",
		fmt.Sprintf("Marked VIP pass %s as printed for %s", vipPass.PassNumber, fullName))

	return activity, nil
}
