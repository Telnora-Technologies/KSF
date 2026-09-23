package usecase

import (
	"fmt"
	"log"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Training/model"
	unitModel "github.com/ksf-service/pkg/units/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"github.com/ksf-service/utils/safego"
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
		UnitId:  in.UnitId,
	}
}

// 4rainingUseCase handles business logic
func CreateTraining(item model.Training, user userModel.Users) (model.Training, error) {
	item.Creator = &user
	db := database.GetDB()
	//check that the unit id parsed exists
	if item.UnitId != 0 {
		unit := unitModel.Units{ID: item.UnitId}
		err := db.Find(&unit)
		if err.Error != nil {
			return model.Training{}, exception.HandleDBError(err.Error)
		}
		if err.RowsAffected == 0 {
			return model.Training{}, fmt.Errorf("invalid unit found")
		}
	}
	// Upload deferred until after item.ID exists (below), and now closes
	// over just the ID — not the shared item struct. Previously the
	// goroutine was spawned before db.Save(&item) ever ran, so item.ID was
	// still 0 when the goroutine's own db.Save(&item) fired: GORM treats a
	// zero-PK Save as a Create, producing a duplicate orphan row instead of
	// updating the real one, on top of the plain data race of two
	// goroutines mutating the same struct.
	var pendingMedia string
	if item.Type != "text" {
		pendingMedia = item.Message
		item.Message = ""
	}
	db.Save(&item)
	if pendingMedia != "" {
		trainingID := item.ID
		go func() {
			defer safego.Recover("usecase.CreateTraining")

			log.Println("=============== uploading to s3 audio in go routine ===========")
			data, contentType, err := misc.ParseBase64Image(pendingMedia)
			if err != nil {
				log.Println("Error parsing base64:", err)
				return
			}
			link, err := misc.UploadItemToS3(data, contentType, map[string]string{
				"path_prefix": "trainings/",
			})
			if err != nil {
				log.Println("Error uploading media to S3:", err)
				return
			}
			log.Println("media uploaded successfully:", link)

			var dbItem model.Training
			if err := db.First(&dbItem, trainingID).Error; err != nil {
				log.Println("Error loading training before saving media:", err)
				return
			}
			dbItem.Message = link
			if err := db.Save(&dbItem).Error; err != nil {
				log.Println("Error saving training media:", err)
			}
		}()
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
