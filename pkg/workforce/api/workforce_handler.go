package api

import (
	"log"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	"github.com/ksf-service/pkg/workforce/usecase"
	req "github.com/ksf-service/utils/http"
)

// createWorkforceRequest is an outside person: their details plus the department and
// branch (location) the ID is issued for. There is no app user in this request.
type createWorkforceRequest struct {
	workforceModel.PersonDetails
	DepartmentId uint `json:"department_id"`
	LocationId   uint `json:"location_id"`
}

// WorkforceHandler handles HTTP requests
func CreateWorkForce(w http.ResponseWriter, r *http.Request) {
	var body createWorkforceRequest
	req.GetRequestBody(r, &body)
	if body.DepartmentId == 0 || body.LocationId == 0 {
		req.SendSuccessResponse(w, false, nil, "Choose a department and a branch.", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	work, err := usecase.AssignWorkforceID(body.DepartmentId, body.LocationId, body.PersonDetails, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "workforce created successfully", http.StatusCreated)
}

func CreateDept(w http.ResponseWriter, r *http.Request) {
	dept := workforceModel.Departments{}
	req.GetRequestBody(r, &dept)
	dept.ID = 0 // a new department, never an overwrite of an existing one
	err := dept.ValidateCreateDepartment()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	dept.Creator = &user
	dept.CreatorId = user.ID
	work, err := usecase.CreateDepartment(dept)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "department created successfully", http.StatusCreated)
}

func CreateLocation(w http.ResponseWriter, r *http.Request) {
	location := workforceModel.Location{}
	req.GetRequestBody(r, &location)
	location.ID = 0 // a new location, never an overwrite of an existing one
	if location.Type == "" {
		location.Type = "OPERATIONAL_REGION"
	}
	err := location.ValidateCreateLocation()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	location.Creator = &user
	location.CreatorId = user.ID
	loc, err := usecase.CreateLocation(location)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, loc, "location created successfully", http.StatusCreated)
}

func CreateOrganization(w http.ResponseWriter, r *http.Request) {
	org := workforceModel.Organization{}
	req.GetRequestBody(r, &org)
	org.ID = 0 // a new organisation, never an overwrite of an existing one
	err := org.ValidateCreateOrganization()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	org.Creator = &user
	org.CreatorId = user.ID
	saved, err := usecase.CreateOrganization(org)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, saved, "organization created successfully", http.StatusCreated)
}

func GetAllWorkForce(w http.ResponseWriter, r *http.Request) {
	work := usecase.GetAllWorkforce()
	req.SendSuccessResponse(w, true, work, "workforce retrieved successfully", http.StatusCreated)
}

func GetAllDept(w http.ResponseWriter, r *http.Request) {
	work := usecase.GetAllDept()
	req.SendSuccessResponse(w, true, work, "department retrieved successfully", http.StatusCreated)
}

func GetAllLocations(w http.ResponseWriter, r *http.Request) {
	work := usecase.GetAllLocation()
	req.SendSuccessResponse(w, true, work, "locations retrieved successfully", http.StatusOK)
}

func GetAllOrganizations(w http.ResponseWriter, r *http.Request) {
	work := usecase.GetAllOrganization()
	req.SendSuccessResponse(w, true, work, "organizations retrieved successfully", http.StatusOK)
}

func SearchWorkforce(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	search := r.URL.Query().Get("search")
	work, total, err := usecase.SearchWorkforce(page, limit, search)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"workforce": work, "total": total}, "workforce retrieved successfully", http.StatusOK)
}

func SearchDepartments(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	search := r.URL.Query().Get("search")
	depts, total, err := usecase.SearchDepartments(page, limit, search)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"departments": depts, "total": total}, "departments retrieved successfully", http.StatusOK)
}

func SearchOrganizations(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	search := r.URL.Query().Get("search")
	orgs, total, err := usecase.SearchOrganizations(page, limit, search)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"organizations": orgs, "total": total}, "organizations retrieved successfully", http.StatusOK)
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
	work, err := usecase.UpdateWorkforce(uint(id), updates, req.GetLoggedInUser(r))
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
	dept, err := usecase.UpdateDepartment(uint(id), updates, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, dept, "department updated successfully", http.StatusOK)
}

func UpdateLocation(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	var updates map[string]interface{}
	req.GetRequestBody(r, &updates)
	location, err := usecase.UpdateLocation(uint(id), updates, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, location, "location updated successfully", http.StatusOK)
}

func UpdateOrganization(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	var updates map[string]interface{}
	req.GetRequestBody(r, &updates)
	org, err := usecase.UpdateOrganization(uint(id), updates, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, org, "organization updated successfully", http.StatusOK)
}

// DeleteOrganization blocks the delete — never cascades — refusing with a
// clear message when departments or issued badges still reference it.
func DeleteOrganization(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	if err := usecase.DeleteOrganization(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "organization deleted successfully", http.StatusOK)
}

// DeleteDepartment blocks the delete — never cascades — refusing with a
// clear message when workforce members or issued badges still reference it.
func DeleteDepartment(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	if err := usecase.DeleteDepartment(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "department deleted successfully", http.StatusOK)
}

// DeleteLocation blocks the delete — never cascades — refusing with a clear
// message when workforce members, issued badges, or child locations still
// reference it.
func DeleteLocation(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	if err := usecase.DeleteLocation(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "location deleted successfully", http.StatusOK)
}

// DeleteWorkforce is "remove this person" — it revokes their ID (72h
// cooling-off, full history preserved) rather than deleting any row.
func DeleteWorkforce(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	req.GetRequestBody(r, &body)
	user := req.GetLoggedInUser(r)
	work, err := usecase.DeleteWorkforce(uint(id), user, body.Reason)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "workforce id revoked successfully", http.StatusOK)
}

func RevokeWorkforceId(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	req.GetRequestBody(r, &body)
	if body.Reason == "" {
		req.SendSuccessResponse(w, false, nil, "a revocation reason is required", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	work, err := usecase.RevokeWorkforceID(uint(id), body.Reason, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, work, "id revoked successfully", http.StatusOK)
}

func ListIdSlots(w http.ResponseWriter, r *http.Request) {
	orgIdStr := r.URL.Query().Get("organization_id")
	orgId, err := strconv.ParseUint(orgIdStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "organization_id is required", http.StatusBadRequest)
		return
	}
	slots, err := usecase.ListSlotsByOrganization(uint(orgId))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, slots, "id slots retrieved successfully", http.StatusOK)
}

func GetIdSlotHistory(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	idStr := vars["id"]
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	history, err := usecase.GetSlotHistory(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, history, "id history retrieved successfully", http.StatusOK)
}

func UploadWorkforceCSV(w http.ResponseWriter, r *http.Request) {
	err := r.ParseMultipartForm(10 << 20) // 10 MB
	if err != nil {
		// G7f: was the raw multipart-parser error (e.g. "multipart: NextPart: EOF").
		req.SendSuccessResponse(w, false, nil, "invalid upload - please choose a file and try again", http.StatusBadRequest)
		return
	}
	departmentIDStr := r.FormValue("department_id")
	locationIDStr := r.FormValue("location_id")
	if departmentIDStr == "" || locationIDStr == "" {
		req.SendSuccessResponse(w, false, nil, "department_id and location_id are required", http.StatusBadRequest)
		return
	}
	departmentID, err := strconv.ParseUint(departmentIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid department_id", http.StatusBadRequest)
		return
	}
	locationID, err := strconv.ParseUint(locationIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid location_id", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)

	file, _, err := r.FormFile("csvFile")
	if err != nil {
		// G7f: was the raw stdlib error (e.g. "http: no such file").
		req.SendSuccessResponse(w, false, nil, "no CSV file was found in the upload", http.StatusBadRequest)
		return
	}
	defer file.Close()

	people, err := usecase.ParseWorkforcePeopleCSV(file)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	job, err := usecase.CreateWorkforceFromCSV(people, uint(departmentID), uint(locationID), user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bulkjobUsecase.ToResponse(job), "workforce upload started", http.StatusAccepted)
}

// GetWorkforceUploadJobStatus lets the client poll progress/results for a
// job started by UploadWorkforceCSV.
func GetWorkforceUploadJobStatus(w http.ResponseWriter, r *http.Request) {
	jobId, err := strconv.ParseUint(mux.Vars(r)["job_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid job_id", http.StatusBadRequest)
		return
	}
	job, err := bulkjobUsecase.GetJob(uint(jobId), "workforce_assign", req.GetLoggedInUser(r).ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "job not found", http.StatusNotFound)
		return
	}
	req.SendSuccessResponse(w, true, bulkjobUsecase.ToResponse(job), "job status retrieved", http.StatusOK)
}
