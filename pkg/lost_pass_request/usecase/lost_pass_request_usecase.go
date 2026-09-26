package usecase

import (
	"fmt"
	"time"

	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	"github.com/ksf-service/pkg/lost_pass_request/model"
	"github.com/ksf-service/pkg/lost_pass_request/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
)

// authorizeLostPassAction enforces that a lost-pass request can only be
// approved/rejected/resolved by the requester's own Unit Head, or by
// Admin/Gideon — never by the person who filed it. Had no check at all:
// any Unit Head anywhere in the org (not just the requester's own) could
// approve/reject/resolve it, including their own request.
func authorizeLostPassAction(actor userModel.Users, req model.LostPassRequest) error {
	if actor.ID == req.CreatorID {
		return fmt.Errorf("you cannot act on your own lost-pass request — your unit head, admin, or gideon must review it")
	}
	return userUsecase.AuthorizeActingOnUser(actor, req.CreatorID)
}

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
// G7: this had no scoping at all - any of the 10 roles could read any other
// person's lost-pass request just by walking ids. Same visibility rule
// GetLostPassRequestList already uses: the requester themselves, or anyone
// VisibleUserIds says the actor may see (Admin/Gideon unrestricted, a Unit
// Head's own unit, a Team Lead's own currently-led team).
func GetLostPassRequestByID(id uint, actor userModel.Users) (model.LostPassRequest, error) {
	item, err := repository.GetLostPassRequestByID(id)
	if err != nil {
		return model.LostPassRequest{}, err
	}
	if item.CreatorID == actor.ID {
		return item, nil
	}
	memberIDs, unrestricted, err := userUsecase.VisibleUserIds(actor)
	if err != nil {
		return model.LostPassRequest{}, err
	}
	if unrestricted {
		return item, nil
	}
	for _, mid := range memberIDs {
		if mid == item.CreatorID {
			return item, nil
		}
	}
	return model.LostPassRequest{}, fmt.Errorf("you are not authorized to view this lost-pass request")
}

// GetLostPassRequestByPassNumber retrieves a lost pass request by pass number
func GetLostPassRequestByPassNumber(passNumber string) (model.LostPassRequest, error) {
	return repository.GetLostPassRequestByPassNumber(passNumber)
}

// GetLostPassRequestList retrieves lost pass requests with filters and
// pagination. Previously unscoped by caller at all — any of the 10 roles
// could browse every unit's requests. Admin/Gideon still see everything;
// a Unit Head only sees requests filed by their own unit's members.
func GetLostPassRequestList(filters map[string]string, actor userModel.Users) ([]model.LostPassRequest, int64, error) {
	memberIDs, unrestricted, err := userUsecase.VisibleUserIds(actor)
	if err != nil {
		return nil, 0, err
	}
	if unrestricted {
		return repository.GetLostPassRequestList(filters, nil)
	}
	if len(memberIDs) == 0 {
		return []model.LostPassRequest{}, 0, nil
	}
	return repository.GetLostPassRequestList(filters, memberIDs)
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

	if err := authorizeLostPassAction(approver, req); err != nil {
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

	if err := authorizeLostPassAction(rejector, req); err != nil {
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

// ResolveLostPassRequest marks a lost pass request as resolved. Previously
// took no actor at all — no identity was captured for this step, let alone
// a self/unit check, and a replacement pass could be issued to a requester
// who'd since been blacklisted, with no check at any point in this path.
func ResolveLostPassRequest(id uint, payload model.ResolveLostPassRequestPayload, resolver userModel.Users) (model.LostPassRequest, error) {
	if err := payload.Validate(); err != nil {
		return model.LostPassRequest{}, err
	}

	req, err := repository.GetLostPassRequestByID(id)
	if err != nil {
		return model.LostPassRequest{}, err
	}

	if err := authorizeLostPassAction(resolver, req); err != nil {
		return model.LostPassRequest{}, err
	}

	if req.Status != "Approved" {
		return model.LostPassRequest{}, fmt.Errorf("can only resolve approved requests")
	}

	if payload.ReplacementIssued {
		if requester, err := userrepo.GetUserById(req.CreatorID); err == nil {
			fullName := requester.Firstname + " " + requester.Lastname
			if blacklisted, err := blacklistUsecase.IsBlacklistedByNameOrContact(fullName, requester.Contact); err != nil {
				return model.LostPassRequest{}, err
			} else if blacklisted {
				return model.LostPassRequest{}, fmt.Errorf("this individual is on the blacklist and cannot be issued a replacement pass")
			}
		}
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
