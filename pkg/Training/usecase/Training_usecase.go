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
	"gorm.io/gorm/clause"
)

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
	if item.Type != "text" {
		media := item.Message
		item.Message = ""
		go func() {
			//upload audio to s3
			log.Println("=============== uploading to s3 audio in go routine ===========")
			data, contentType, err := misc.ParseBase64Image(media)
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

			item.Message = link
			save := db.Save(&item)
			if save.Error != nil {
				log.Println("Error saving user:", save.Error)
				return
			}
		}()
	}
	db.Save(&item)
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
	//first get all the training
	db := database.GetDB()
	var BroadCasts []model.Training
	var unit_ids []interface{}
	//get the unit ids
	log.Println("========== no of unit ids in the training material ===========", len(user.Units))
	for _, items := range user.Units {
		unit_ids = append(unit_ids, items.UnitID)
	}
	log.Println("------ unit ids for the user ----------", unit_ids)
	//first get the unit specific training
	err := db.Preload(clause.Associations).
		Where("unit_id IN ? OR unit_id = 0", unit_ids).
		Find(&BroadCasts).Error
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
