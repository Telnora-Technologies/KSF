package usecase

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/ksf-service/config/database"
	lfModel "github.com/ksf-service/pkg/lost_and_found/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm"
)

// CreateLostFound stores a lost/found item, uploading its photo synchronously
// first (A7c) so a failed upload is a real error the caller sees immediately,
// instead of the old background goroutine that only ever logged a failure and
// left the item with no photo and nobody told.
func CreateLostFound(req lfModel.LostFoundRequest, creator userModel.Users) (lfModel.LostFound, error) {
	db := database.GetDB()
	photo := ""
	if req.Photo != "" {
		data, contentType, err := misc.ParseBase64Image(req.Photo)
		if err != nil {
			return lfModel.LostFound{}, fmt.Errorf("could not read the photo: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType)
		if err != nil {
			return lfModel.LostFound{}, fmt.Errorf("photo could not be attached: %w", err)
		}
		photo = link
	}
	item := lfModel.LostFound{
		Type:        req.Type,
		Description: req.Description,
		Address:     req.Address,
		Photo:       photo,
		Creator:     &creator,
		CreatorId:   creator.ID,
	}
	if err := db.Save(&item).Error; err != nil {
		return lfModel.LostFound{}, err
	}
	return item, nil
}

// GetLostFoundList returns lost/found items with optional filters
// filters: type (string), address_name (string), page (string), limit (string)
// It also returns how many of ALL matching items are already returned (someone
// collected them, i.e. claimer_name is filled), for the header counts.
func GetLostFoundList(filters map[string]string) ([]lfModel.LostFound, int64, int64, error) {
	db := database.GetDB()
	q := db.Model(&lfModel.LostFound{})
	if t, ok := filters["type"]; ok && t != "" {
		q = q.Where("type = ?", t)
	}
	if name, ok := filters["address_name"]; ok && name != "" {
		// The Address struct is embedded with no column prefix, so its Name
		// field is just the "name" column, not "address_name" — and this is
		// MySQL, which has no ILIKE operator at all, so this filter 500'd on
		// every use. LOWER()+LIKE gives the same case-insensitive match.
		q = q.Where("LOWER(name) LIKE ?", "%"+strings.ToLower(name)+"%")
	}
	// pagination
	limit := 10
	page := 0
	if v, ok := filters["limit"]; ok && v != "" {
		if i, err := strconv.Atoi(v); err == nil && i > 0 {
			limit = i
		}
	}
	if v, ok := filters["page"]; ok && v != "" {
		if i, err := strconv.Atoi(v); err == nil && i >= 0 {
			page = i
		}
	}
	var total, returned int64
	q.Session(&gorm.Session{}).Count(&total)
	q.Session(&gorm.Session{}).Where("claimer_name IS NOT NULL AND TRIM(claimer_name) <> ?", "").Count(&returned)
	var items []lfModel.LostFound
	if err := q.Session(&gorm.Session{}).Preload("Creator", taggerFields).Order("created_at DESC").Limit(limit).Offset(page * limit).Find(&items).Error; err != nil {
		return nil, 0, 0, err
	}
	return items, total, returned, nil
}

// GetLostFoundByID returns a single record by id
func GetLostFoundByID(id uint) (lfModel.LostFound, error) {
	db := database.GetDB()
	var item lfModel.LostFound
	if err := db.Preload("Creator", taggerFields).First(&item, id).Error; err != nil {
		return lfModel.LostFound{}, err
	}
	return item, nil
}

// taggerFields limits the "Tagged by" person attached to an item to the three
// fields the screens show (name and username) - the creator used to never be
// attached at all, so every item read "Tagged by: Unknown", and attaching the
// whole account would hand every viewer of the registry the tagger's contact
// details and more.
func taggerFields(db *gorm.DB) *gorm.DB {
	return db.Select("id", "firstname", "lastname", "user_name")
}

// ClaimLostFound sets claimer details on a record if not yet claimed
func ClaimLostFound(id uint, claim lfModel.ClaimRequest) (lfModel.LostFound, error) {
	if err := claim.Validate(); err != nil {
		return lfModel.LostFound{}, err
	}
	db := database.GetDB()
	var item lfModel.LostFound
	if err := db.First(&item, id).Error; err != nil {
		return lfModel.LostFound{}, err
	}
	// Atomic conditional update instead of a read-then-write check: two
	// concurrent claims on the same item used to both pass the "not yet
	// claimed" read before either write landed, so the second claim silently
	// overwrote the first claimant's name/phone.
	result := db.Model(&lfModel.LostFound{}).
		Where("id = ? AND claimer_name = '' AND claimer_phone = ''", id).
		Updates(map[string]interface{}{"claimer_name": claim.Name, "claimer_phone": claim.Phone})
	if result.Error != nil {
		return lfModel.LostFound{}, result.Error
	}
	if result.RowsAffected == 0 {
		return lfModel.LostFound{}, fmt.Errorf("item already claimed")
	}
	item.ClaimerName = claim.Name
	item.ClaimerPhone = claim.Phone
	return item, nil
}
