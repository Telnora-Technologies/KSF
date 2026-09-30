package usecase

import (
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	acModel "github.com/ksf-service/pkg/access_control/model"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
)

// notifyAccessControlTeam tells the reporter's Access Control teammates
// about a security-relevant event - a lost badge, lost pass, or blocked
// vehicle used to just write an activity record and stop, so nobody on the
// team knew to watch for it at a checkpoint unless they happened to open
// that exact record later. Ordinary VIP check-in/vehicle-log activity is
// left as plain record-keeping, same as before - this is only for the
// events someone should actually act on.
func notifyAccessControlTeam(reporter userModel.Users, refID uint, title, body string) {
	teammates, err := specialRolesUsecase.GetTeammateUserIds(reporter.ID)
	if err != nil {
		log.Printf("access control notify: looking up teammates for %d failed: %v", reporter.ID, err)
		return
	}
	for _, id := range teammates {
		if _, err := notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate, title, body, "access_control_alert", &refID); err != nil {
			log.Printf("access control notify: notifying user %d failed: %v", id, err)
		}
	}
}

// CreateEntryBadge creates a new entry badge
func CreateEntryBadge(req acModel.EntryBadgeRequest, issuer userModel.Users) (acModel.EntryBadge, error) {
	if err := req.Validate(); err != nil {
		return acModel.EntryBadge{}, err
	}

	// Nothing in this path previously consulted the blacklist, so a
	// blacklisted individual could still be issued a valid entry badge.
	applicantName := strings.TrimSpace(strings.Join([]string{req.FirstName, req.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(applicantName, req.ContactNumber); err != nil {
		return acModel.EntryBadge{}, err
	} else if blacklisted {
		return acModel.EntryBadge{}, fmt.Errorf("this individual is on the blacklist and cannot be issued a badge")
	}

	db := database.GetDB()

	// A7c: the photo used to upload in a background goroutine, only ever
	// logged on failure - the caller always got back "created" even when the
	// photo never made it to S3 (and the badge briefly held the raw,
	// un-uploaded data in the meantime). Uploading here, before the save,
	// means a failure is a real error the caller sees immediately.
	photo := req.Photo
	if photo != "" {
		data, contentType, err := misc.ParseBase64Image(photo)
		if err != nil {
			return acModel.EntryBadge{}, fmt.Errorf("could not read the photo: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "entry_badges/",
		})
		if err != nil {
			return acModel.EntryBadge{}, fmt.Errorf("photo could not be attached: %w", err)
		}
		photo = link
	}

	badge := acModel.EntryBadge{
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
		AccessType:                   acModel.AccessType(req.AccessType),
		Photo:                        photo,
		Status:                       "active",
		ExpiresAt:                    req.ExpiresAt,
		IssuedById:                   issuer.ID,
		Notes:                        req.Notes,
	}

	// Save badge first to get ID for badge number generation
	if err := db.Save(&badge).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// Generate badge number
	badge.GenerateBadgeNumber()
	if err := db.Save(&badge).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&badge, badge.ID).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", badge.Prefix, badge.FirstName, badge.MiddleName, badge.LastName, badge.Suffix))

	// Log the action
	userrepo.UpdateAuditLog(issuer, "create_entry_badge",
		fmt.Sprintf("Created entry badge for %s (Badge: %s)", fullName, badge.BadgeNumber))

	return badge, nil
}

// GetAllEntryBadges retrieves all entry badges
func GetAllEntryBadges(status string) ([]acModel.EntryBadge, error) {
	db := database.GetDB()
	var badges []acModel.EntryBadge

	query := db.Preload("IssuedBy").Order("created_at DESC")

	if status != "" {
		query = query.Where("status = ?", status)
	}

	if err := query.Find(&badges).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return badges, nil
}

// GetEntryBadgeByID retrieves a badge by ID
func GetEntryBadgeByID(id uint) (acModel.EntryBadge, error) {
	db := database.GetDB()
	var badge acModel.EntryBadge

	if err := db.Preload("IssuedBy").First(&badge, id).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	return badge, nil
}

// GetEntryBadgeByBadgeNumber retrieves a badge by badge number
func GetEntryBadgeByBadgeNumber(badgeNumber string) (acModel.EntryBadge, error) {
	db := database.GetDB()
	var badge acModel.EntryBadge

	if err := db.Preload("IssuedBy").Where("badge_number = ?", badgeNumber).First(&badge).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	return badge, nil
}

// UpdateEntryBadge updates an existing entry badge
func UpdateEntryBadge(id uint, req acModel.EntryBadgeRequest, updater userModel.Users) (acModel.EntryBadge, error) {
	db := database.GetDB()

	var badge acModel.EntryBadge
	if err := db.First(&badge, id).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// CreateEntryBadge blacklist-checks the applicant; this edit path never
	// re-checked, so a badge holder's identity could be edited to match a
	// blacklisted name/phone with no gate at all.
	updatedName := strings.TrimSpace(strings.Join([]string{req.FirstName, req.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(updatedName, req.ContactNumber); err != nil {
		return acModel.EntryBadge{}, err
	} else if blacklisted {
		return acModel.EntryBadge{}, fmt.Errorf("this individual is on the blacklist and cannot hold an entry badge")
	}

	// Update fields
	badge.Prefix = req.Prefix
	badge.FirstName = req.FirstName
	badge.MiddleName = req.MiddleName
	badge.LastName = req.LastName
	badge.Aliases = req.Aliases
	badge.Suffix = req.Suffix
	badge.PhoneNumber = req.ContactNumber
	badge.Email = req.Email
	badge.Address = req.Address
	badge.StateOfOrigin = req.StateOfOrigin
	badge.LGA = req.LGA
	badge.Gender = req.Gender
	badge.MaritalStatus = req.MaritalStatus
	badge.HasChildren = req.HasChildren
	badge.NumberOfChildren = req.NumberOfChildren
	badge.MembershipStatus = req.MembershipStatus
	badge.YearJoined = req.YearJoined
	badge.DepartmentUnitAffiliation = req.DepartmentUnitAffiliation
	badge.HospitalityNeeds = req.HospitalityNeeds
	badge.PersonalAssistantName = req.PersonalAssistantName
	badge.PersonalAssistantNumber = req.PersonalAssistantNumber
	badge.PersonalAssistantAddress = req.PersonalAssistantAddress
	badge.EmergencyContactName = req.EmergencyContactName
	badge.EmergencyContactRelationship = req.EmergencyContactRelationship
	badge.EmergencyContactNumber = req.EmergencyContactNumber
	badge.ParkingPrivileges = req.ParkingPrivileges
	badge.PrivilegedSeatingPosition = req.PrivilegedSeatingPosition
	badge.Motorcade = req.Motorcade
	badge.NumberOfCarsInMotorcade = req.NumberOfCarsInMotorcade
	badge.PlateNumberOfPriorityCar = req.PlateNumberOfPriorityCar
	badge.AccessType = acModel.AccessType(req.AccessType)
	badge.ExpiresAt = req.ExpiresAt
	badge.Notes = req.Notes

	// A7c: same fix as CreateEntryBadge above - upload synchronously, before
	// the save, so a failure is a real error instead of a silent gap.
	if req.Photo != "" && req.Photo != badge.Photo {
		data, contentType, err := misc.ParseBase64Image(req.Photo)
		if err != nil {
			return acModel.EntryBadge{}, fmt.Errorf("could not read the photo: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "entry_badges/",
		})
		if err != nil {
			return acModel.EntryBadge{}, fmt.Errorf("photo could not be attached: %w", err)
		}
		badge.Photo = link
	}

	if err := db.Save(&badge).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&badge, badge.ID).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", badge.Prefix, badge.FirstName, badge.MiddleName, badge.LastName, badge.Suffix))

	// Log the action
	userrepo.UpdateAuditLog(updater, "update_entry_badge",
		fmt.Sprintf("Updated entry badge %s for %s", badge.BadgeNumber, fullName))

	return badge, nil
}

// RevokeEntryBadge revokes an entry badge (sets status to revoked)
func RevokeEntryBadge(id uint, revoker userModel.Users) (acModel.EntryBadge, error) {
	db := database.GetDB()

	var badge acModel.EntryBadge
	if err := db.First(&badge, id).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	badge.Status = "revoked"
	if err := db.Save(&badge).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&badge, badge.ID).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", badge.Prefix, badge.FirstName, badge.MiddleName, badge.LastName, badge.Suffix))
	userrepo.UpdateAuditLog(revoker, "revoke_entry_badge",
		fmt.Sprintf("Revoked entry badge %s for %s", badge.BadgeNumber, fullName))

	return badge, nil
}

// ActivateEntryBadge reactivates a revoked or expired badge
func ActivateEntryBadge(id uint, activator userModel.Users) (acModel.EntryBadge, error) {
	db := database.GetDB()

	var badge acModel.EntryBadge
	if err := db.First(&badge, id).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// A badge revoked because its holder was later blacklisted could be
	// reactivated with no recheck at all — this is the one moment that
	// specifically matters, since reactivation is how a previously-cut-off
	// person gets their access back.
	reactivatedName := strings.TrimSpace(strings.Join([]string{badge.FirstName, badge.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(reactivatedName, badge.PhoneNumber); err != nil {
		return acModel.EntryBadge{}, err
	} else if blacklisted {
		return acModel.EntryBadge{}, fmt.Errorf("this individual is on the blacklist and cannot be reactivated")
	}

	badge.Status = "active"
	if err := db.Save(&badge).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("IssuedBy").First(&badge, badge.ID).Error; err != nil {
		return acModel.EntryBadge{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", badge.Prefix, badge.FirstName, badge.MiddleName, badge.LastName, badge.Suffix))
	userrepo.UpdateAuditLog(activator, "activate_entry_badge",
		fmt.Sprintf("Activated entry badge %s for %s", badge.BadgeNumber, fullName))

	return badge, nil
}

// GetExpiredBadges returns all expired badges
func GetExpiredBadges() ([]acModel.EntryBadge, error) {
	db := database.GetDB()
	var badges []acModel.EntryBadge

	now := time.Now()
	if err := db.Preload("IssuedBy").
		Where("expires_at IS NOT NULL AND expires_at < ? AND status = ?", now, "active").
		Order("expires_at DESC").
		Find(&badges).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	// Update status to expired
	for i := range badges {
		badges[i].Status = "expired"
		db.Save(&badges[i])
	}

	return badges, nil
}

// ReportBadgeLost reports a badge as lost
func ReportBadgeLost(badgeID uint, reporter userModel.Users, notes string) (acModel.BadgeActivity, error) {
	db := database.GetDB()

	// Verify badge exists
	var badge acModel.EntryBadge
	if err := db.First(&badge, badgeID).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Update badge status to inactive and mark as lost
	badge.Status = "inactive"
	badge.IsLost = true
	if err := db.Save(&badge).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Create activity record
	activity := acModel.BadgeActivity{
		BadgeID:       badgeID,
		ActivityType:  acModel.ACTIVITY_TYPE_REPORTED_LOST,
		PerformedById: reporter.ID,
		Notes:         notes,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Badge").Preload("Badge.IssuedBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", badge.Prefix, badge.FirstName, badge.MiddleName, badge.LastName, badge.Suffix))
	userrepo.UpdateAuditLog(reporter, "report_badge_lost",
		fmt.Sprintf("Reported badge %s as lost for %s", badge.BadgeNumber, fullName))

	notifyAccessControlTeam(reporter, badgeID, "Badge reported lost",
		fmt.Sprintf("%s %s reported badge %s (%s) lost - it's now deactivated.", reporter.Firstname, reporter.Lastname, badge.BadgeNumber, fullName))

	return activity, nil
}

// ReprintBadge records a badge reprint
func ReprintBadge(badgeID uint, reprinter userModel.Users, notes string) (acModel.BadgeActivity, error) {
	db := database.GetDB()

	// Verify badge exists
	var badge acModel.EntryBadge
	if err := db.First(&badge, badgeID).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Update badge print status to reprinted
	badge.PrintStatus = "reprinted"
	if err := db.Save(&badge).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Create activity record
	activity := acModel.BadgeActivity{
		BadgeID:       badgeID,
		ActivityType:  acModel.ACTIVITY_TYPE_REPRINTED,
		PerformedById: reprinter.ID,
		Notes:         notes,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Badge").Preload("Badge.IssuedBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", badge.Prefix, badge.FirstName, badge.MiddleName, badge.LastName, badge.Suffix))
	userrepo.UpdateAuditLog(reprinter, "reprint_badge",
		fmt.Sprintf("Reprinted badge %s for %s", badge.BadgeNumber, fullName))

	return activity, nil
}

// MarkBadgePrinted records that a badge was printed
func MarkBadgePrinted(badgeID uint, printer userModel.Users, notes string) (acModel.BadgeActivity, error) {
	db := database.GetDB()

	// Verify badge exists
	var badge acModel.EntryBadge
	if err := db.First(&badge, badgeID).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Update badge print status
	badge.PrintStatus = "printed"
	if err := db.Save(&badge).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Create activity record
	activity := acModel.BadgeActivity{
		BadgeID:       badgeID,
		ActivityType:  acModel.ACTIVITY_TYPE_BADGE_PRINTED,
		PerformedById: printer.ID,
		Notes:         notes,
	}

	if err := db.Save(&activity).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Load relationships
	if err := db.Preload("Badge").Preload("Badge.IssuedBy").Preload("PerformedBy").First(&activity, activity.ID).Error; err != nil {
		return acModel.BadgeActivity{}, exception.HandleDBError(err)
	}

	// Log the action
	fullName := strings.TrimSpace(fmt.Sprintf("%s %s %s %s %s", badge.Prefix, badge.FirstName, badge.MiddleName, badge.LastName, badge.Suffix))
	userrepo.UpdateAuditLog(printer, "mark_badge_printed",
		fmt.Sprintf("Marked badge %s as printed for %s", badge.BadgeNumber, fullName))

	return activity, nil
}

// GetRecentBadgeActivities retrieves recent badge activities
func GetRecentBadgeActivities(limit int, activityType string) ([]acModel.BadgeActivity, error) {
	db := database.GetDB()
	var activities []acModel.BadgeActivity

	if limit <= 0 {
		limit = 50 // Default limit
	}
	if limit > 100 {
		limit = 100 // Max limit
	}

	query := db.Preload("Badge").Preload("Badge.IssuedBy").Preload("PerformedBy").
		Order("created_at DESC").
		Limit(limit)

	if activityType != "" {
		query = query.Where("activity_type = ?", activityType)
	}

	if err := query.Find(&activities).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return activities, nil
}

// GetBadgeActivitiesByBadgeID retrieves all activities for a specific badge
func GetBadgeActivitiesByBadgeID(badgeID uint) ([]acModel.BadgeActivity, error) {
	db := database.GetDB()
	var activities []acModel.BadgeActivity

	if err := db.Preload("Badge").Preload("Badge.IssuedBy").Preload("PerformedBy").
		Where("badge_id = ?", badgeID).
		Order("created_at DESC").
		Find(&activities).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return activities, nil
}
