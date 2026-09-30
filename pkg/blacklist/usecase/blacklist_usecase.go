package usecase

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"log"
	"mime/multipart"
	"strings"

	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/blacklist/model"
	bulkjobModel "github.com/ksf-service/pkg/bulkjob/model"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// blacklistAlertRoles are every gate-facing/operational role that could
// actually encounter a blacklisted person - a new entry (or one being
// lifted) is exactly the kind of thing they need to know about, not just an
// audit-log line nobody actively watches.
var blacklistAlertRoles = []userModel.Role{
	userModel.ROLE_ACCESS_CONTROL,
	userModel.ROLE_TRAFFIC_UNIT,
	userModel.ROLE_CROWD_CONTROL,
	userModel.ROLE_QUICK_RESPONSE,
	userModel.ROLE_SURVEILLANCE,
}

// notifyBlacklistChange tells every operational role about a blacklist
// add/remove. This used to be audit-only - the roster of a person now barred
// (or no longer barred) never actually reached the people standing at a
// gate or watching a camera; they'd only find out by separately checking
// the blacklist screen, or coincidentally via the Rule Engine's
// blacklist-match trigger the NEXT time an unrelated incident named them.
//
// BroadCastMessage refuses a role-target broadcast from anyone but Admin
// (ValidateUserComposedBroadcast/validateTeamBroadcastScope) - M&E, who
// actually manages the blacklist, is not exempt. Sent as a real Admin
// account instead, the same workaround the Rule Engine's fireTrigger
// already uses for this identical situation.
func notifyBlacklistChange(actor userModel.Users, title, message string) {
	db := database.GetDB()
	var adminRoleId uint
	if err := db.Model(&userModel.Roles{}).Where("name = ?", userModel.ROLE_ADMIN).Pluck("id", &adminRoleId).Error; err != nil || adminRoleId == 0 {
		log.Printf("blacklist notify: could not look up admin role: %v", err)
		return
	}
	var systemUser userModel.Users
	if err := db.Joins("JOIN user_roles ON user_roles.user_id = users.id").
		Where("user_roles.role_id = ?", adminRoleId).
		First(&systemUser).Error; err != nil {
		log.Printf("blacklist notify: could not find an admin user to send as: %v", err)
		return
	}
	if err := systemUser.GetRoles(); err != nil {
		log.Printf("blacklist notify: could not load admin user's roles: %v", err)
		return
	}

	targets := make([]broadcastModel.BroadcastTarget, 0, len(blacklistAlertRoles))
	for _, role := range blacklistAlertRoles {
		roleName := string(role)
		targets = append(targets, broadcastModel.BroadcastTarget{RoleName: &roleName})
	}
	broadcast := broadcastModel.Broadcast{
		Title:   title,
		Type:    "text",
		Message: message,
		Targets: targets,
	}
	if _, err := broadcastUsecase.BroadCastMessage(broadcast, systemUser); err != nil {
		log.Printf("blacklist: notify broadcast failed: %v", err)
	}
}

// auditBlacklist files a blacklist action under the person who did it. The
// entry is about an outsider (a name in the record book), so it only names an
// app user as the target when the entry is linked to one. Only name, type and
// threat level go in the line — never the evidence, notes or ID numbers.
func auditBlacklist(actor userModel.Users, entry model.BlacklistEntry, action, doing string) {
	var target uint
	if entry.UserId != nil {
		target = *entry.UserId
	}
	userrepo.UpdateAuditLogAbout(actor, target, action,
		fmt.Sprintf("%s %s %q (%s, threat level %s)", actor.AuditName(), doing, entry.Name, entry.BlacklistType, entry.ThreatLevel))
}

func AddToBlacklist(req model.CreateBlacklistRequest, actor userModel.Users) (model.BlacklistEntry, error) {
	creatorId := actor.ID
	if err := req.Validate(); err != nil {
		return model.BlacklistEntry{}, err
	}
	db := database.GetDB()
	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	// A7c: evidence (incident_images/incident_video) arrives from the phone
	// as base64 data URIs. These used to be saved empty and uploaded by a
	// background goroutine that only ever logged a failure - including
	// silently dropping any one bad image out of a batch with a bare
	// `continue`, so the entry could end up missing evidence with nobody
	// told. Uploading here, before the save, means any failure is a real
	// error the caller sees immediately.
	images, video, err := uploadBlacklistEvidence(req.IncidentImages, req.IncidentVideo)
	if err != nil {
		return model.BlacklistEntry{}, err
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
		IncidentImages:   images,
		IncidentVideo:    video,
		IncidentDate:     req.IncidentDate,
		IncidentLocation: req.IncidentLocation,
		IsActive:         isActive,
		CreatorId:        creatorId,
	}
	if err := db.Save(&entry).Error; err != nil {
		return model.BlacklistEntry{}, exception.HandleDBError(err)
	}
	auditBlacklist(actor, entry, "blacklist_add", "added to the blacklist:")
	if entry.IsActive {
		notifyBlacklistChange(actor, "New blacklist entry",
			fmt.Sprintf("%s added %q to the blacklist (%s, threat level %s). Watch for this person.", actor.AuditName(), entry.Name, entry.BlacklistType, entry.ThreatLevel))
	}
	return entry, nil
}

// uploadBlacklistEvidence uploads an entry's newly-submitted incident images
// (a JSON array of base64 data URIs) and/or incident video (a single base64
// data URI) to S3, returning the real link(s) to store. Any item in
// imagesJSON that is NOT a fresh "data:" URI (e.g. a URL already uploaded on
// a prior save) is passed through unchanged. Empty/non-"data:" input is a
// no-op returning "".
func uploadBlacklistEvidence(imagesJSON string, videoB64 string) (string, string, error) {
	uploadedImages := ""
	if imagesJSON != "" {
		var items []string
		if err := json.Unmarshal([]byte(imagesJSON), &items); err != nil {
			return "", "", fmt.Errorf("could not read the incident images: %w", err)
		}
		uploaded := make([]string, 0, len(items))
		for _, item := range items {
			if !strings.HasPrefix(item, "data:") {
				uploaded = append(uploaded, item)
				continue
			}
			data, contentType, err := misc.ParseBase64Image(item)
			if err != nil {
				return "", "", fmt.Errorf("could not read an incident image: %w", err)
			}
			link, err := misc.UploadItemToS3(data, contentType)
			if err != nil {
				return "", "", fmt.Errorf("an incident image could not be attached: %w", err)
			}
			uploaded = append(uploaded, link)
		}
		encoded, err := json.Marshal(uploaded)
		if err != nil {
			return "", "", fmt.Errorf("could not encode the uploaded incident images: %w", err)
		}
		uploadedImages = string(encoded)
	}

	video := ""
	if videoB64 != "" && strings.HasPrefix(videoB64, "data:") {
		data, contentType, err := misc.ParseBase64Image(videoB64)
		if err != nil {
			return "", "", fmt.Errorf("could not read the incident video: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType)
		if err != nil {
			return "", "", fmt.Errorf("incident video could not be attached: %w", err)
		}
		video = link
	}
	return uploadedImages, video, nil
}

func UpdateBlacklistEntry(id uint, req model.CreateBlacklistRequest, actor userModel.Users) (model.BlacklistEntry, error) {
	db := database.GetDB()
	var entry model.BlacklistEntry
	if err := db.First(&entry, id).Error; err != nil {
		return model.BlacklistEntry{}, exception.HandleDBError(err)
	}
	wasActive := entry.IsActive

	if req.Name != "" {
		entry.Name = req.Name
	}
	if req.Identification != "" {
		entry.Identification = req.Identification
	}
	if req.Contact != "" {
		entry.Contact = req.Contact
	}
	// Who this entry is linked to (staff vs outsider) — only touched when the
	// caller actually supplied one, so an edit that doesn't mention linking
	// leaves the existing link untouched.
	if req.UserId != nil {
		entry.UserId = req.UserId
		entry.OtherUserId = nil
	} else if req.OtherUserId != nil {
		entry.OtherUserId = req.OtherUserId
		entry.UserId = nil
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
	// Fresh base64 data ("data:...") is uploaded to S3 asynchronously below
	// (mirrors AddToBlacklist); anything else provided is already a plain
	// value (e.g. a JSON array of existing URLs) and is assigned directly.
	var pendingImages, pendingVideo string
	if req.IncidentImages != "" {
		if strings.Contains(req.IncidentImages, "data:") {
			pendingImages = req.IncidentImages
		} else {
			entry.IncidentImages = req.IncidentImages
		}
	}
	if req.IncidentVideo != "" {
		if strings.HasPrefix(req.IncidentVideo, "data:") {
			pendingVideo = req.IncidentVideo
		} else {
			entry.IncidentVideo = req.IncidentVideo
		}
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

	// A7c: same fix as AddToBlacklist above - upload synchronously, before
	// the save, so a failure is a real error instead of a silent gap.
	if pendingImages != "" || pendingVideo != "" {
		images, video, err := uploadBlacklistEvidence(pendingImages, pendingVideo)
		if err != nil {
			return model.BlacklistEntry{}, err
		}
		if pendingImages != "" {
			entry.IncidentImages = images
		}
		if pendingVideo != "" {
			entry.IncidentVideo = video
		}
	}

	if err := db.Save(&entry).Error; err != nil {
		return model.BlacklistEntry{}, exception.HandleDBError(err)
	}
	auditBlacklist(actor, entry, "blacklist_edit", "edited the blacklist entry:")
	// A reactivation/deactivation via edit is the same security event as a
	// fresh add/remove (see notifyBlacklistChange) - only the toggle itself
	// is alert-worthy, not every ordinary detail edit (name, reason, notes).
	if entry.IsActive && !wasActive {
		notifyBlacklistChange(actor, "Blacklist entry reactivated",
			fmt.Sprintf("%s reactivated the blacklist entry for %q (%s, threat level %s). Watch for this person.", actor.AuditName(), entry.Name, entry.BlacklistType, entry.ThreatLevel))
	} else if !entry.IsActive && wasActive {
		notifyBlacklistChange(actor, "Blacklist entry deactivated",
			fmt.Sprintf("%s deactivated the blacklist entry for %q. This restriction no longer applies.", actor.AuditName(), entry.Name))
	}
	return entry, nil
}

// CanManageBlacklist reports whether user may add, edit or remove blacklist
// entries: only Admin and Monitoring/M&E. EVERY role may read the blacklist (it
// is the organisation's record book of outsiders barred from entry, and it
// guides everyone who uses the app), but only these two manage it.
func CanManageBlacklist(user userModel.Users) bool {
	for _, ur := range user.Roles {
		if ur.Role != nil && (ur.Role.Name == userModel.ROLE_ADMIN || ur.Role.Name == userModel.ROLE_MONITORING) {
			return true
		}
	}
	return false
}

// blacklistHistoryFilter says which report column identifies this entry's
// person. ok is false for an entry that is not linked to anyone (a name-only
// record): there is nothing to search for, so its history is EMPTY. Before,
// such an entry got no filter at all and returned every report in the system.
func blacklistHistoryFilter(entry model.BlacklistEntry) (column string, id uint, ok bool) {
	if entry.UserId != nil {
		return "suspect_id", *entry.UserId, true
	}
	if entry.OtherUserId != nil {
		return "other_suspect_id", *entry.OtherUserId, true
	}
	return "", 0, false
}

// LinkIncidentToBlacklistEntry (C13b) sets a filed incident's suspect fields
// to the real person a blacklist entry is actually about, so that entry's
// own GetBlacklistIncidentHistory above has something real to find - nothing
// on the phone ever asks a reporting officer to identify a suspect, so
// without this, suspect_id/other_suspect_id are never set by anyone.
// blacklistEntryId of 0 unlinks (clears the incident's suspect fields).
func LinkIncidentToBlacklistEntry(incidentId uint, blacklistEntryId uint, actor userModel.Users) error {
	db := database.GetDB()
	var incident incidentModel.Incident
	if err := db.First(&incident, incidentId).Error; err != nil {
		return exception.HandleDBError(err)
	}

	updates := map[string]interface{}{
		"suspect_id":       nil,
		"other_suspect_id": nil,
		"suspect_name":     "",
	}

	if blacklistEntryId > 0 {
		var entry model.BlacklistEntry
		if err := db.First(&entry, blacklistEntryId).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if entry.UserId == nil && entry.OtherUserId == nil {
			return fmt.Errorf("this blacklist entry has no linked person to attach a report to")
		}
		if entry.UserId != nil {
			updates["suspect_id"] = *entry.UserId
		}
		if entry.OtherUserId != nil {
			updates["other_suspect_id"] = *entry.OtherUserId
		}
		updates["suspect_name"] = entry.Name

		userrepo.UpdateAuditLogAbout(actor, incident.CreatorId, "link_incident_blacklist",
			fmt.Sprintf("%s linked incident #%d to blacklist entry %q", actor.AuditName(), incident.ID, entry.Name))
	} else {
		userrepo.UpdateAuditLogAbout(actor, incident.CreatorId, "unlink_incident_blacklist",
			fmt.Sprintf("%s removed incident #%d's blacklist link", actor.AuditName(), incident.ID))
	}

	if err := db.Model(&incident).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

func GetBlacklistIncidentHistory(id uint, viewer userModel.Users) ([]incidentModel.Incident, error) {
	db := database.GetDB()
	var entry model.BlacklistEntry
	if err := db.First(&entry, id).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	column, personID, linked := blacklistHistoryFilter(entry)
	if !linked {
		return []incidentModel.Incident{}, nil
	}

	var incidents []incidentModel.Incident
	if err := db.Model(&incidentModel.Incident{}).Preload(clause.Associations).
		Where(column+" = ?", personID).Find(&incidents).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	// The reports were written by staff: everyone except Admin and M&E sees who
	// wrote or reviewed them by name only.
	if !CanManageBlacklist(viewer) {
		for i := range incidents {
			incidents[i].Creator = incidents[i].Creator.NameOnly()
			incidents[i].ReviewedBy = incidents[i].ReviewedBy.NameOnly()
		}
	}
	return incidents, nil
}

func RemoveFromBlacklist(id uint, actor userModel.Users) error {
	db := database.GetDB()
	// Read the entry first so the audit line can name who was removed.
	var entry model.BlacklistEntry
	found := db.First(&entry, id).Error == nil
	if err := db.Delete(&model.BlacklistEntry{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if found {
		auditBlacklist(actor, entry, "blacklist_remove", "removed from the blacklist:")
		notifyBlacklistChange(actor, "Blacklist entry removed",
			fmt.Sprintf("%s removed %q from the blacklist. This restriction no longer applies.", actor.AuditName(), entry.Name))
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

// ListBlacklist returns every entry. Every role may read the list, but the
// staff member who created an entry, and any linked app user, are shown as a
// NAME ONLY to everyone except Admin and M&E (no phone, email, photo, rank).
// The blacklisted outsider's own record (OtherUser) is the point of the list and
// is shown in full.
func ListBlacklist(viewer userModel.Users) ([]model.BlacklistEntry, error) {
	db := database.GetDB()
	var entries []model.BlacklistEntry
	if err := db.Preload(clause.Associations).Order("created_at DESC").Find(&entries).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if !CanManageBlacklist(viewer) {
		redactBlacklistPeople(entries)
	}
	return entries, nil
}

// redactBlacklistPeople shrinks the staff records on each entry (its creator and
// any linked app user) to id and name.
func redactBlacklistPeople(entries []model.BlacklistEntry) {
	for i := range entries {
		entries[i].Creator = entries[i].Creator.NameOnly()
		entries[i].User = entries[i].User.NameOnly()
	}
}

// BulkImportRowResult is one row's outcome from a blacklist CSV import —
// same shape as the Users bulk-import's own row result, so the phone's
// results screen can reuse its rendering.
type BulkImportRowResult struct {
	Row     int    `json:"row"`
	Name    string `json:"name"`
	Success bool   `json:"success"`
	Error   string `json:"error,omitempty"`
	EntryId uint   `json:"entry_id,omitempty"`
}

// bulkBlacklistRequiredColumns are the only CSV columns a row must have;
// everything else AddToBlacklist accepts (contact, notes, threat_level,
// incident_date, incident_location) is read if present but optional, with
// the same defaults AddToBlacklist itself applies to a blank threat_level/
// blacklist_type. Evidence (images/video) isn't importable this way - a
// spreadsheet row has nowhere to carry a photo.
var bulkBlacklistRequiredColumns = []string{"name", "reason"}

// BulkAddToBlacklistFromCSV reads and validates the CSV synchronously (cheap
// text parsing), creates a bulkjob record, then hands the actual row-by-row
// creation off to a goroutine - same split as BulkCreateUsersFromCSV, for
// the same reason: a large file's worth of DB writes is too slow to hold one
// HTTP request open for.
func BulkAddToBlacklistFromCSV(file multipart.File, actor userModel.Users) (bulkjobModel.BulkImportJob, error) {
	defer file.Close()
	reader := csv.NewReader(file)
	reader.FieldsPerRecord = -1
	headers, err := reader.Read()
	if err != nil {
		return bulkjobModel.BulkImportJob{}, fmt.Errorf("failed to read CSV headers: %w", err)
	}
	colIndex := map[string]int{}
	for i, h := range headers {
		h = strings.TrimPrefix(h, "\xef\xbb\xbf")
		colIndex[strings.ToLower(strings.TrimSpace(h))] = i
	}
	for _, col := range bulkBlacklistRequiredColumns {
		if _, ok := colIndex[col]; !ok {
			return bulkjobModel.BulkImportJob{}, fmt.Errorf("missing required CSV column: %s", col)
		}
	}

	records, err := reader.ReadAll()
	if err != nil {
		return bulkjobModel.BulkImportJob{}, fmt.Errorf("failed to read CSV rows: %w", err)
	}

	job, err := bulkjobUsecase.CreateJob("blacklist_import", actor.ID, len(records))
	if err != nil {
		return bulkjobModel.BulkImportJob{}, err
	}

	go runBulkBlacklistImport(job.ID, colIndex, records, actor)

	return job, nil
}

// runBulkBlacklistImport is BulkAddToBlacklistFromCSV's row loop, run off
// the request goroutine against the records already parsed by the caller.
// Each row goes through the exact same AddToBlacklist a single manual entry
// does, so it gets the same blacklist-recheck-free create path, same
// evidence handling (empty here, since CSV has none), same defaults.
func runBulkBlacklistImport(jobId uint, colIndex map[string]int, records [][]string, actor userModel.Users) {
	defer bulkjobUsecase.RecoverJob(jobId)
	var results []BulkImportRowResult
	rowNum := 1 // header is row 1
	for _, record := range records {
		rowNum++
		bulkjobUsecase.UpdateProgress(jobId, rowNum-2)
		get := func(col string) string {
			if i, ok := colIndex[col]; ok && i < len(record) {
				return strings.TrimSpace(record[i])
			}
			return ""
		}
		name, reason := get("name"), get("reason")
		blacklistType := get("blacklist_type")
		if blacklistType == "" {
			blacklistType = "person"
		}

		result := BulkImportRowResult{Row: rowNum, Name: name}
		if name == "" || reason == "" {
			result.Error = "name and reason are required"
			results = append(results, result)
			continue
		}

		body := model.CreateBlacklistRequest{
			Name:             name,
			Contact:          get("contact"),
			BlacklistType:    blacklistType,
			Reason:           reason,
			ThreatLevel:      get("threat_level"),
			Notes:            get("notes"),
			IncidentDate:     get("incident_date"),
			IncidentLocation: get("incident_location"),
		}

		entry, err := AddToBlacklist(body, actor)
		if err != nil {
			result.Error = err.Error()
			results = append(results, result)
			continue
		}

		result.Success = true
		result.EntryId = entry.ID
		results = append(results, result)
	}

	userrepo.UpdateAuditLog(actor, "bulk_import", fmt.Sprintf("%s bulk-imported %d blacklist row(s) from CSV", actor.AuditName(), len(results)))
	successCount := 0
	for _, r := range results {
		if r.Success {
			successCount++
		}
	}
	bulkjobUsecase.CompleteJob(jobId, successCount, len(results)-successCount, results)
}
