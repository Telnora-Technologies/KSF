package usecase

import (
	"fmt"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Training/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm/clause"
)

// NewTrainingFromRequest builds a NEW training item from only what the uploader
// may choose. The request body is decoded straight into the database model, so
// without this a caller could send an existing item's `id` and overwrite it.
func NewTrainingFromRequest(in model.Training) model.Training {
	return model.Training{
		Title:   in.Title,
		Type:    in.Type,
		Message: in.Message,
	}
}

// 4rainingUseCase handles business logic
func CreateTraining(item model.Training, user userModel.Users) (model.Training, error) {
	item.Creator = &user
	db := database.GetDB()
	// A7c: the media upload used to happen in a background goroutine, only
	// ever logged on failure - the uploader always got back "created" even
	// when the file never made it to S3, leaving a training item with no
	// media and nobody ever told. Uploading here, before the save, means a
	// failure is a real error the uploader sees immediately instead of a
	// silent gap.
	if item.Type != "text" && item.Message != "" {
		data, contentType, err := misc.ParseBase64Image(item.Message)
		if err != nil {
			return model.Training{}, fmt.Errorf("could not read the attached file: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "trainings/",
		})
		if err != nil {
			return model.Training{}, fmt.Errorf("file could not be attached: %w", err)
		}
		item.Message = link
	}
	if err := db.Save(&item).Error; err != nil {
		return model.Training{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(user, "training", "admin created a training material: "+item.Title)
	return item, nil
}

func AdminGetAllTrainings() ([]model.Training, error) {
	var items []model.Training
	db := database.GetDB()
	err := db.Preload(clause.Associations).Find(&items)
	if err.Error != nil {
		return []model.Training{}, exception.HandleDBError(err.Error)
	}
	return items, nil
}

func GetTraining(user userModel.Users) ([]model.Training, error) {
	// Training items are no longer targeted to a unit by any live caller —
	// every item in the database has UnitId 0 — so the old
	// "unit_id IN (caller's units) OR unit_id = 0" filter was always
	// equivalent to no filter at all. Simplified accordingly.
	db := database.GetDB()
	var BroadCasts []model.Training
	err := db.Preload(clause.Associations).Find(&BroadCasts).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(user, "training", "user viewed all training materials for them")
	return BroadCasts, nil
}

func GetTrainingByID(id uint) (model.Training, error) {
	var item model.Training
	db := database.GetDB()
	err := db.Preload(clause.Associations).First(&item, id)
	if err.Error != nil {
		return model.Training{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Training{}, fmt.Errorf("training not found")
	}
	return item, nil
}

func DeleteTraining(id uint) error {
	var item model.Training
	db := database.GetDB()
	err := db.First(&item, id)
	if err.Error != nil {
		return exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return fmt.Errorf("training not found")
	}
	del := db.Delete(&item)
	if del.Error != nil {
		return exception.HandleDBError(del.Error)
	}
	return nil
}
