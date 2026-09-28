package api

import (
	"net/http"
	"strconv"

	acModel "github.com/ksf-service/pkg/access_control/model"
	"github.com/ksf-service/pkg/access_control/usecase"
	req "github.com/ksf-service/utils/http"
)

func CreateVipMember(w http.ResponseWriter, r *http.Request) {
	var body acModel.VipMemberRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	member, err := usecase.CreateVipMember(body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, member, "VIP member registered successfully", http.StatusCreated)
}

func GetAllVipMembers(w http.ResponseWriter, r *http.Request) {
	members, err := usecase.GetAllVipMembers()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, members, "VIP members retrieved successfully", http.StatusOK)
}

func SearchVipMembers(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	search := r.URL.Query().Get("search")
	members, total, err := usecase.SearchVipMembers(page, limit, search)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"vip_members": members, "total": total}, "VIP members retrieved successfully", http.StatusOK)
}

func GetVipMemberByID(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	member, err := usecase.GetVipMemberByID(uint(id64))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, member, "VIP member retrieved successfully", http.StatusOK)
}

func UpdateVipMember(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	var body acModel.VipMemberRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	member, err := usecase.UpdateVipMember(uint(id64), body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, member, "VIP member updated successfully", http.StatusOK)
}

func DeleteVipMember(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	if err := usecase.DeleteVipMember(uint(id64), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "VIP member removed successfully", http.StatusOK)
}

func FlagVipMember(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	type body struct {
		Reason string `json:"reason"`
	}
	b := body{}
	req.GetRequestBody(r, &b)
	member, err := usecase.FlagVipMember(uint(id64), b.Reason, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, member, "VIP member flagged", http.StatusOK)
}

func UnflagVipMember(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	member, err := usecase.UnflagVipMember(uint(id64), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, member, "VIP member unflagged", http.StatusOK)
}

func CheckInVipMember(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	visit, err := usecase.CheckInVip(uint(id64), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, visit, "VIP checked in", http.StatusOK)
}

func CheckOutVipMember(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	visit, err := usecase.CheckOutVip(uint(id64), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, visit, "VIP checked out", http.StatusOK)
}

func GetVipVisitHistory(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP member id", http.StatusBadRequest)
		return
	}
	visits, err := usecase.GetVipVisitHistory(uint(id64))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, visits, "VIP visit history retrieved successfully", http.StatusOK)
}

// GetVipVisitReport returns the cross-VIP visit summary: how many times each
// VIP has come in, their last visit, and whether they're on premises now.
func GetVipVisitReport(w http.ResponseWriter, r *http.Request) {
	report, err := usecase.GetVipVisitReport()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, report, "VIP visit report retrieved successfully", http.StatusOK)
}
