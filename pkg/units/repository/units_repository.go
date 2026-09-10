package repository

import (
	"github.com/ksf-service/config/database"
	unitModel "github.com/ksf-service/pkg/units/model"
	"github.com/ksf-service/utils/exception"
)

// UnitsRepository handles database operations
func CreateOrUpdateUnit(unit *unitModel.Units) (*unitModel.Units, error) {
	save := database.GetDB().Save(&unit)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return unit, nil
}

func CreateOrUpdateSubUnit(unit *unitModel.SubUnits) (*unitModel.SubUnits, error) {
	save := database.GetDB().Save(&unit)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return unit, nil
}
