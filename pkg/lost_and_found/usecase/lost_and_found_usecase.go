package usecase

import (
	"fmt"
	"log"
	"strconv"
	"strings"

	"github.com/ksf-service/config/database"
	lfModel "github.com/ksf-service/pkg/lost_and_found/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/misc"
	"github.com/ksf-service/utils/safego"
)

// CreateLostFound stores a lost/found item and uploads photo async
func CreateLostFound(req lfModel.LostFoundRequest, creator userModel.Users) (lfModel.LostFound, error) {
	db := database.GetDB()
	item := lfModel.LostFound{
		Type:        req.Type,
		Description: req.Description,
		Address:     req.Address,
		Photo:       "",
		Creator:     &creator,
		CreatorId:   creator.ID,
	}
	if err := db.Save(&item).Error; err != nil {
		return lfModel.LostFound{}, err
	}
	// async image upload if provided
	if req.Photo != "" {
		go func(id uint, b64 string) {
			defer safego.Recover("usecase.CreateLostFound")

			data, contentType, err := misc.ParseBase64Image(b64)
			if err != nil {
				log.Println("error parsing base64 image:", err)
				return
			}
			link, err := misc.UploadItemToS3(data, contentType)
			if err != nil {
				log.Println("error uploading image to S3:", err)
				return
			}
			// update record with photo link
			var rec lfModel.LostFound
			if err := db.First(&rec, id).Error; err != nil {
				log.Println("error refetching record:", err)
				return
			}
			rec.Photo = link
			if err := db.Save(&rec).Error; err != nil {
				log.Println("error saving photo link:", err)
				return
			}
		}(item.ID, req.Photo)
	}
	return item, nil
}

// GetLostFoundList returns lost/found items with optional filters
// filters: type (string), address_name (string), page (string), limit (string)
func GetLostFoundList(filters map[string]string) ([]lfModel.LostFound, int64, error) {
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
	var total int64
	q.Count(&total)
	var items []lfModel.LostFound
	if err := q.Order("created_at DESC").Limit(limit).Offset(page * limit).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// GetLostFoundByID returns a single record by id
func GetLostFoundByID(id uint) (lfModel.LostFound, error) {
	db := database.GetDB()
	var item lfModel.LostFound
	if err := db.First(&item, id).Error; err != nil {
		return lfModel.LostFound{}, err
	}
	return item, nil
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
