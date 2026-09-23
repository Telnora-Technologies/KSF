package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

type Broadcast struct {
	ID        uint              `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time         `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time         `bson:"updated_at" json:"updated_at"`
	Title     string            `gorm:"not null;" bson:"title" json:"title"`
	Type      string            `gorm:"type:enum('text','audio','emergency');not null" bson:"type" json:"type"`
	Message   string            `gorm:"type:text;not null" bson:"message" json:"message"`
	Creator   *userModel.Users  `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId uint              `gorm:"not null" bson:"creator_id" json:"creator_id"`
	UnitId    uint              `json:"unit_id"` // legacy single-unit target; 0 = everyone
	Targets   []BroadcastTarget `gorm:"foreignKey:BroadcastId" json:"targets,omitempty"`
}

// BroadcastTarget lets a single broadcast target multiple units, specific users,
// unit heads only, everyone holding a given role (e.g. "quick_response",
// "gideon"), and/or everyone rostered on a given operation — additive to the
// legacy UnitId field for backward compatibility.
type BroadcastTarget struct {
	ID            uint    `bson:"_id,omitempty" json:"id,omitempty"`
	BroadcastId   uint    `gorm:"not null;index" json:"broadcast_id"`
	UnitId        *uint   `json:"unit_id,omitempty"`
	UserId        *uint   `json:"user_id,omitempty"`
	UnitHeadsOnly bool    `gorm:"default:false" json:"unit_heads_only"`
	RoleName      *string `json:"role_name,omitempty"`
	// OperationId targets everyone on that operation's roster (any role) —
	// the "send to this operation" choice a role/unit/user target can't
	// express on its own.
	OperationId *uint `json:"operation_id,omitempty"`
}

func (u *Broadcast) Validate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.Title, validation.Required),
		validation.Field(&u.Type,
			validation.Required,
			validation.In("text", "audio", "emergency").Error("type must be either 'text', 'audio', or 'emergency'"),
		),
		validation.Field(&u.Message, validation.Required),
	)
}

func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&Broadcast{}))
	dbmigrate.Check(db.AutoMigrate(&BroadcastTarget{}))
	// AutoMigrate doesn't widen an existing enum column's allowed values
	// (e.g. adding "emergency" after the column already existed as
	// enum('text','audio')) — force it so old databases pick up the change.
	if db.Migrator().HasColumn(&Broadcast{}, "Type") {
		db.Migrator().AlterColumn(&Broadcast{}, "Type")
	}
}
