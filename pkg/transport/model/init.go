package model

import (
	"github.com/ksf-service/config/database"
)

// Init initializes all transport models and creates database tables
func Init() {
	db := database.GetDB()

	// Core transport tables
	db.AutoMigrate(&TransportProgram{})
	db.AutoMigrate(&TransportRoute{})
	// AutoMigrate adds new columns (paused_from_status, pause_reason) but
	// doesn't widen an existing enum column's allowed values — without this,
	// the DB column stays enum('planned',...,'completed') and rejects
	// 'paused' with a truncation error.
	if db.Migrator().HasColumn(&TransportRoute{}, "Status") {
		db.Migrator().AlterColumn(&TransportRoute{}, "Status")
	}
	db.AutoMigrate(&RouteCoordinator{})
	db.AutoMigrate(&TransportVehicle{})
	db.AutoMigrate(&VehicleAssignment{})
	db.AutoMigrate(&VehicleStatusLog{})
	db.AutoMigrate(&VehicleRequest{})
	db.AutoMigrate(&RouteDataLog{})
	db.AutoMigrate(&TransportAlert{})
	db.AutoMigrate(&TransportOperationsLog{})
	db.AutoMigrate(&TransportShift{})
	db.AutoMigrate(&ShiftHandover{})
	db.AutoMigrate(&ReturnTransport{})
	db.AutoMigrate(&ReturnVehicleAssignment{})
	db.AutoMigrate(&TransportMessage{})
}
