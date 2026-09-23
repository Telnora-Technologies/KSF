package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

type Training struct {
	ID        uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time        `bson:"updated_at" json:"updated_at"`
	Title     string           `gorm:"not null;" bson:"title" json:"title"`
	Type      string           `gorm:"type:enum('text','audio','video','document');not null" bson:"type" json:"type"`
	Message   string           `gorm:"type:text;not null" bson:"message" json:"message"`
	Creator   *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	UnitId    uint             `json:"unit_id"`
}

func (u *Training) Validate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.Title, validation.Required),
		validation.Field(&u.Type,
			validation.Required,
			validation.In("text", "audio", "video", "document").Error("type must be either 'text', 'audio', 'video' or 'document'"),
		),
		validation.Field(&u.Message, validation.Required),
	)
}

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&Training{}))
}
