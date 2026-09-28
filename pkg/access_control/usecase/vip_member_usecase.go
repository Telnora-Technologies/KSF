package usecase

import (
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	acModel "github.com/ksf-service/pkg/access_control/model"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
)

// CreateVipMember registers a new VIP in the permanent directory. This is
// the path the app's actual "add VIP" screen calls — unlike CreateEntryBadge
// /CreateVIPPass/CreateVIPVehicle, which already check the blacklist, this
// had no check at all, so a blacklisted person could be registered and
// checked in through the officer app with zero blacklist protection.
func CreateVipMember(req acModel.VipMemberRequest, creator userModel.Users) (acModel.VipMember, error) {
	if err := req.Validate(); err != nil {
		return acModel.VipMember{}, err
	}
	fullName := strings.TrimSpace(strings.Join([]string{req.FirstName, req.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(fullName, req.Contact); err != nil {
		return acModel.VipMember{}, err
	} else if blacklisted {
		return acModel.VipMember{}, fmt.Errorf("this individual is on the blacklist and cannot be registered as a VIP")
	}
	db := database.GetDB()

	// A7c: the photo used to upload in a background goroutine, only ever
	// logged on failure - the caller always got back "registered" even when
	// the photo never made it to S3, leaving a VIP member with no photo and
	// nobody ever told. Uploading here, before the save, means a failure is
	// a real error the caller sees immediately instead of a silent gap.
	photo := req.Photo
	if photo != "" {
		data, contentType, err := misc.ParseBase64Image(photo)
		if err != nil {
			return acModel.VipMember{}, fmt.Errorf("could not read the photo: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{"path_prefix": "vip_members/"})
		if err != nil {
			return acModel.VipMember{}, fmt.Errorf("photo could not be attached: %w", err)
		}
		photo = link
	}

	member := acModel.VipMember{
		FirstName:   req.FirstName,
		LastName:    req.LastName,
		Title:       req.Title,
		Contact:     req.Contact,
		Photo:       photo,
		CreatedById: creator.ID,
	}
	if err := db.Save(&member).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(creator, "create_vip_member", fmt.Sprintf("Registered VIP member: %s %s", member.FirstName, member.LastName))
	return member, nil
}

// attachPresence populates Present/CurrentVisitId on each member based on
// whether they have a currently-open visit (checked in, not yet checked out).
func attachPresence(members []acModel.VipMember) []acModel.VipMember {
	if len(members) == 0 {
		return members
	}
	db := database.GetDB()
	var openVisits []acModel.VipVisit
	db.Where("check_out_time IS NULL").Find(&openVisits)
	presentByMember := map[uint]uint{}
	for _, v := range openVisits {
		presentByMember[v.VipMemberId] = v.ID
	}
	for i := range members {
		if visitId, ok := presentByMember[members[i].ID]; ok {
			members[i].Present = true
			vId := visitId
			members[i].CurrentVisitId = &vId
		}
	}
	return members
}

// SearchVipMembers is the paginated, server-side-searched counterpart to
// GetAllVipMembers — added alongside the existing endpoint (same additive
// pattern as SearchUsers) rather than changing it, since GetAllVipMembers'
// response shape may still be relied on elsewhere.
func SearchVipMembers(page, limit int, search string) ([]acModel.VipMember, int64, error) {
	db := database.GetDB()
	if page <= 0 {
		page = 1
	}
	if limit <= 0 || limit > 100 {
		limit = 25
	}

	query := db.Model(&acModel.VipMember{})
	if search != "" {
		like := "%" + misc.EscapeLikeWildcards(search) + "%"
		query = query.Where("first_name LIKE ? ESCAPE '\\\\' OR last_name LIKE ? ESCAPE '\\\\' OR title LIKE ? ESCAPE '\\\\' OR contact LIKE ? ESCAPE '\\\\'", like, like, like, like)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	var members []acModel.VipMember
	err := query.Preload("CreatedBy").Order("first_name ASC").
		Limit(limit).Offset((page - 1) * limit).Find(&members).Error
	if err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	return attachPresence(members), total, nil
}

// GetAllVipMembers lists every VIP in the directory with their current
// presence status attached.
func GetAllVipMembers() ([]acModel.VipMember, error) {
	db := database.GetDB()
	var members []acModel.VipMember
	if err := db.Preload("CreatedBy").Order("first_name ASC").Find(&members).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return attachPresence(members), nil
}

func GetVipMemberByID(id uint) (acModel.VipMember, error) {
	db := database.GetDB()
	var member acModel.VipMember
	if err := db.Preload("CreatedBy").First(&member, id).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}
	result := attachPresence([]acModel.VipMember{member})
	return result[0], nil
}

// UpdateVipMember edits a VIP's directory details.
func UpdateVipMember(id uint, req acModel.VipMemberRequest, updater userModel.Users) (acModel.VipMember, error) {
	if err := req.Validate(); err != nil {
		return acModel.VipMember{}, err
	}
	db := database.GetDB()
	var member acModel.VipMember
	if err := db.First(&member, id).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}
	// CreateVipMember blacklist-checks on registration; this edit path
	// never re-checked, so a member's identity could be edited to match a
	// blacklisted name/contact with no gate at all.
	updatedName := strings.TrimSpace(strings.Join([]string{req.FirstName, req.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(updatedName, req.Contact); err != nil {
		return acModel.VipMember{}, err
	} else if blacklisted {
		return acModel.VipMember{}, fmt.Errorf("this individual is on the blacklist and cannot remain a registered VIP")
	}
	member.FirstName = req.FirstName
	member.LastName = req.LastName
	member.Title = req.Title
	member.Contact = req.Contact
	if req.Photo != "" {
		member.Photo = req.Photo
	}
	if err := db.Save(&member).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(updater, "update_vip_member", fmt.Sprintf("Updated VIP member: %s %s", member.FirstName, member.LastName))
	return attachPresence([]acModel.VipMember{member})[0], nil
}

// DeleteVipMember removes a VIP from the directory entirely.
func DeleteVipMember(id uint, deleter userModel.Users) error {
	db := database.GetDB()
	var member acModel.VipMember
	if err := db.First(&member, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if err := db.Delete(&acModel.VipMember{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(deleter, "delete_vip_member", fmt.Sprintf("Removed VIP member: %s %s", member.FirstName, member.LastName))
	return nil
}

// FlagVipMember marks a VIP with a visible warning — this does not block
// check-in, it's just a heads-up marker for staff.
func FlagVipMember(id uint, reason string, flagger userModel.Users) (acModel.VipMember, error) {
	db := database.GetDB()
	var member acModel.VipMember
	if err := db.First(&member, id).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}
	member.Flagged = true
	member.FlagReason = reason
	if err := db.Save(&member).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(flagger, "flag_vip_member", fmt.Sprintf("Flagged VIP member %s %s: %s", member.FirstName, member.LastName, reason))
	return attachPresence([]acModel.VipMember{member})[0], nil
}

func UnflagVipMember(id uint, unflagger userModel.Users) (acModel.VipMember, error) {
	db := database.GetDB()
	var member acModel.VipMember
	if err := db.First(&member, id).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}
	member.Flagged = false
	member.FlagReason = ""
	if err := db.Save(&member).Error; err != nil {
		return acModel.VipMember{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(unflagger, "unflag_vip_member", fmt.Sprintf("Unflagged VIP member %s %s", member.FirstName, member.LastName))
	return attachPresence([]acModel.VipMember{member})[0], nil
}

// CheckInVip records a VIP's arrival. Fails if they already have an open visit.
func CheckInVip(memberId uint, actor userModel.Users) (acModel.VipVisit, error) {
	db := database.GetDB()
	var member acModel.VipMember
	if err := db.First(&member, memberId).Error; err != nil {
		return acModel.VipVisit{}, fmt.Errorf("VIP member not found")
	}
	var openVisit acModel.VipVisit
	if err := db.Where("vip_member_id = ? AND check_out_time IS NULL", memberId).First(&openVisit).Error; err == nil {
		return acModel.VipVisit{}, fmt.Errorf("%s %s is already checked in", member.FirstName, member.LastName)
	}
	// Blacklist status was only ever checked once, at registration — the
	// actual moment of physical entry never rechecked it, so a member
	// blacklisted after being registered could still walk in indefinitely.
	checkInName := strings.TrimSpace(strings.Join([]string{member.FirstName, member.LastName}, " "))
	if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(checkInName, member.Contact); err != nil {
		return acModel.VipVisit{}, err
	} else if blacklisted {
		return acModel.VipVisit{}, fmt.Errorf("this individual is on the blacklist and cannot be checked in")
	}
	visit := acModel.VipVisit{
		VipMemberId:   memberId,
		CheckInTime:   time.Now(),
		CheckedInById: actor.ID,
	}
	if err := db.Save(&visit).Error; err != nil {
		return acModel.VipVisit{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "vip_check_in", fmt.Sprintf("Checked in VIP member: %s %s", member.FirstName, member.LastName))
	if err := db.Preload("VipMember").Preload("CheckedInBy").First(&visit, visit.ID).Error; err != nil {
		return acModel.VipVisit{}, exception.HandleDBError(err)
	}
	return visit, nil
}

// CheckOutVip records a VIP's departure. Fails if they have no open visit.
func CheckOutVip(memberId uint, actor userModel.Users) (acModel.VipVisit, error) {
	db := database.GetDB()
	var member acModel.VipMember
	if err := db.First(&member, memberId).Error; err != nil {
		return acModel.VipVisit{}, fmt.Errorf("VIP member not found")
	}
	var visit acModel.VipVisit
	if err := db.Where("vip_member_id = ? AND check_out_time IS NULL", memberId).First(&visit).Error; err != nil {
		return acModel.VipVisit{}, fmt.Errorf("%s %s is not currently checked in", member.FirstName, member.LastName)
	}
	now := time.Now()
	visit.CheckOutTime = &now
	actorId := actor.ID
	visit.CheckedOutById = &actorId
	if err := db.Save(&visit).Error; err != nil {
		return acModel.VipVisit{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "vip_check_out", fmt.Sprintf("Checked out VIP member: %s %s", member.FirstName, member.LastName))
	if err := db.Preload("VipMember").Preload("CheckedInBy").Preload("CheckedOutBy").First(&visit, visit.ID).Error; err != nil {
		return acModel.VipVisit{}, exception.HandleDBError(err)
	}
	return visit, nil
}

// GetVipVisitHistory returns every visit (check-in/out) on record for a VIP,
// most recent first — the accountability log.
func GetVipVisitHistory(memberId uint) ([]acModel.VipVisit, error) {
	db := database.GetDB()
	var visits []acModel.VipVisit
	if err := db.Preload("CheckedInBy").Preload("CheckedOutBy").
		Where("vip_member_id = ?", memberId).
		Order("check_in_time DESC").
		Find(&visits).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return visits, nil
}

// VipVisitSummary is one row of the cross-VIP visit report: how many times
// this VIP has come in, when they last arrived/left, and whether they're on
// premises right now. Nothing aggregated this way existed before — every
// other visit query was scoped to a single VIP.
type VipVisitSummary struct {
	VipMemberId  uint       `json:"vip_member_id"`
	FirstName    string     `json:"first_name"`
	LastName     string     `json:"last_name"`
	Title        string     `json:"title,omitempty"`
	Present      bool       `json:"present"`
	VisitCount   int64      `json:"visit_count"`
	LastCheckIn  *time.Time `json:"last_check_in,omitempty"`
	LastCheckOut *time.Time `json:"last_check_out,omitempty"`
}

// GetVipVisitReport builds the summary above for every VIP in the directory.
// Visits are pulled once, newest first, and folded in a single pass rather
// than queried per-member, since the directory is small enough that one
// query beats N+1 round trips.
func GetVipVisitReport() ([]VipVisitSummary, error) {
	db := database.GetDB()
	var members []acModel.VipMember
	if err := db.Order("first_name ASC").Find(&members).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	members = attachPresence(members)

	var visits []acModel.VipVisit
	if err := db.Order("check_in_time DESC").Find(&visits).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	type visitAgg struct {
		count        int64
		lastCheckIn  time.Time
		lastCheckOut *time.Time
	}
	aggByMember := map[uint]*visitAgg{}
	for _, v := range visits {
		agg, ok := aggByMember[v.VipMemberId]
		if !ok {
			agg = &visitAgg{}
			aggByMember[v.VipMemberId] = agg
		}
		agg.count++
		// visits is ordered newest-first, so the first one seen per member is
		// their most recent
		if agg.count == 1 {
			agg.lastCheckIn = v.CheckInTime
			agg.lastCheckOut = v.CheckOutTime
		}
	}

	summaries := make([]VipVisitSummary, 0, len(members))
	for _, m := range members {
		summary := VipVisitSummary{
			VipMemberId: m.ID,
			FirstName:   m.FirstName,
			LastName:    m.LastName,
			Title:       m.Title,
			Present:     m.Present,
		}
		if agg, ok := aggByMember[m.ID]; ok {
			summary.VisitCount = agg.count
			checkIn := agg.lastCheckIn
			summary.LastCheckIn = &checkIn
			summary.LastCheckOut = agg.lastCheckOut
		}
		summaries = append(summaries, summary)
	}
	return summaries, nil
}
