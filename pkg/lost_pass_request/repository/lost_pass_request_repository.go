package repository

import (
	"fmt"
	"strconv"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/lost_pass_request/model"
	"github.com/ksf-service/utils/exception"
)

// CreateLostPassRequest creates a new lost pass request in the database
func CreateLostPassRequest(req model.LostPassRequest) (model.LostPassRequest, error) {
	db := database.GetDB()

	// Create the record (only set CreatorID, not the Creator relationship)
	if err := db.Create(&req).Error; err != nil {
		return model.LostPassRequest{}, exception.HandleDBError(err)
	}

	// Verify the record was created by checking if ID was set
	if req.ID == 0 {
		return model.LostPassRequest{}, fmt.Errorf("failed to create lost pass request: ID not set")
	}

	// Reload the record with relationships
	if err := db.Preload("Creator").Preload("ApprovedBy").First(&req, req.ID).Error; err != nil {
		return model.LostPassRequest{}, exception.HandleDBError(err)
	}
	return req, nil
}

// GetLostPassRequestByID retrieves a lost pass request by ID
func GetLostPassRequestByID(id uint) (model.LostPassRequest, error) {
	db := database.GetDB()
	var req model.LostPassRequest
	if err := db.Preload("Creator").Preload("ApprovedBy").First(&req, id).Error; err != nil {
		return model.LostPassRequest{}, exception.HandleDBError(err)
	}
	return req, nil
}

// GetLostPassRequestByPassNumber retrieves a lost pass request by pass number
func GetLostPassRequestByPassNumber(passNumber string) (model.LostPassRequest, error) {
	db := database.GetDB()
	var req model.LostPassRequest
	if err := db.Preload("Creator").Preload("ApprovedBy").Where("pass_number = ?", passNumber).First(&req).Error; err != nil {
		return model.LostPassRequest{}, exception.HandleDBError(err)
	}
	return req, nil
}

// GetLostPassRequestList retrieves lost pass requests with optional filters
// and pagination. creatorIDs, when non-nil, scopes results to requests
// filed by one of those users — nil means unscoped (Admin/Gideon).
func GetLostPassRequestList(filters map[string]string, creatorIDs []uint) ([]model.LostPassRequest, int64, error) {
	db := database.GetDB()
	q := db.Model(&model.LostPassRequest{})

	if creatorIDs != nil {
		q = q.Where("creator_id IN ?", creatorIDs)
	}

	// Apply filters
	if status, ok := filters["status"]; ok && status != "" {
		q = q.Where("status = ?", status)
	}
	if passType, ok := filters["pass_type"]; ok && passType != "" {
		q = q.Where("pass_type = ?", passType)
	}
	if passNumber, ok := filters["pass_number"]; ok && passNumber != "" {
		q = q.Where("pass_number ILIKE ?", "%"+passNumber+"%")
	}

	// Pagination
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
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	var requests []model.LostPassRequest
	if err := q.Preload("Creator").Preload("ApprovedBy").Order("created_at DESC").Limit(limit).Offset(page * limit).Find(&requests).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	return requests, total, nil
}

// UpdateLostPassRequest updates a lost pass request
func UpdateLostPassRequest(req model.LostPassRequest) (model.LostPassRequest, error) {
	db := database.GetDB()
	if err := db.Save(&req).Error; err != nil {
		return model.LostPassRequest{}, err
	}
	return req, nil
}

// GetLostPassRequestsByStatus retrieves lost pass requests by status
func GetLostPassRequestsByStatus(status string, limit, page int) ([]model.LostPassRequest, int64, error) {
	db := database.GetDB()
	var requests []model.LostPassRequest
	var total int64

	q := db.Model(&model.LostPassRequest{}).Where("status = ?", status)
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	if err := q.Preload("Creator").Preload("ApprovedBy").Order("created_at DESC").Limit(limit).Offset(page * limit).Find(&requests).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	return requests, total, nil
}

// GetLostPassRequestsByCreator retrieves lost pass requests created by a specific user
func GetLostPassRequestsByCreator(creatorID uint, limit, page int) ([]model.LostPassRequest, int64, error) {
	db := database.GetDB()
	var requests []model.LostPassRequest
	var total int64

	q := db.Model(&model.LostPassRequest{}).Where("creator_id = ?", creatorID)
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	if err := q.Preload("Creator").Preload("ApprovedBy").Order("created_at DESC").Limit(limit).Offset(page * limit).Find(&requests).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	return requests, total, nil
}
