package usecase

import (
	"fmt"
	"log"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Broadcast/model"
	unitModel "github.com/ksf-service/pkg/units/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm/clause"
)

// "roadcastUseCase handles business logic
func BroadCastMessage(item model.Broadcast, user userModel.Users) (model.Broadcast, error) {
	item.Creator = &user
	db := database.GetDB()
	//check that the unit id parsed exists
	if item.UnitId != 0 {
		unit := unitModel.Units{ID: item.UnitId}
		err := db.Find(&unit)
		if err.Error != nil {
			return model.Broadcast{}, exception.HandleDBError(err.Error)
		}
		if err.RowsAffected == 0 {
			return model.Broadcast{}, fmt.Errorf("invalid unit found")
		}
	}
	if item.Type == "audio" {
		audio := item.Message
		item.Message = ""
		go func() {
			//upload audio to s3
			log.Println("=============== uploading to s3 audio in go routine ===========")
			data, contentType, err := misc.ParseBase64Image(audio)
			if err != nil {
				log.Println("Error parsing base64:", err)
				return
			}
			link, err := misc.UploadItemToS3(data, contentType, map[string]string{
				"path_prefix": "audios/",
				"extension":   ".mp3",
			})
			if err != nil {
				log.Println("Error uploading audio to S3:", err)
				return
			}
			log.Println("audio uploaded successfully:", link)

			item.Message = link
			save := db.Save(&item)
			if save.Error != nil {
				log.Println("Error saving user:", save.Error)
				return
			}
		}()
	}
	db.Save(&item)
	userrepo.UpdateAuditLog(user, "broadcast", "admin created a broadcast message: "+item.Title)
	return item, nil
}

func GetBroadcast(user userModel.Users) ([]model.Broadcast, error) {
	//first get all the broadcast
	db := database.GetDB()
	var BroadCasts []model.Broadcast
	var unit_ids []interface{}
	//get the unit ids
	log.Println("========== no of unit ids ===========", len(user.Units))
	for _, items := range user.Units {
		unit_ids = append(unit_ids, items.UnitID)
	}
	log.Println("------ unit ids for the user ----------", unit_ids)
	//first get the unit specific broadcast
	err := db.Preload(clause.Associations).
		Where("unit_id IN ? OR unit_id = 0", unit_ids).
		Find(&BroadCasts).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(user, "broadcast", "user viewed all broadcast messages")
	return BroadCasts, nil
}
