package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"github.com/ksf-service/utils/dbmigrate"
)

// VipMember is a simple, permanent directory entry for a VIP — no pass
// number, no expiry, no lost-pass workflow. Whether they're currently on
// the premises is tracked separately via VipVisit (check-in/check-out);
// Present/CurrentVisitId are populated manually (see GetAllVipMembers),
// not stored, since they're derived from the latest open visit.
type VipMember struct {
	ID             uint             `json:"id,omitempty"`
	CreatedAt      time.Time        `json:"created_at"`
	UpdatedAt      time.Time        `json:"updated_at"`
	FirstName      string           `gorm:"not null" json:"first_name"`
	LastName       string           `gorm:"not null" json:"last_name"`
	Title          string           `json:"title,omitempty"`
	Contact        string           `json:"contact,omitempty"`
	Photo          string           `json:"photo,omitempty"`
	Flagged        bool             `gorm:"default:false" json:"flagged"`
	FlagReason     string           `json:"flag_reason,omitempty"`
	CreatedBy      *userModel.Users `gorm:"foreignKey:CreatedById" json:"created_by,omitempty"`
	CreatedById    uint             `json:"created_by_id,omitempty"`
	DeletedAt      gorm.DeletedAt   `gorm:"index" json:"-"`
	Present        bool             `gorm:"-" json:"present"`
	CurrentVisitId *uint            `gorm:"-" json:"current_visit_id,omitempty"`
}

type VipMemberRequest struct {
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name"`
	Title     string `json:"title,omitempty"`
	Contact   string `json:"contact,omitempty"`
	Photo     string `json:"photo,omitempty"`
}

func (v VipMemberRequest) Validate() error {
	return validation.ValidateStruct(&v,
		validation.Field(&v.FirstName, validation.Required),
		validation.Field(&v.LastName, validation.Required),
	)
}

// VipVisit is one check-in/check-out record for a VipMember — the
// accountability log of when they arrived and departed the premises.
type VipVisit struct {
	ID             uint             `json:"id,omitempty"`
	CreatedAt      time.Time        `json:"created_at"`
	UpdatedAt      time.Time        `json:"updated_at"`
	VipMemberId    uint             `gorm:"not null;index" json:"vip_member_id"`
	VipMember      *VipMember       `gorm:"foreignKey:VipMemberId" json:"vip_member,omitempty"`
	CheckInTime    time.Time        `json:"check_in_time"`
	CheckOutTime   *time.Time       `json:"check_out_time,omitempty"`
	CheckedInBy    *userModel.Users `gorm:"foreignKey:CheckedInById" json:"checked_in_by,omitempty"`
	CheckedInById  uint             `json:"checked_in_by_id,omitempty"`
	CheckedOutBy   *userModel.Users `gorm:"foreignKey:CheckedOutById" json:"checked_out_by,omitempty"`
	CheckedOutById *uint            `json:"checked_out_by_id,omitempty"`
}

func InitVipMember() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&VipMember{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&VipVisit{}))
}
