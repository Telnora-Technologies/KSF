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
	db.AutoMigrate(&RouteCoordinator{})
	db.AutoMigrate(&TransportVehicle{})
	db.AutoMigrate(&VehicleAssignment{})
	db.AutoMigrate(&VehicleStatusLog{})
	db.AutoMigrate(&VehicleRequest{})
	db.AutoMigrate(&RouteDataLog{})
	db.AutoMigrate(&TransportAlert{})
	db.AutoMigrate(&TransportOperationsLog{})
	db.AutoMigrate(&TransportShift{})
	db.AutoMigrate(&ReturnTransport{})
	db.AutoMigrate(&ReturnVehicleAssignment{})
	db.AutoMigrate(&TransportMessage{})
}
