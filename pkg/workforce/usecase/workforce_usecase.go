package usecase

import (
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	bulkjobModel "github.com/ksf-service/pkg/bulkjob/model"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	workforceRepo "github.com/ksf-service/pkg/workforce/repository"
	"github.com/ksf-service/utils/misc"
)

// auditWorkforce files an ID or structure change under the Admin who made it.
// targetUserID is the person an ID was given to or taken from, or 0 when the
// change concerns no single person (organisation, department, location).
func auditWorkforce(actor userModel.Users, targetUserID uint, action, text string) {
	userrepo.UpdateAuditLogAbout(actor, targetUserID, action, text)
}

// normalizeCode trims and uppercases an organisation/department/location
// code so "ksf", " KSF ", "Ksf" all end up the same, real value - these
// codes are concatenated into the badge label prefix, and the database
// otherwise treats "ksf" and "KSF" as two entirely different values.
// Deliberately only applied going forward (create/edit); existing rows are
// left exactly as they already are.
func normalizeCode(s string) string {
	return strings.ToUpper(strings.TrimSpace(s))
}

// WorkforceUseCase handles business logic
func CreateDepartment(dept workforceModel.Departments) (workforceModel.Departments, error) {
	dept.Expression = normalizeCode(dept.Expression)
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
	if dept.Creator != nil {
		auditWorkforce(*dept.Creator, 0, "department_create",
			fmt.Sprintf("%s created the department %q (code %s) under %s", dept.Creator.AuditName(), dep.Name, dep.Expression, org.Name))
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
	location.Expression = normalizeCode(location.Expression)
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
	if location.Creator != nil {
		auditWorkforce(*location.Creator, 0, "location_create",
			fmt.Sprintf("%s created the %s %q (code %s)", location.Creator.AuditName(), loc.Type, loc.Name, loc.Expression))
	}
	return *loc, nil
}

func CreateOrganization(org workforceModel.Organization) (workforceModel.Organization, error) {
	org.Code = normalizeCode(org.Code)
	err := org.ValidateCreateOrganization()
	if err != nil {
		return workforceModel.Organization{}, err
	}
	saved, err := workforceRepo.SaveOrUpdateOrganization(&org)
	if err != nil {
		return workforceModel.Organization{}, err
	}
	if org.Creator != nil {
		auditWorkforce(*org.Creator, 0, "organization_create",
			fmt.Sprintf("%s created the organisation %q (code %s)", org.Creator.AuditName(), saved.Name, saved.Code))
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
	return attachDepartmentIssuedCounts(work)
}

func GetAllLocation() []workforceModel.Location {
	db := database.GetDB()
	var locations []workforceModel.Location
	db.Preload("Parent").Order("created_at DESC").Find(&locations)
	return attachLocationIssuedCounts(locations)
}

func GetAllOrganization() []workforceModel.Organization {
	db := database.GetDB()
	var orgs []workforceModel.Organization
	db.Order("created_at DESC").Find(&orgs)
	return attachOrganizationIssuedCounts(orgs)
}

// attachOrganizationIssuedCounts resolves each organization's real issued-badge
// count with one batch query (GROUP BY organization_id), not a query per
// organization — same pattern as operations' attachIncidentCounts. Used by
// the frontend to lock the Code field once badges have been issued under it.
func attachOrganizationIssuedCounts(orgs []workforceModel.Organization) []workforceModel.Organization {
	ids := make([]uint, 0, len(orgs))
	for _, o := range orgs {
		ids = append(ids, o.ID)
	}
	if len(ids) == 0 {
		return orgs
	}

	var rows []struct {
		OrganizationId uint
		Count          int64
	}
	if err := database.GetDB().Model(&workforceModel.WorkforceIDSlot{}).
		Select("organization_id, COUNT(*) as count").
		Where("organization_id IN ?", ids).
		Group("organization_id").
		Scan(&rows).Error; err != nil {
		log.Println("attachOrganizationIssuedCounts: failed to count issued slots:", err)
		return orgs
	}

	byId := make(map[uint]int64, len(rows))
	for _, r := range rows {
		byId[r.OrganizationId] = r.Count
	}
	for i := range orgs {
		orgs[i].IssuedCount = byId[orgs[i].ID]
	}
	return orgs
}

// attachDepartmentIssuedCounts is attachOrganizationIssuedCounts' counterpart
// for departments.
func attachDepartmentIssuedCounts(depts []workforceModel.Departments) []workforceModel.Departments {
	ids := make([]uint, 0, len(depts))
	for _, d := range depts {
		ids = append(ids, d.ID)
	}
	if len(ids) == 0 {
		return depts
	}

	var rows []struct {
		DepartmentId uint
		Count        int64
	}
	if err := database.GetDB().Model(&workforceModel.WorkforceIDSlot{}).
		Select("department_id, COUNT(*) as count").
		Where("department_id IN ?", ids).
		Group("department_id").
		Scan(&rows).Error; err != nil {
		log.Println("attachDepartmentIssuedCounts: failed to count issued slots:", err)
		return depts
	}

	byId := make(map[uint]int64, len(rows))
	for _, r := range rows {
		byId[r.DepartmentId] = r.Count
	}
	for i := range depts {
		depts[i].IssuedCount = byId[depts[i].ID]
	}
	return depts
}

// attachLocationIssuedCounts is attachOrganizationIssuedCounts' counterpart
// for locations.
func attachLocationIssuedCounts(locations []workforceModel.Location) []workforceModel.Location {
	ids := make([]uint, 0, len(locations))
	for _, l := range locations {
		ids = append(ids, l.ID)
	}
	if len(ids) == 0 {
		return locations
	}

	var rows []struct {
		LocationId uint
		Count      int64
	}
	if err := database.GetDB().Model(&workforceModel.WorkforceIDSlot{}).
		Select("location_id, COUNT(*) as count").
		Where("location_id IN ?", ids).
		Group("location_id").
		Scan(&rows).Error; err != nil {
		log.Println("attachLocationIssuedCounts: failed to count issued slots:", err)
		return locations
	}

	byId := make(map[uint]int64, len(rows))
	for _, r := range rows {
		byId[r.LocationId] = r.Count
	}
	for i := range locations {
		locations[i].IssuedCount = byId[locations[i].ID]
	}
	return locations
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
		like := "%" + misc.EscapeLikeWildcards(search) + "%"
		query = query.Where("label LIKE ? ESCAPE '\\\\' OR name LIKE ? ESCAPE '\\\\' OR phone_number LIKE ? ESCAPE '\\\\'", like, like, like)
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
		like := "%" + misc.EscapeLikeWildcards(search) + "%"
		query = query.Where("name LIKE ? ESCAPE '\\\\' OR expression LIKE ? ESCAPE '\\\\'", like, like)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var depts []workforceModel.Departments
	err := query.Preload("Organization").Order("created_at DESC").
		Limit(limit).Offset((page - 1) * limit).Find(&depts).Error
	if err != nil {
		return nil, 0, err
	}
	return attachDepartmentIssuedCounts(depts), total, nil
}

// SearchOrganizations is the paginated, server-side-searched counterpart to
// GetAllOrganization.
func SearchOrganizations(page, limit int, search string) ([]workforceModel.Organization, int64, error) {
	db := database.GetDB()
	page = clampPage(page)
	limit = clampLimit(limit)

	query := db.Model(&workforceModel.Organization{})
	if search != "" {
		like := "%" + misc.EscapeLikeWildcards(search) + "%"
		query = query.Where("name LIKE ? ESCAPE '\\\\' OR code LIKE ? ESCAPE '\\\\'", like, like)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var orgs []workforceModel.Organization
	err := query.Order("created_at DESC").Limit(limit).Offset((page - 1) * limit).Find(&orgs).Error
	if err != nil {
		return nil, 0, err
	}
	return attachOrganizationIssuedCounts(orgs), total, nil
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
func UpdateWorkforce(id uint, updates map[string]interface{}, actor userModel.Users) (*workforceModel.Workforce, error) {
	work, err := workforceRepo.GetWorkforceById(id)
	if err != nil {
		return nil, fmt.Errorf("workforce record not found")
	}
	before := *work
	edited, err := applyPersonEdits(work, updates)
	if err != nil {
		return nil, err
	}
	if len(edited) == 0 {
		return nil, fmt.Errorf("nothing to change: send a new name, age or phone number")
	}
	// The same person must not end up holding two active IDs in a department.
	if work.IsActive {
		if existing, found := activeHolderByPhone(database.GetDB(), work.DepartmentId, work.PhoneNumber, work.ID); found {
			return nil, fmt.Errorf("%s (%s) already holds ID %s in this department.", existing.Name, existing.PhoneNumber, existing.Label)
		}
	}
	work.UpdatedAt = time.Now()
	// Only the person's own details are written; the label, department, branch and
	// active state can only change through assigning and revoking IDs.
	if err := database.GetDB().Model(&workforceModel.Workforce{}).Where("id = ?", work.ID).
		Updates(map[string]interface{}{"name": work.Name, "age": work.Age, "phone_number": work.PhoneNumber, "updated_at": work.UpdatedAt}).Error; err != nil {
		return nil, err
	}
	auditWorkforce(actor, 0, "workforce_edit",
		fmt.Sprintf("%s edited the details of %s (ID %s): %s", actor.AuditName(), holderLabel(before), before.Label, strings.Join(edited, ", ")))
	return work, nil
}

// applyPersonEdits applies the name, age and phone number found in updates to
// the record (each checked with the same rules as a new person) and returns which
// of them changed. Anything else in updates is ignored.
func applyPersonEdits(work *workforceModel.Workforce, updates map[string]interface{}) ([]string, error) {
	candidate := workforceModel.PersonDetails{Name: work.Name, Age: work.Age, PhoneNumber: work.PhoneNumber}
	if v, ok := updates["name"].(string); ok {
		candidate.Name = v
	}
	if v, ok := updates["age"].(float64); ok {
		candidate.Age = uint(v)
	}
	if v, ok := updates["phone_number"].(string); ok {
		candidate.PhoneNumber = v
	}
	valid, err := candidate.Validated()
	if err != nil {
		return nil, err
	}
	var edited []string
	if valid.Name != work.Name {
		edited = append(edited, "name")
	}
	if valid.Age != work.Age {
		edited = append(edited, "age")
	}
	if valid.PhoneNumber != work.PhoneNumber {
		edited = append(edited, "phone number")
	}
	work.Name, work.Age, work.PhoneNumber = valid.Name, valid.Age, valid.PhoneNumber
	return edited, nil
}

// countIssuedSlotsForOrganization/ForDepartment/ForLocation count the
// WorkforceIDSlot rows referencing the given scope — used both to lock a
// Code/Expression field once it's in use, and to block a hard delete of a
// row still referenced elsewhere (see the Delete* usecase functions below).
func countIssuedSlotsForOrganization(id uint) int64 {
	var count int64
	database.GetDB().Model(&workforceModel.WorkforceIDSlot{}).Where("organization_id = ?", id).Count(&count)
	return count
}

func countIssuedSlotsForDepartment(id uint) int64 {
	var count int64
	database.GetDB().Model(&workforceModel.WorkforceIDSlot{}).Where("department_id = ?", id).Count(&count)
	return count
}

func countIssuedSlotsForLocation(id uint) int64 {
	var count int64
	database.GetDB().Model(&workforceModel.WorkforceIDSlot{}).Where("location_id = ?", id).Count(&count)
	return count
}

func UpdateDepartment(id uint, updates map[string]interface{}, actor userModel.Users) (*workforceModel.Departments, error) {
	dept, err := workforceRepo.GetDepartmentById(id)
	if err != nil {
		return nil, err
	}
	oldName, oldCode := dept.Name, dept.Expression
	if name, ok := updates["name"].(string); ok {
		dept.Name = name
	}
	if code, ok := updates["expression"].(string); ok {
		code = normalizeCode(code)
		if code != dept.Expression {
			// Once badges have been issued under this department's Expression,
			// changing it would silently break the "KSF/SEC/LAG/0001"-style
			// labels already handed out — so it's locked, not just renamed.
			if issued := countIssuedSlotsForDepartment(dept.ID); issued > 0 {
				return nil, fmt.Errorf("cannot change code: %d badge(s) already issued under this code", issued)
			}
			dept.Expression = code
		}
	}
	if dept.Name == "" || dept.Expression == "" {
		return nil, fmt.Errorf("name and expression are required")
	}
	dept.UpdatedAt = time.Now()
	err = workforceRepo.UpdateDepartment(dept)
	if err == nil {
		auditWorkforce(actor, 0, "department_edit",
			fmt.Sprintf("%s edited the department %q (code %s): now %q (code %s)", actor.AuditName(), oldName, oldCode, dept.Name, dept.Expression))
	}
	return dept, err
}

func UpdateLocation(id uint, updates map[string]interface{}, actor userModel.Users) (*workforceModel.Location, error) {
	location, err := workforceRepo.GetLocationById(id)
	if err != nil {
		return nil, err
	}
	oldName, oldCode := location.Name, location.Expression
	if name, ok := updates["name"].(string); ok {
		location.Name = name
	}
	if code, ok := updates["expression"].(string); ok {
		code = normalizeCode(code)
		if code != location.Expression {
			// Once badges have been issued under this location's Expression,
			// changing it would silently break the "KSF/SEC/LAG/0001"-style
			// labels already handed out — so it's locked, not just renamed.
			if issued := countIssuedSlotsForLocation(location.ID); issued > 0 {
				return nil, fmt.Errorf("cannot change code: %d badge(s) already issued under this code", issued)
			}
			location.Expression = code
		}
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
	if err == nil {
		auditWorkforce(actor, 0, "location_edit",
			fmt.Sprintf("%s edited the location %q (code %s): now %q (code %s)", actor.AuditName(), oldName, oldCode, location.Name, location.Expression))
	}
	return location, err
}

// UpdateOrganization mirrors UpdateDepartment/UpdateLocation's structure:
// Name is always freely editable, but once badges have been issued under
// this organization's Code, changing it is rejected outright rather than
// silently breaking the "KSF/SEC/LAG/0001"-style labels already handed out.
func UpdateOrganization(id uint, updates map[string]interface{}, actor userModel.Users) (*workforceModel.Organization, error) {
	org, err := workforceRepo.GetOrganizationById(id)
	if err != nil {
		return nil, err
	}
	oldName, oldCode := org.Name, org.Code
	if name, ok := updates["name"].(string); ok {
		org.Name = name
	}
	if code, ok := updates["code"].(string); ok {
		code = normalizeCode(code)
		if code != org.Code {
			if issued := countIssuedSlotsForOrganization(org.ID); issued > 0 {
				return nil, fmt.Errorf("cannot change code: %d badge(s) already issued under this code", issued)
			}
			org.Code = code
		}
	}
	if org.Name == "" || org.Code == "" {
		return nil, fmt.Errorf("name and code are required")
	}
	org.UpdatedAt = time.Now()
	err = workforceRepo.UpdateOrganization(org)
	if err == nil {
		auditWorkforce(actor, 0, "organization_edit",
			fmt.Sprintf("%s edited the organisation %q (code %s): now %q (code %s)", actor.AuditName(), oldName, oldCode, org.Name, org.Code))
	}
	return org, err
}

// DeleteOrganization blocks the delete — never cascades — when any
// department or issued badge still references this organization.
func DeleteOrganization(id uint, actor userModel.Users) error {
	org, err := workforceRepo.GetOrganizationById(id)
	if err != nil {
		return err
	}
	var deptCount int64
	database.GetDB().Model(&workforceModel.Departments{}).Where("organization_id = ?", id).Count(&deptCount)
	if deptCount > 0 {
		return fmt.Errorf("cannot delete: %d department(s) still belong to this organization", deptCount)
	}
	if issued := countIssuedSlotsForOrganization(id); issued > 0 {
		return fmt.Errorf("cannot delete: %d badge(s) already issued under this organization", issued)
	}
	if err := workforceRepo.DeleteOrganizationById(id); err != nil {
		return err
	}
	auditWorkforce(actor, 0, "organization_delete",
		fmt.Sprintf("%s deleted the organisation %q (code %s)", actor.AuditName(), org.Name, org.Code))
	return nil
}

// DeleteDepartment blocks the delete — never cascades — when any workforce
// member or issued badge still references this department.
func DeleteDepartment(id uint, actor userModel.Users) error {
	dept, err := workforceRepo.GetDepartmentById(id)
	if err != nil {
		return err
	}
	var workforceCount int64
	database.GetDB().Model(&workforceModel.Workforce{}).Where("department_id = ?", id).Count(&workforceCount)
	if workforceCount > 0 {
		return fmt.Errorf("cannot delete: %d workforce member(s) still belong to this department", workforceCount)
	}
	if issued := countIssuedSlotsForDepartment(id); issued > 0 {
		return fmt.Errorf("cannot delete: %d badge(s) already issued under this department", issued)
	}
	if err := workforceRepo.DeleteDepartmentById(id); err != nil {
		return err
	}
	auditWorkforce(actor, 0, "department_delete",
		fmt.Sprintf("%s deleted the department %q (code %s)", actor.AuditName(), dept.Name, dept.Expression))
	return nil
}

// DeleteLocation blocks the delete — never cascades — when any workforce
// member, issued badge, or child location still references this location.
func DeleteLocation(id uint, actor userModel.Users) error {
	location, err := workforceRepo.GetLocationById(id)
	if err != nil {
		return err
	}
	var workforceCount int64
	database.GetDB().Model(&workforceModel.Workforce{}).Where("location_id = ?", id).Count(&workforceCount)
	if workforceCount > 0 {
		return fmt.Errorf("cannot delete: %d workforce member(s) still belong to this location", workforceCount)
	}
	if issued := countIssuedSlotsForLocation(id); issued > 0 {
		return fmt.Errorf("cannot delete: %d badge(s) already issued under this location", issued)
	}
	var childCount int64
	database.GetDB().Model(&workforceModel.Location{}).Where("parent_id = ?", id).Count(&childCount)
	if childCount > 0 {
		return fmt.Errorf("cannot delete: %d location(s) still exist under this one", childCount)
	}
	if err := workforceRepo.DeleteLocationById(id); err != nil {
		return err
	}
	auditWorkforce(actor, 0, "location_delete",
		fmt.Sprintf("%s deleted the location %q (code %s)", actor.AuditName(), location.Name, location.Expression))
	return nil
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
func CreateWorkforceFromCSV(rows []PersonRow, departmentId uint, locationId uint, creator userModel.Users) (bulkjobModel.BulkImportJob, error) {
	job, err := bulkjobUsecase.CreateJob("workforce_assign", creator.ID, len(rows))
	if err != nil {
		return bulkjobModel.BulkImportJob{}, err
	}
	go runWorkforceCSVImport(job.ID, rows, departmentId, locationId, creator)
	return job, nil
}

func runWorkforceCSVImport(jobId uint, rows []PersonRow, departmentId uint, locationId uint, creator userModel.Users) {
	defer bulkjobUsecase.RecoverJob(jobId)
	created := []workforceModel.Workforce{}
	failed := []map[string]string{}
	for i, row := range rows {
		details, err := row.Details()
		if err == nil {
			var res workforceModel.Workforce
			res, err = AssignWorkforceID(departmentId, locationId, details, creator)
			if err == nil {
				created = append(created, res)
			}
		}
		if err != nil {
			failed = append(failed, map[string]string{
				"row":   fmt.Sprintf("%d", row.Row),
				"name":  row.Name,
				"error": err.Error(),
			})
		}
		bulkjobUsecase.UpdateProgress(jobId, i+1)
	}
	bulkjobUsecase.CompleteJob(jobId, len(created), len(failed), map[string]interface{}{
		"created": created,
		"failed":  failed,
	})
}
