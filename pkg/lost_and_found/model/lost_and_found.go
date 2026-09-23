package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

// Address holds location info for an item
type Address struct {
	Name      string  `json:"name"`
	Longitude float64 `json:"longitude"`
	Latitude  float64 `json:"latitude"`
}

// Validate validates address fields using ozzo v4
func (a Address) Validate() error {
	return validation.ValidateStruct(&a,
		validation.Field(&a.Name, validation.Required),
	)
}

// LostFound represents a lost or found item
type LostFound struct {
	ID           uint             `json:"id,omitempty"`
	CreatedAt    time.Time        `json:"created_at"`
	UpdatedAt    time.Time        `json:"updated_at"`
	Type         string           `json:"type"`
	Description  string           `json:"description"`
	Address      Address          `gorm:"embedded" json:"address"`
	Photo        string           `json:"photo"`
	Creator      *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId    uint             `json:"creator_id"`
	ClaimerName  string           `json:"claimer_name"`
	ClaimerPhone string           `json:"claimer_phone"`
}

// LostFoundRequest create payload; Photo should be base64 data URL
type LostFoundRequest struct {
	Type        string  `json:"type"`
	Description string  `json:"description"`
	Address     Address `json:"address"`
	Photo       string  `json:"photo"`
}

func (r LostFoundRequest) Validate() error {
	// Validate top-level fields; Address is validated separately
	return validation.ValidateStruct(&r,
		validation.Field(&r.Type, validation.Required),
		validation.Field(&r.Description, validation.Required),
		validation.Field(&r.Photo, validation.Required),
		// validation.Field(&r.Address,
		// 	validation.Required.Error("Address object is rquired"),
		// 	validation.By(func(value interface{}) error {
		// 		if loc, ok := value.(*Address); ok && loc != nil {
		// 			return loc.Validate()
		// 		}
		// 		return validation.NewError("validation_address", "invalid addres data")
		// 	}),
		// ),
	)
}

func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&LostFound{}))
}

// ClaimRequest payload to claim an item
type ClaimRequest struct {
	Name  string `json:"name"`
	Phone string `json:"phone"`
}

func (c ClaimRequest) Validate() error {
	return validation.ValidateStruct(&c,
		validation.Field(&c.Name, validation.Required),
		validation.Field(&c.Phone, validation.Required),
	)
}
