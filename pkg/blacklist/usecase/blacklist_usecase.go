package usecase

import (
	"strings"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/blacklist/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func AddToBlacklist(req model.CreateBlacklistRequest, creatorId uint) (model.BlacklistEntry, error) {
	if err := req.Validate(); err != nil {
		return model.BlacklistEntry{}, err
	}
	db := database.GetDB()
	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	entry := model.BlacklistEntry{
		Name:             req.Name,
		Identification:   req.Identification,
		Contact:          req.Contact,
		UserId:           req.UserId,
		OtherUserId:      req.OtherUserId,
		BlacklistType:    req.BlacklistType,
		Reason:           req.Reason,
		ThreatLevel:      req.ThreatLevel,
		Notes:            req.Notes,
		Evidence:         req.Evidence,
		IncidentImages:   req.IncidentImages,
		IncidentVideo:    req.IncidentVideo,
		IncidentDate:     req.IncidentDate,
		IncidentLocation: req.IncidentLocation,
		IsActive:         isActive,
		CreatorId:        creatorId,
	}
	if err := db.Save(&entry).Error; err != nil {
		return model.BlacklistEntry{}, exception.HandleDBError(err)
	}
	return entry, nil
}

func UpdateBlacklistEntry(id uint, req model.CreateBlacklistRequest) (model.BlacklistEntry, error) {
	db := database.GetDB()
	var entry model.BlacklistEntry
	if err := db.First(&entry, id).Error; err != nil {
		return model.BlacklistEntry{}, exception.HandleDBError(err)
	}

	if req.Name != "" {
		entry.Name = req.Name
	}
	if req.Identification != "" {
		entry.Identification = req.Identification
	}
	if req.Contact != "" {
		entry.Contact = req.Contact
	}
	if req.Reason != "" {
		entry.Reason = req.Reason
	}
	if req.ThreatLevel != "" {
		entry.ThreatLevel = req.ThreatLevel
	}
	if req.Notes != "" {
		entry.Notes = req.Notes
	}
	if req.Evidence != "" {
		entry.Evidence = req.Evidence
	}
	if req.IncidentImages != "" {
		entry.IncidentImages = req.IncidentImages
	}
	if req.IncidentVideo != "" {
		entry.IncidentVideo = req.IncidentVideo
	}
	if req.IncidentDate != "" {
		entry.IncidentDate = req.IncidentDate
	}
	if req.IncidentLocation != "" {
		entry.IncidentLocation = req.IncidentLocation
	}
	if req.IsActive != nil {
		entry.IsActive = *req.IsActive
	}
	if req.BlacklistType != "" {
		entry.BlacklistType = req.BlacklistType
	}

	if err := db.Save(&entry).Error; err != nil {
		return model.BlacklistEntry{}, exception.HandleDBError(err)
	}
	return entry, nil
}

func GetBlacklistIncidentHistory(id uint) ([]incidentModel.Incident, error) {
	db := database.GetDB()
	var entry model.BlacklistEntry
	if err := db.First(&entry, id).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	var incidents []incidentModel.Incident
	query := db.Model(&incidentModel.Incident{}).Preload(clause.Associations)

	if entry.UserId != nil {
		query = query.Where("suspect_id = ?", *entry.UserId)
	} else if entry.OtherUserId != nil {
		query = query.Where("other_suspect_id = ?", *entry.OtherUserId)
	}

	if err := query.Find(&incidents).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	return incidents, nil
}

func RemoveFromBlacklist(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.BlacklistEntry{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// IsBlacklisted reports whether either identity is blacklisted. A real
// blacklist row only ever populates one of user_id/other_user_id (see
// AddToBlacklist), so the two must be checked as alternatives (OR), not both
// required at once (AND) — a blacklisted person recorded under user_id would
// otherwise never match when the caller also supplies an otherUserId.
func IsBlacklisted(userId *uint, otherUserId *uint) (bool, error) {
	hasUserId := userId != nil && *userId != 0
	hasOtherUserId := otherUserId != nil && *otherUserId != 0
	// No identity supplied — there's nothing to check, so nobody is
	// blacklisted, rather than counting every row in the table.
	if !hasUserId && !hasOtherUserId {
		return false, nil
	}

	db := database.GetDB()
	var count int64
	q := db.Model(&model.BlacklistEntry{})
	switch {
	case hasUserId && hasOtherUserId:
		q = q.Where("user_id = ? OR other_user_id = ?", *userId, *otherUserId)
	case hasUserId:
		q = q.Where("user_id = ?", *userId)
	default:
		q = q.Where("other_user_id = ?", *otherUserId)
	}
	if err := q.Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// IsBlacklistedByNameOrContact reports whether a name or contact number
// matches an active blacklist entry — for badge/VIP-pass/vehicle applicants,
// who aren't necessarily linked to a Users/OtherUsers row the way
// incident-linked blacklist entries (IsBlacklisted) are. Matching is
// case-insensitive on name; contact is compared only when both sides are
// non-empty, since an empty contact shouldn't match every blacklist row that
// also has no contact recorded.
func IsBlacklistedByNameOrContact(name string, contact string) (bool, error) {
	name = strings.TrimSpace(name)
	contact = strings.TrimSpace(contact)
	if name == "" && contact == "" {
		return false, nil
	}
	db := database.GetDB()
	q := db.Model(&model.BlacklistEntry{}).Where("is_active = ?", true)
	switch {
	case name != "" && contact != "":
		q = q.Where("LOWER(name) = LOWER(?) OR contact = ?", name, contact)
	case name != "":
		q = q.Where("LOWER(name) = LOWER(?)", name)
	default:
		q = q.Where("contact = ?", contact)
	}
	var count int64
	if err := q.Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// FindActiveBlacklistEntryByNameOrContact is the same lookup as
// IsBlacklistedByNameOrContact, but returns the matching entry (for its
// Reason) instead of just a bool — for callers like a plate/gate check that
// need to explain *why* someone was flagged, not just that they were.
func FindActiveBlacklistEntryByNameOrContact(name string, contact string) (*model.BlacklistEntry, error) {
	name = strings.TrimSpace(name)
	contact = strings.TrimSpace(contact)
	if name == "" && contact == "" {
		return nil, nil
	}
	db := database.GetDB()
	q := db.Model(&model.BlacklistEntry{}).Where("is_active = ?", true)
	switch {
	case name != "" && contact != "":
		q = q.Where("LOWER(name) = LOWER(?) OR contact = ?", name, contact)
	case name != "":
		q = q.Where("LOWER(name) = LOWER(?)", name)
	default:
		q = q.Where("contact = ?", contact)
	}
	var entry model.BlacklistEntry
	if err := q.First(&entry).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return &entry, nil
}

func ListBlacklist() ([]model.BlacklistEntry, error) {
	db := database.GetDB()
	var entries []model.BlacklistEntry
	if err := db.Preload(clause.Associations).Order("created_at DESC").Find(&entries).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return entries, nil
}
