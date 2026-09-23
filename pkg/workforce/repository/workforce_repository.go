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

func SaveOrUpdateLocation(location *workforceModel.Location) (*workforceModel.Location, error) {
	save := database.GetDB().Save(location)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return location, nil
}

func SaveOrUpdateOrganization(org *workforceModel.Organization) (*workforceModel.Organization, error) {
	save := database.GetDB().Save(org)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return org, nil
}

func GetWorkforceById(id uint) (*workforceModel.Workforce, error) {
	var work workforceModel.Workforce
	result := database.GetDB().Preload("Department").Preload("Location").Preload("User").First(&work, id)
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
	result := database.GetDB().Preload("Organization").First(&dept, id)
	return &dept, result.Error
}

func UpdateDepartment(dept *workforceModel.Departments) error {
	return database.GetDB().Save(dept).Error
}

func GetLocationById(id uint) (*workforceModel.Location, error) {
	var location workforceModel.Location
	result := database.GetDB().First(&location, id)
	return &location, result.Error
}

func UpdateLocation(location *workforceModel.Location) error {
	return database.GetDB().Save(location).Error
}

func GetOrganizationById(id uint) (*workforceModel.Organization, error) {
	var org workforceModel.Organization
	result := database.GetDB().First(&org, id)
	return &org, result.Error
}

func UpdateOrganization(org *workforceModel.Organization) error {
	return database.GetDB().Save(org).Error
}

func DeleteWorkforceById(id uint) error {
	result := database.GetDB().Delete(&workforceModel.Workforce{}, id)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	return nil
}

func DeleteOrganizationById(id uint) error {
	result := database.GetDB().Delete(&workforceModel.Organization{}, id)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	return nil
}

func DeleteDepartmentById(id uint) error {
	result := database.GetDB().Delete(&workforceModel.Departments{}, id)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	return nil
}

func DeleteLocationById(id uint) error {
	result := database.GetDB().Delete(&workforceModel.Location{}, id)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	return nil
}
