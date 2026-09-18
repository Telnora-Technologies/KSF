package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	bulkjobModel "github.com/ksf-service/pkg/bulkjob/model"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	workforceRepo "github.com/ksf-service/pkg/workforce/repository"
)

// WorkforceUseCase handles business logic
func CreateDepartment(dept workforceModel.Departments) (workforceModel.Departments, error) {
	var org workforceModel.Organization
	result := database.GetDB().First(&org, dept.OrganizationId)
	if result.Error != nil {
		return workforceModel.Departments{}, fmt.Errorf("organization not found")
	}

	err := dept.ValidateCreateDepartment()
	if err != nil {
		return workforceModel.Departments{}, err
	}

	dept.Organization = &org
	dep, err := workforceRepo.SaveOrUpdateDepartment(&dept)
	if err != nil {
		return workforceModel.Departments{}, err
	}
	return *dep, nil
}

// expectedParentType enforces the COUNTRY -> STATE -> CITY -> OPERATIONAL_REGION
// hierarchy: each type may only ever nest under its one direct parent type, and
// COUNTRY is always the root. Without this, ParentId's only prior check was
// "does a location with this id exist" — a CITY could be filed directly under
// another CITY, or under nothing, silently corrupting the hierarchy the whole
// point of this model is to represent.
func expectedParentType(t string) (string, bool) {
	switch t {
	case "COUNTRY":
		return "", false // no parent allowed
	case "STATE":
		return "COUNTRY", true
	case "CITY":
		return "STATE", true
	case "OPERATIONAL_REGION":
		return "CITY", true
	default:
		return "", false
	}
}

func validateLocationHierarchy(location *workforceModel.Location) error {
	wantParentType, needsParent := expectedParentType(location.Type)
	if !needsParent {
		if location.ParentId != nil {
			return fmt.Errorf("a %s location cannot have a parent location", location.Type)
		}
		return nil
	}
	if location.ParentId == nil {
		return fmt.Errorf("a %s location requires a %s parent", location.Type, wantParentType)
	}
	var parent workforceModel.Location
	if result := database.GetDB().First(&parent, *location.ParentId); result.Error != nil {
		return fmt.Errorf("parent location not found")
	}
	if parent.Type != wantParentType {
		return fmt.Errorf("a %s location's parent must be a %s, not a %s", location.Type, wantParentType, parent.Type)
	}
	return nil
}

func CreateLocation(location workforceModel.Location) (workforceModel.Location, error) {
	err := location.ValidateCreateLocation()
	if err != nil {
		return workforceModel.Location{}, err
	}
	if err := validateLocationHierarchy(&location); err != nil {
		return workforceModel.Location{}, err
	}

	loc, err := workforceRepo.SaveOrUpdateLocation(&location)
	if err != nil {
		return workforceModel.Location{}, err
	}
	return *loc, nil
}

func CreateOrganization(org workforceModel.Organization) (workforceModel.Organization, error) {
	err := org.ValidateCreateOrganization()
	if err != nil {
		return workforceModel.Organization{}, err
	}
	saved, err := workforceRepo.SaveOrUpdateOrganization(&org)
	if err != nil {
		return workforceModel.Organization{}, err
	}
	return *saved, nil
}

func GetAllWorkforce() []workforceModel.Workforce {
	db := database.GetDB()
	var work []workforceModel.Workforce
	db.Preload("Department").Preload("Location").Preload("User").Order("created_at DESC").Find(&work)
	return work
}

func GetAllDept() []workforceModel.Departments {
	db := database.GetDB()
	var work []workforceModel.Departments
	db.Preload("Organization").Order("created_at DESC").Find(&work)
	return work
}

func GetAllLocation() []workforceModel.Location {
	db := database.GetDB()
	var locations []workforceModel.Location
	db.Preload("Parent").Order("created_at DESC").Find(&locations)
	return locations
}

func GetAllOrganization() []workforceModel.Organization {
	db := database.GetDB()
	var orgs []workforceModel.Organization
	db.Order("created_at DESC").Find(&orgs)
	return orgs
}

// clampPage/clampLimit mirror the Users search reference (admin_usecase.go
// SearchUsers): page defaults to 1, limit defaults to 25 and is capped at 100.
func clampPage(page int) int {
	if page <= 0 {
		return 1
	}
	return page
}

func clampLimit(limit int) int {
	if limit <= 0 || limit > 100 {
		return 25
	}
	return limit
}

// SearchWorkforce is the paginated, server-side-searched counterpart to
// GetAllWorkforce — same additive pattern as SearchUsers, added alongside
// the existing unpaginated endpoint rather than changing it.
func SearchWorkforce(page, limit int, search string) ([]workforceModel.Workforce, int64, error) {
	db := database.GetDB()
	page = clampPage(page)
	limit = clampLimit(limit)

	query := db.Model(&workforceModel.Workforce{})
	if search != "" {
		query = query.Where("label LIKE ?", "%"+search+"%")
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var work []workforceModel.Workforce
	err := query.Preload("Department").Preload("Location").Preload("User").
		Order("created_at DESC").Limit(limit).Offset((page - 1) * limit).Find(&work).Error
	return work, total, err
}

// SearchDepartments is the paginated, server-side-searched counterpart to
// GetAllDept.
func SearchDepartments(page, limit int, search string) ([]workforceModel.Departments, int64, error) {
	db := database.GetDB()
	page = clampPage(page)
	limit = clampLimit(limit)

	query := db.Model(&workforceModel.Departments{})
	if search != "" {
		like := "%" + search + "%"
		query = query.Where("name LIKE ? OR expression LIKE ?", like, like)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var depts []workforceModel.Departments
	err := query.Preload("Organization").Order("created_at DESC").
		Limit(limit).Offset((page - 1) * limit).Find(&depts).Error
	return depts, total, err
}

// SearchOrganizations is the paginated, server-side-searched counterpart to
// GetAllOrganization.
func SearchOrganizations(page, limit int, search string) ([]workforceModel.Organization, int64, error) {
	db := database.GetDB()
	page = clampPage(page)
	limit = clampLimit(limit)

	query := db.Model(&workforceModel.Organization{})
	if search != "" {
		like := "%" + search + "%"
		query = query.Where("name LIKE ? OR code LIKE ?", like, like)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var orgs []workforceModel.Organization
	err := query.Order("created_at DESC").Limit(limit).Offset((page - 1) * limit).Find(&orgs).Error
	return orgs, total, err
}

// UpdateWorkforce intentionally has no editable fields. A Workforce record's
// identity (User/Department/Location/Organization), its Label, and its
// IsActive lifecycle state are never settable through a generic update:
// Label must always match the slot that issued it (see AssignWorkforceID),
// and IsActive only ever changes through AssignWorkforceID/RevokeWorkforceID
// so the ID slot lifecycle can't be bypassed. There is currently nothing
// else on the model an admin is meant to freely edit, so this returns an
// explicit error instead of silently reporting success for a no-op save —
// callers needing to change who holds an ID must use Revoke + reassign.
func UpdateWorkforce(id uint, updates map[string]interface{}) (*workforceModel.Workforce, error) {
	if _, err := workforceRepo.GetWorkforceById(id); err != nil {
		return nil, err
	}
	return nil, fmt.Errorf("workforce records have no editable fields; use revoke and reassign to change the ID holder")
}

func UpdateDepartment(id uint, updates map[string]interface{}) (*workforceModel.Departments, error) {
	dept, err := workforceRepo.GetDepartmentById(id)
	if err != nil {
		return nil, err
	}
	if name, ok := updates["name"].(string); ok {
		dept.Name = name
	}
	if code, ok := updates["expression"].(string); ok {
		dept.Expression = code
	}
	if dept.Name == "" || dept.Expression == "" {
		return nil, fmt.Errorf("name and expression are required")
	}
	dept.UpdatedAt = time.Now()
	err = workforceRepo.UpdateDepartment(dept)
	return dept, err
}

func UpdateLocation(id uint, updates map[string]interface{}) (*workforceModel.Location, error) {
	location, err := workforceRepo.GetLocationById(id)
	if err != nil {
		return nil, err
	}
	if name, ok := updates["name"].(string); ok {
		location.Name = name
	}
	if code, ok := updates["expression"].(string); ok {
		location.Expression = code
	}
	if location.Name == "" || location.Expression == "" {
		return nil, fmt.Errorf("name and expression are required")
	}

	// Type is only changeable if nothing already depends on this location's
	// current position in the hierarchy — otherwise existing children would
	// silently point at a parent whose type no longer matches what they
	// require (e.g. a CITY with real OPERATIONAL_REGION children becoming a
	// STATE, orphaning the hierarchy those children assume).
	if newType, ok := updates["type"].(string); ok && newType != location.Type {
		var childCount int64
		database.GetDB().Model(&workforceModel.Location{}).Where("parent_id = ?", location.ID).Count(&childCount)
		if childCount > 0 {
			return nil, fmt.Errorf("cannot change type: %d location(s) already exist under this one", childCount)
		}
		location.Type = newType
	}
	if rawParentId, ok := updates["parent_id"]; ok {
		if rawParentId == nil {
			location.ParentId = nil
		} else if parentIdFloat, ok := rawParentId.(float64); ok {
			parentId := uint(parentIdFloat)
			location.ParentId = &parentId
		}
	}
	if err := validateLocationHierarchy(location); err != nil {
		return nil, err
	}

	location.UpdatedAt = time.Now()
	err = workforceRepo.UpdateLocation(location)
	return location, err
}

// DeleteWorkforce is the "remove this person" action. Per the approved ID
// lifecycle, this never destroys the ID — it revokes the person's current
// slot (starting the 72h cooling-off period) and marks the Workforce row
// inactive. The row itself is kept (not hard-deleted) since it's now part
// of the slot's permanent assignment history.
func DeleteWorkforce(id uint, actor userModel.Users, reason string) (*workforceModel.Workforce, error) {
	if reason == "" {
		reason = "Removed from workforce"
	}
	return RevokeWorkforceID(id, reason, actor)
}

// CreateWorkforceFromCSV creates a bulkjob and hands the actual per-user ID
// assignment off to a goroutine — each assignment takes a row-locking DB
// transaction (see AssignWorkforceID), which is too slow to run hundreds of
// times inside a single HTTP request. The caller polls the returned job
// (via GetBulkImportJob) for progress and the final created/failed lists.
func CreateWorkforceFromCSV(userIDs []uint, departmentId uint, locationId uint, creator userModel.Users) (bulkjobModel.BulkImportJob, error) {
	job, err := bulkjobUsecase.CreateJob("workforce_assign", creator.ID, len(userIDs))
	if err != nil {
		return bulkjobModel.BulkImportJob{}, err
	}
	go runWorkforceCSVImport(job.ID, userIDs, departmentId, locationId, creator)
	return job, nil
}

func runWorkforceCSVImport(jobId uint, userIDs []uint, departmentId uint, locationId uint, creator userModel.Users) {
	defer bulkjobUsecase.RecoverJob(jobId)
	created := []workforceModel.Workforce{}
	failed := []map[string]string{}
	for i, userID := range userIDs {
		res, err := AssignWorkforceID(departmentId, locationId, userID, creator)
		if err != nil {
			failed = append(failed, map[string]string{
				"user_id": fmt.Sprintf("%d", userID),
				"error":   err.Error(),
			})
		} else {
			created = append(created, res)
		}
		bulkjobUsecase.UpdateProgress(jobId, i+1)
	}
	bulkjobUsecase.CompleteJob(jobId, len(created), len(failed), map[string]interface{}{
		"created": created,
		"failed":  failed,
	})
}
