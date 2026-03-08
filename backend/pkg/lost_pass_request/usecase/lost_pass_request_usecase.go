package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/pkg/lost_pass_request/model"
	"github.com/ksf-service/pkg/lost_pass_request/repository"
	userModel "github.com/ksf-service/pkg/users/model"
)

// CreateLostPassRequest creates a new lost pass request
func CreateLostPassRequest(payload model.CreateLostPassRequestPayload, creator userModel.Users) (model.LostPassRequest, error) {
	if err := payload.Validate(); err != nil {
		return model.LostPassRequest{}, err
	}

	req := model.LostPassRequest{
		PassNumber:  payload.PassNumber,
		PassType:    payload.PassType,
		Description: payload.Description,
		ReportedAt:  time.Now(),
		Status:      "Pending",
		CreatorID:   creator.ID,
		// Don't set Creator relationship - only set CreatorID to avoid GORM issues
	}

	return repository.CreateLostPassRequest(req)
}

// GetLostPassRequestByID retrieves a lost pass request by ID
func GetLostPassRequestByID(id uint) (model.LostPassRequest, error) {
	return repository.GetLostPassRequestByID(id)
}

// GetLostPassRequestByPassNumber retrieves a lost pass request by pass number
func GetLostPassRequestByPassNumber(passNumber string) (model.LostPassRequest, error) {
	return repository.GetLostPassRequestByPassNumber(passNumber)
}

// GetLostPassRequestList retrieves lost pass requests with filters and pagination
func GetLostPassRequestList(filters map[string]string) ([]model.LostPassRequest, int64, error) {
	return repository.GetLostPassRequestList(filters)
}

// ApproveLostPassRequest approves a lost pass request
func ApproveLostPassRequest(id uint, payload model.ApproveLostPassRequestPayload, approver userModel.Users) (model.LostPassRequest, error) {
	if err := payload.Validate(); err != nil {
		return model.LostPassRequest{}, err
	}

	req, err := repository.GetLostPassRequestByID(id)
	if err != nil {
		return model.LostPassRequest{}, err
	}

	if req.Status != "Pending" {
		return model.LostPassRequest{}, fmt.Errorf("can only approve pending requests")
	}

	req.Status = "Approved"
	req.ApprovalNotes = payload.ApprovalNotes
	req.ApprovedByID = &approver.ID
	req.ApprovedBy = &approver
	req.UpdatedAt = time.Now()

	return repository.UpdateLostPassRequest(req)
}

// RejectLostPassRequest rejects a lost pass request
func RejectLostPassRequest(id uint, payload model.RejectLostPassRequestPayload, rejector userModel.Users) (model.LostPassRequest, error) {
	if err := payload.Validate(); err != nil {
		return model.LostPassRequest{}, err
	}

	req, err := repository.GetLostPassRequestByID(id)
	if err != nil {
		return model.LostPassRequest{}, err
	}

	if req.Status != "Pending" {
		return model.LostPassRequest{}, fmt.Errorf("can only reject pending requests")
	}

	req.Status = "Rejected"
	req.RejectionReason = payload.RejectionReason
	req.ApprovedByID = &rejector.ID
	req.ApprovedBy = &rejector
	req.UpdatedAt = time.Now()

	return repository.UpdateLostPassRequest(req)
}

// ResolveLostPassRequest marks a lost pass request as resolved
func ResolveLostPassRequest(id uint, payload model.ResolveLostPassRequestPayload) (model.LostPassRequest, error) {
	if err := payload.Validate(); err != nil {
		return model.LostPassRequest{}, err
	}

	req, err := repository.GetLostPassRequestByID(id)
	if err != nil {
		return model.LostPassRequest{}, err
	}

	if req.Status != "Approved" {
		return model.LostPassRequest{}, fmt.Errorf("can only resolve approved requests")
	}

	req.Status = "Resolved"
	req.ReplacementIssued = payload.ReplacementIssued
	if payload.ReplacementIssued {
		now := time.Now()
		req.ReplacementDate = &now
	}
	req.UpdatedAt = time.Now()

	return repository.UpdateLostPassRequest(req)
}

// GetLostPassRequestsByStatus retrieves lost pass requests by status
func GetLostPassRequestsByStatus(status string, limit, page int) ([]model.LostPassRequest, int64, error) {
	return repository.GetLostPassRequestsByStatus(status, limit, page)
}

// GetLostPassRequestsByCreator retrieves lost pass requests created by a specific user
func GetLostPassRequestsByCreator(creatorID uint, limit, page int) ([]model.LostPassRequest, int64, error) {
	return repository.GetLostPassRequestsByCreator(creatorID, limit, page)
}
