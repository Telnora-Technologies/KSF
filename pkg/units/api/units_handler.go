package api

import (
	"net/http"
	"strconv"

	unitModel "github.com/ksf-service/pkg/units/model"
	unitUsecase "github.com/ksf-service/pkg/units/usecase"
	userrepo "github.com/ksf-service/pkg/users/repository"
	req "github.com/ksf-service/utils/http"
)

// UnitsHandler handles HTTP requests
func CreateUnit(w http.ResponseWriter, r *http.Request) {
	request := unitModel.Units{}
	req.GetRequestBody(r, &request)
	request.ID = 0 // a new unit, never an overwrite of an existing one
	admin := req.GetLoggedInUser(r)
	//validate
	request.CreatedBy = admin.ID
	unit, err := unitUsecase.CreateUnit(request, admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, unit, "Units retrieved successfully", 200)
}

func EditUnit(w http.ResponseWriter, r *http.Request) {
	request := unitModel.Units{}
	req.GetRequestBody(r, &request)
	admin := req.GetLoggedInUser(r)
	//validate
	unit, err := unitUsecase.EditUnit(request, admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, unit, "Units edited  successfully", 200)
}

func CreateSubUnit(w http.ResponseWriter, r *http.Request) {
	request := unitModel.SubUnits{}
	req.GetRequestBody(r, &request)
	request.ID = 0 // a new sub-unit, never an overwrite of an existing one
	//validate
	admin := req.GetLoggedInUser(r)
	//validate
	request.CreatedBy = admin.ID
	unit, err := unitUsecase.CreateSubUnit(request, admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, unit, "sub Units retrieved successfully", 200)
}

func EditSubUnit(w http.ResponseWriter, r *http.Request) {
	request := unitModel.SubUnits{}
	req.GetRequestBody(r, &request)
	admin := req.GetLoggedInUser(r)
	unit, err := unitUsecase.EditSubUnit(request, admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, unit, "sub Units edited successfully", 200)
}

func DeleteUniT(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")

	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if id == "" {
		req.SendSuccessResponse(w, false, nil, "UNIT ID is required", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid UNIT ID", http.StatusBadRequest)
		return
	}

	err = unitUsecase.DeleteUnit(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "unit deleted successfully", 200)
}

func DeleteSubUniT(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")

	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if id == "" {
		req.SendSuccessResponse(w, false, nil, "sub UNIT ID is required", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid sub UNIT ID", http.StatusBadRequest)
		return
	}

	err = unitUsecase.DeleteSubUnit(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "unit deleted successfully", 200)
}

func GetAllUnits(w http.ResponseWriter, r *http.Request) {
	req.SendSuccessResponse(w, true, unitUsecase.GetAllUnits(), "All units retrieved successfully", 200)
}

// GetUnitTypes returns the functional role names a unit's UnitType can be
// set to, so clients can populate a dropdown without hardcoding role names.
func GetUnitTypes(w http.ResponseWriter, r *http.Request) {
	req.SendSuccessResponse(w, true, unitModel.UnitTypes, "Unit types retrieved successfully", 200)
}

func GetAllSubUnits(w http.ResponseWriter, r *http.Request) {
	req.SendSuccessResponse(w, true, unitUsecase.GetAllSubUnits(), "All units retrieved successfully", 200)
}

func AttachUnitsToUser(w http.ResponseWriter, r *http.Request) {
	request := unitModel.AttachUnitsRequest{}
	req.GetRequestBody(r, &request)
	user, err := unitUsecase.AttachUnitsToUser(request.UserId, request.Units, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, user, "Units attached successfully", 200)
}

func AttachSubUnitsToUser(w http.ResponseWriter, r *http.Request) {
	request := unitModel.AttachUnitsRequest{}
	req.GetRequestBody(r, &request)
	user, err := unitUsecase.AttachSubUnitsToUser(request.UserId, request.Units, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, user, "Sub Units attached successfully", 200)
}

func GetUserByUnit(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")

	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if id == "" {
		req.SendSuccessResponse(w, false, nil, "UNIT ID is required", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid UNIT ID", http.StatusBadRequest)
		return
	}

	users, total, err := unitUsecase.GetusersByUnit(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"total": total, "users": users}, "Users retrieved successfully", 200)
}

func GetUserBySubUnit(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")

	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if id == "" {
		req.SendSuccessResponse(w, false, nil, "UNIT ID is required", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid UNIT ID", http.StatusBadRequest)
		return
	}

	users, total, err := unitUsecase.GetusersBySubUnit(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"total": total, "users": users}, "Users retrieved successfully", 200)
}

// AssignUnitHead assigns a user as the head of a unit
func AssignUnitHead(w http.ResponseWriter, r *http.Request) {
	request := unitModel.AssignUnitHeadRequest{}
	req.GetRequestBody(r, &request)

	if request.UnitId == 0 {
		req.SendSuccessResponse(w, false, nil, "unit_id is required", http.StatusBadRequest)
		return
	}

	if request.UserId == 0 {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}

	admin := req.GetLoggedInUser(r)
	unit, err := unitUsecase.AssignUnitHead(request.UnitId, request.UserId, admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	// If unit has a unit head, fetch the user details
	response := make(map[string]interface{})
	response["unit"] = unit

	if unit.UnitHeadId != nil {
		unitHead, err := userrepo.GetUserById(*unit.UnitHeadId)
		if err == nil {
			response["unit_head"] = unitHead
		}
	}

	req.SendSuccessResponse(w, true, response, "Unit head assigned successfully", http.StatusOK)
}

// RemoveUnitHead removes the unit head from a unit
func RemoveUnitHead(w http.ResponseWriter, r *http.Request) {
	unitId, err := req.GetRequestParams(r, "unitId")
	if err != nil || unitId == "" {
		req.SendSuccessResponse(w, false, nil, "unit_id is required", http.StatusBadRequest)
		return
	}

	unitIdInt, err := strconv.Atoi(unitId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid unit_id", http.StatusBadRequest)
		return
	}

	admin := req.GetLoggedInUser(r)
	unit, err := unitUsecase.RemoveUnitHead(uint(unitIdInt), admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, unit, "Unit head removed successfully", http.StatusOK)
}

// RemoveUserFromUnit removes a user from a unit
func RemoveUserFromUnit(w http.ResponseWriter, r *http.Request) {
	userId, err := req.GetRequestParams(r, "userId")
	if err != nil || userId == "" {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}

	unitId, err := req.GetRequestParams(r, "unitId")
	if err != nil || unitId == "" {
		req.SendSuccessResponse(w, false, nil, "unit_id is required", http.StatusBadRequest)
		return
	}

	userIdInt, err := strconv.Atoi(userId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid user_id", http.StatusBadRequest)
		return
	}

	unitIdInt, err := strconv.Atoi(unitId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid unit_id", http.StatusBadRequest)
		return
	}

	admin := req.GetLoggedInUser(r)
	err = unitUsecase.RemoveUserFromUnit(uint(userIdInt), uint(unitIdInt), admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "User removed from unit successfully", http.StatusOK)
}

// RemoveUserFromSubUnit removes a user from a sub-unit
func RemoveUserFromSubUnit(w http.ResponseWriter, r *http.Request) {
	userId, err := req.GetRequestParams(r, "userId")
	if err != nil || userId == "" {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}

	subUnitId, err := req.GetRequestParams(r, "subUnitId")
	if err != nil || subUnitId == "" {
		req.SendSuccessResponse(w, false, nil, "sub_unit_id is required", http.StatusBadRequest)
		return
	}

	userIdInt, err := strconv.Atoi(userId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid user_id", http.StatusBadRequest)
		return
	}

	subUnitIdInt, err := strconv.Atoi(subUnitId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid sub_unit_id", http.StatusBadRequest)
		return
	}

	admin := req.GetLoggedInUser(r)
	err = unitUsecase.RemoveUserFromSubUnit(uint(userIdInt), uint(subUnitIdInt), admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "User removed from sub-unit successfully", http.StatusOK)
}
