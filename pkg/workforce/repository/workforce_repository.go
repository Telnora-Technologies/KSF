package repository

import (
	"github.com/ksf-service/config/database"
	workforceModel "github.com/ksf-service/pkg/workforce/model"
	"github.com/ksf-service/utils/exception"
)

// WorkforceRepository handles database operations
func SaveOrUpdateWorkForce(workforce *workforceModel.Workforce) (*workforceModel.Workforce, error) {
	save := database.GetDB().Save(&workforce)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return workforce, nil
}

func SaveOrUpdateDepartment(dept *workforceModel.Departments) (*workforceModel.Departments, error) {
	save := database.GetDB().Save(dept)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return dept, nil
}

func SaveOrUpdateWorkforceRegion(region *workforceModel.WorkForceRegion) (*workforceModel.WorkForceRegion, error) {
	save := database.GetDB().Save(region)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return region, nil
}

func GetDepartmentsByRegion(regionId uint) ([]workforceModel.Departments, error) {
	var depts []workforceModel.Departments
	result := database.GetDB().Where("region_id = ?", regionId).Find(&depts)
	return depts, result.Error
}

func GetWorkforceCountByDeptAndRegion(deptId, regionId uint) (int64, error) {
	var count int64
	result := database.GetDB().Model(&workforceModel.Workforce{}).Where("department_id = ? AND workforce_region_id = ?", deptId, regionId).Count(&count)
	return count, result.Error
}

func GetWorkforceById(id uint) (*workforceModel.Workforce, error) {
	var work workforceModel.Workforce
	result := database.GetDB().Preload("Department").Preload("WorkForceRegion").Preload("User").First(&work, id)
	if result.Error != nil {
		return nil, result.Error
	}
	return &work, nil
}

func UpdateWorkforce(workforce *workforceModel.Workforce) error {
	return database.GetDB().Save(workforce).Error
}

func GetDepartmentById(id uint) (*workforceModel.Departments, error) {
	var dept workforceModel.Departments
	result := database.GetDB().Preload("Region").First(&dept, id)
	return &dept, result.Error
}

func UpdateDepartment(dept *workforceModel.Departments) error {
	return database.GetDB().Save(dept).Error
}

func GetRegionById(id uint) (*workforceModel.WorkForceRegion, error) {
	var region workforceModel.WorkForceRegion
	result := database.GetDB().First(&region, id)
	return &region, result.Error
}

func UpdateRegion(region *workforceModel.WorkForceRegion) error {
	return database.GetDB().Save(region).Error
}

func DeleteWorkforceById(id uint) error {
	result := database.GetDB().Delete(&workforceModel.Workforce{}, id)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	return nil
}
