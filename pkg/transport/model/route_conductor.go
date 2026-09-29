package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	userModel "github.com/ksf-service/pkg/users/model"
)

// RouteConductor rosters a conductor onto a route — unlike RouteCoordinator
// (exactly one per route), a route can carry several conductors at once,
// since several vehicles may run it and vehicles change. Which specific
// vehicle a rostered conductor is currently riding is tracked separately, on
// VehicleAssignment.ConductorID/CheckedInAt, set by the conductor's own
// check-in — not by this roster row.
type RouteConductor struct {
	ID             uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt      time.Time        `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt      time.Time        `json:"updated_at" gorm:"autoUpdateTime"`
	RouteID        uint             `json:"route_id" gorm:"not null;uniqueIndex:idx_route_conductor"`
	Route          *TransportRoute  `gorm:"foreignKey:RouteID" json:"route,omitempty"`
	ConductorID    uint             `json:"conductor_id" gorm:"not null;uniqueIndex:idx_route_conductor"`
	Conductor      *userModel.Users `gorm:"foreignKey:ConductorID" json:"conductor,omitempty"`
	AssignedBy     uint             `json:"assigned_by" gorm:"not null"`
	AssignedByUser *userModel.Users `gorm:"foreignKey:AssignedBy" json:"assigned_by_user,omitempty"`
	IsActive       bool             `json:"is_active" gorm:"default:true"`
	AssignedAt     time.Time        `json:"assigned_at" gorm:"autoCreateTime"`
}

// AssignRouteConductorRequest rosters a conductor onto a route.
type AssignRouteConductorRequest struct {
	ConductorID uint `json:"conductor_id"`
}

func (a AssignRouteConductorRequest) Validate() error {
	return validation.ValidateStruct(&a,
		validation.Field(&a.ConductorID, validation.Required.Error("conductor ID is required")),
	)
}
