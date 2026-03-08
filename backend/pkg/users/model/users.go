package model

import (
	"errors"
	"log"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	unitModel "github.com/ksf-service/pkg/units/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Role string
type Tag string

const (
	TAG_REGULAR Tag = "regular"
	TAG_VIP     Tag = "VIP"
)

const (
	ROLE_GIDEON                Role = "gideon"
	ROLE_ADMIN                 Role = "admin"
	ROLE_UNIT_HEAD             Role = "unit_head"
	ROLE_TEAM_MEMBER           Role = "team_member"
	ROLE_MONITORING            Role = "monitoring_evaluation"
	ROLE_SURVEILLANCE          Role = "surveillance"
	ROLE_ACCESS_CONTROL        Role = "access_control"
	ROLE_TRAFFIC_UNIT          Role = "traffic_unit"
	ROLE_CROWD_CONTROL         Role = "crowd_control"
	ROLE_QUICK_RESPONSE        Role = "quick_response"
	ROLE_TRANSPORT_LEAD        Role = "transport_lead"
	ROLE_TRANSPORT_DISPATCHER  Role = "transport_dispatcher"
	ROLE_TRANSPORT_COORDINATOR Role = "transport_coordinator"
)

type CurrentLocation struct {
	ID        uint      `json:"id,omitempty"`
	Longitude float64   `json:"longitude"`
	Latitude  float64   `json:"latitude"`
	Address   string    `json:"address"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Users struct {
	ID                uint                     `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt         time.Time                `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time                `bson:"updated_at" json:"updated_at"`
	Firstname         string                   `gorm:"not null" bson:"firstname" json:"firstname"`
	Lastname          string                   `gorm:"not null;" bson:"lastname" json:"lastname"`
	Othername         string                   `gorm:"not null" bson:"othername" json:"othername"`
	UserName          string                   `gorm:"not null;unique" bson:"user_name" json:"user_name"`
	Password          string                   `gorm:"not null"  json:"-"`
	CurrentLocation   *CurrentLocation         `gorm:"foreignKey:CurrentLocationID" json:"current_location" bson:"current_location"`
	CurrentLocationID *uint                    `json:"-"`
	Photo             string                   `gorm:"not null" json:"photo"`
	Contact           string                   `gorm:"not null" json:"contact"`
	Roles             []UserRoles              `gorm:"-" json:"roles,omitempty"`
	Units             []unitModel.UserUnits    `gorm:"-" json:"units,omitempty"`
	SubUnits          []unitModel.UserSubUnits `gorm:"-" json:"sub_units,omitempty"`
	LastLogin         *time.Time               `json:"last_login" bson:"last_login"`
}

type Audit struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	Action    string    `gorm:"not null" bson:"action" json:"action"`
	User      *Users    `gorm:"foreignKey:UserId" json:"user,omitempty"`
	UserId    uint      `gorm:"not null" bson:"user_id" json:"user_id"`
	Details   string    `gorm:"type:text" bson:"details" json:"details"`
}

type OtherUsers struct {
	ID          uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt   time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt   time.Time `bson:"updated_at" json:"updated_at"`
	Name        string    `gorm:"not null" bson:"name" json:"name"`
	Identity    string    `bson:"identity" json:"identity"`
	Contact     string    `gorm:"unique; not null" json:"contact"`
	Photo       string    `json:"photo"`
	PlateNumber string    `json:"plate_number"`
	Tag         string    `gorm:"not null" bson:"tag" json:"tag"`
	Creator     *Users    `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId   uint      `gorm:"not null" bson:"creator_id" json:"creator_id"`
}

type Roles struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	Name      Role      `gorm:"not null" bson:"name" json:"name"`
}

type UserRoles struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	Role      *Roles    `gorm:"foreignKey:RoleID" json:"role,omitempty"`
	RoleID    *uint     `json:"-"`
	UserId    uint      `gorm:"not null" bson:"user_id" json:"user_id"`
}

type UserRequest struct {
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
	Othername string `json:"othername"`
	UserName  string `json:"user_name"`
	Password  string `json:"password"`
	Contact   string `json:"contact"`
	Photo     string `json:"photo"`
	Roles     []uint `json:"roles"`
}

func (u *Users) GetRoles() error {
	if roles := database.GetDB().Preload(clause.Associations).Where(&UserRoles{UserId: u.ID}).Find(&u.Roles); roles.Error != nil {
		return exception.HandleDBError(roles.Error)
	}
	if len(u.Roles) == 0 {
		return errors.New("no roles found for user")
	}
	return nil
}

func (u *Users) AttachUnit() error {
	if roles := database.GetDB().Preload(clause.Associations).Where(&unitModel.UserUnits{UserId: u.ID}).Find(&u.Units); roles.Error != nil {
		return exception.HandleDBError(roles.Error)
	}
	if len(u.Units) == 0 {
		return errors.New("no units found for user")
	}
	return nil
}

func (u *Users) AttachSubUnit() error {
	if roles := database.GetDB().Preload(clause.Associations).Where(&unitModel.UserSubUnits{UserId: u.ID}).Find(&u.SubUnits); roles.Error != nil {
		return exception.HandleDBError(roles.Error)
	}
	if len(u.Roles) == 0 {
		return errors.New("no sub units found for user")
	}
	return nil
}

func (u UserRequest) ValidateCreateUser() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.Firstname, validation.Required),
		validation.Field(&u.Lastname, validation.Required),
		validation.Field(&u.Roles, validation.Required),
		validation.Field(&u.Password, validation.Required),
		validation.Field(&u.Contact, validation.Required),
		validation.Field(&u.UserName, validation.Required, validation.Length(3, 50)),
		validation.Field(&u.Photo, validation.Required),
	)
}

func (u UserRequest) ValidateLogin() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.UserName, validation.Required),
		validation.Field(&u.Password, validation.Required),
	)
}

func (u CurrentLocation) ValidateUpdateLocation() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.Longitude, validation.Required),
		validation.Field(&u.Latitude, validation.Required),
		validation.Field(&u.Address, validation.Required),
	)
}

func (u *OtherUsers) ValidateOtherUserCreate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.Name, validation.Required),
		validation.Field(&u.Identity, validation.Required),
		validation.Field(&u.Contact, validation.Required),
		validation.Field(&u.Tag,
			validation.Required,
			validation.In(string(TAG_REGULAR), string(TAG_VIP)),
		),
	)
}

func Init() {
	var db = database.GetDB()
	db.AutoMigrate(&Users{})
	db.AutoMigrate(&UserRoles{})
	db.AutoMigrate(&OtherUsers{})
	db.AutoMigrate(&Audit{})
	//seed the roles
	if (db.Migrator().HasTable(&Roles{})) {
		if err := db.First(&Roles{}).Error; errors.Is(err, gorm.ErrRecordNotFound) {
			//Insert seed data
			roles := []Roles{
				{Name: ROLE_GIDEON},
				{Name: ROLE_ADMIN},
				{Name: ROLE_UNIT_HEAD},
				{Name: ROLE_TEAM_MEMBER},
				{Name: ROLE_MONITORING},
				{Name: ROLE_SURVEILLANCE},
				{Name: ROLE_ACCESS_CONTROL},
				{Name: ROLE_TRAFFIC_UNIT},
				{Name: ROLE_CROWD_CONTROL},
				{Name: ROLE_QUICK_RESPONSE},
				{Name: ROLE_TRANSPORT_LEAD},
				{Name: ROLE_TRANSPORT_DISPATCHER},
				{Name: ROLE_TRANSPORT_COORDINATOR},
			}
			save := db.Save(&roles)
			if save.Error != nil {
				log.Println("Seeding error for roles", save)
			}
		}
	}
}
