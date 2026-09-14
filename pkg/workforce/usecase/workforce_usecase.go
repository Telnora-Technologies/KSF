package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	workforceRepo "github.com/ksf-service/pkg/workforce/repository"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// WorkforceUseCase handles business logic
func CreateDepartment(dept workforceModel.Departments) (workforceModel.Departments, error) {
	// Validate region exists
	var region workforceModel.WorkForceRegion
	result := database.GetDB().First(&region, dept.RegionId)
	if result.Error != nil {
		return workforceModel.Departments{}, fmt.Errorf("region not found")
	}

	err := dept.ValidateCreateDepartment()
	if err != nil {
		return workforceModel.Departments{}, err
	}

	dept.Region = &region
	dep, err := workforceRepo.SaveOrUpdateDepartment(&dept)
	if err != nil {
		return workforceModel.Departments{}, err
	}
	return *dep, nil
}

func CreateWorkforceRegion(region workforceModel.WorkForceRegion) (workforceModel.WorkForceRegion, error) {
	err := region.ValidateCreateRegion()
	if err != nil {
		return workforceModel.WorkForceRegion{}, err
	}

	reg, err := workforceRepo.SaveOrUpdateWorkforceRegion(&region)
	if err != nil {
		return workforceModel.WorkForceRegion{}, err
	}
	return *reg, nil
}

func CreateWorkForce(work workforceModel.Workforce) (workforceModel.Workforce, error) {
	err := work.ValidateCreateWorkforce()
	if err != nil {
		return workforceModel.Workforce{}, err
	}

	db := database.GetDB()
	var dept = workforceModel.Departments{ID: work.DepartmentId}
	result := db.Preload("Region").First(&dept)
	if result.Error != nil {
		return workforceModel.Workforce{}, fmt.Errorf("department not found")
	}

	var regs = workforceModel.WorkForceRegion{ID: work.WorkforceRegionId}
	res := db.First(&regs)
	if res.Error != nil {
		return workforceModel.Workforce{}, fmt.Errorf("region not found")
	}

	// Check if department belongs to the region
	if dept.RegionId != work.WorkforceRegionId {
		return workforceModel.Workforce{}, fmt.Errorf("department does not belong to the specified region")
	}

	// Check if user exists
	var user userModel.Users
	userResult := db.First(&user, work.UserId)
	if userResult.Error != nil {
		return workforceModel.Workforce{}, fmt.Errorf("user not found")
	}

	work.Department = &dept
	work.WorkForceRegion = &regs
	work.User = &user

	// Generating the sequential label was a plain count-then-save with no
	// locking — two concurrent creates for the same department could both
	// read the same count and both save with the identical Label. Locking
	// the department row (a workforce's sequence is scoped by department,
	// and a department belongs to exactly one region per the check above)
	// serializes concurrent creates for that department.
	err = database.GetDB().Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&workforceModel.Departments{}, work.DepartmentId).Error; err != nil {
			return fmt.Errorf("department not found")
		}
		var count int64
		if err := tx.Model(&workforceModel.Workforce{}).
			Where("department_id = ? AND workforce_region_id = ?", work.DepartmentId, work.WorkforceRegionId).
			Count(&count).Error; err != nil {
			return err
		}
		work.Label = fmt.Sprintf("Ksf/%s/%s/%04d", dept.Expression, regs.Expression, count+1)
		return tx.Save(&work).Error
	})
	if err != nil {
		return workforceModel.Workforce{}, err
	}
	return work, nil
}

func GetAllWorkforce() []workforceModel.Workforce {
	db := database.GetDB()
	var work []workforceModel.Workforce
	db.Preload("Department").Preload("WorkForceRegion").Preload("User").Order("created_at DESC").Find(&work)
	return work
}

func GetAllDept() []workforceModel.Departments {
	db := database.GetDB()
	var work []workforceModel.Departments
	db.Preload(clause.Associations).Order("created_at DESC").Find(&work)
	return work
}

func GetDepartmentsByRegion(regionId uint) ([]workforceModel.Departments, error) {
	return workforceRepo.GetDepartmentsByRegion(regionId)
}

func GetAllRegion() []workforceModel.WorkForceRegion {
	db := database.GetDB()
	var work []workforceModel.WorkForceRegion
	db.Preload(clause.Associations).Order("created_at DESC").Find(&work)
	return work
}

func UpdateWorkforce(id uint, updates map[string]interface{}) (*workforceModel.Workforce, error) {
	work, err := workforceRepo.GetWorkforceById(id)
	if err != nil {
		return nil, err
	}
	// Apply updates
	if isActive, ok := updates["is_active"].(bool); ok {
		work.IsActive = isActive
	}
	// Note: user_id, department_id, region_id should not be changed after creation
	work.UpdatedAt = time.Now()
	err = workforceRepo.UpdateWorkforce(work)
	return work, err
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
	// CreateDepartment requires Name/Expression non-empty; this edit path
	// never re-checked, so an update could blank either field in a way
	// create would have rejected outright.
	if dept.Name == "" || dept.Expression == "" {
		return nil, fmt.Errorf("name and expression are required")
	}
	dept.UpdatedAt = time.Now()
	err = workforceRepo.UpdateDepartment(dept)
	return dept, err
}

func UpdateRegion(id uint, updates map[string]interface{}) (*workforceModel.WorkForceRegion, error) {
	region, err := workforceRepo.GetRegionById(id)
	if err != nil {
		return nil, err
	}
	if name, ok := updates["name"].(string); ok {
		region.Name = name
	}
	if code, ok := updates["expression"].(string); ok {
		region.Expression = code
	}
	// CreateRegion requires Name/Expression non-empty; same fix as
	// UpdateDepartment above.
	if region.Name == "" || region.Expression == "" {
		return nil, fmt.Errorf("name and expression are required")
	}
	region.UpdatedAt = time.Now()
	err = workforceRepo.UpdateRegion(region)
	return region, err
}

func DeleteWorkforce(id uint) (*workforceModel.Workforce, error) {
	work, err := workforceRepo.GetWorkforceById(id)
	if err != nil {
		return nil, err
	}
	if err := workforceRepo.DeleteWorkforceById(id); err != nil {
		return nil, err
	}
	return work, nil
}

func CreateWorkforceFromCSV(userIDs []uint, departmentId uint, regionId uint, creator userModel.Users) (map[string]interface{}, error) {
	if len(userIDs) == 0 {
		return map[string]interface{}{
			"created":       []workforceModel.Workforce{},
			"failed":        []map[string]string{},
			"created_count": 0,
			"failed_count":  0,
		}, nil
	}
	created := []workforceModel.Workforce{}
	failed := []map[string]string{}
	for _, userID := range userIDs {
		work := workforceModel.Workforce{
			UserId:            userID,
			DepartmentId:      departmentId,
			WorkforceRegionId: regionId,
			Creator:           &creator,
		}
		res, err := CreateWorkForce(work)
		if err != nil {
			failed = append(failed, map[string]string{
				"user_id": fmt.Sprintf("%d", userID),
				"error":   err.Error(),
			})
			continue
		}
		created = append(created, res)
	}
	return map[string]interface{}{
		"created":       created,
		"failed":        failed,
		"created_count": len(created),
		"failed_count":  len(failed),
	}, nil
}
