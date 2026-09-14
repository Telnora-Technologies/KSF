package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	"github.com/ksf-service/pkg/workforce/usecase"
	"github.com/ksf-service/utils/misc"
	req "github.com/ksf-service/utils/http"
)

// WorkforceHandler handles HTTP requests
func CreateWorkForce(w http.ResponseWriter, r *http.Request) {
	workforce := workforceModel.Workforce{}
	req.GetRequestBody(r, &workforce)
	err := workforce.ValidateCreateWorkforce()
	user := req.GetLoggedInUser(r)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	workforce.Creator = &user
	work, err := usecase.CreateWorkForce(workforce)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "workforce created successfully", http.StatusCreated)
}

func CreateDept(w http.ResponseWriter, r *http.Request) {
	dept := workforceModel.Departments{}
	req.GetRequestBody(r, &dept)
	err := dept.ValidateCreateDepartment()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	dept.Creator = &user
	work, err := usecase.CreateDepartment(dept)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "department created successfully", http.StatusCreated)
}

func CreateRegion(w http.ResponseWriter, r *http.Request) {
	region := workforceModel.WorkForceRegion{}
	req.GetRequestBody(r, &region)
	err := region.ValidateCreateRegion()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	region.Creator = &user
	work, err := usecase.CreateWorkforceRegion(region)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "region created successfully", http.StatusCreated)
}

func GetAllWorkForce(w http.ResponseWriter, r *http.Request) {
	work := usecase.GetAllWorkforce()
	req.SendSuccessResponse(w, true, work, "workforce retrieved successfully", http.StatusCreated)
}

func GetAllDept(w http.ResponseWriter, r *http.Request) {
	work := usecase.GetAllDept()
	req.SendSuccessResponse(w, true, work, "department retrieved successfully", http.StatusCreated)
}

func GetAAllWorkforceRegion(w http.ResponseWriter, r *http.Request) {
	work := usecase.GetAllRegion()
	req.SendSuccessResponse(w, true, work, "regions retrieved successfully", http.StatusOK)
}

func GetDepartmentsByRegion(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	regionIdStr := vars["regionId"]
	regionId, err := strconv.ParseUint(regionIdStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid region id", http.StatusBadRequest)
		return
	}
	depts, err := usecase.GetDepartmentsByRegion(uint(regionId))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, depts, "departments retrieved successfully", http.StatusOK)
}

func UpdateWorkforce(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	var updates map[string]interface{}
	req.GetRequestBody(r, &updates)
	work, err := usecase.UpdateWorkforce(uint(id), updates)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "workforce updated successfully", http.StatusOK)
}

func UpdateDepartment(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	var updates map[string]interface{}
	req.GetRequestBody(r, &updates)
	dept, err := usecase.UpdateDepartment(uint(id), updates)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, dept, "department updated successfully", http.StatusOK)
}

func UpdateRegion(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	var updates map[string]interface{}
	req.GetRequestBody(r, &updates)
	region, err := usecase.UpdateRegion(uint(id), updates)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, region, "region updated successfully", http.StatusOK)
}

func DeleteWorkforce(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	work, err := usecase.DeleteWorkforce(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "workforce deleted successfully", http.StatusOK)
}

func UploadWorkforceCSV(w http.ResponseWriter, r *http.Request) {
	err := r.ParseMultipartForm(10 << 20) // 10 MB
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	departmentIDStr := r.FormValue("department_id")
	regionIDStr := r.FormValue("workforce_region_id")
	if departmentIDStr == "" || regionIDStr == "" {
		req.SendSuccessResponse(w, false, nil, "department_id and workforce_region_id are required", http.StatusBadRequest)
		return
	}
	departmentID, err := strconv.ParseUint(departmentIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid department_id", http.StatusBadRequest)
		return
	}
	regionID, err := strconv.ParseUint(regionIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid workforce_region_id", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)

	file, _, err := r.FormFile("csvFile")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	defer file.Close()

	userIDs, err := misc.ReadWorkforceCSVUserIDs(file)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	result, err := usecase.CreateWorkforceFromCSV(userIDs, uint(departmentID), uint(regionID), user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, result, "workforce uploaded successfully", http.StatusCreated)
}
