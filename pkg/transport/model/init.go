package model

import (
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

// Init initializes all transport models and creates database tables
func Init() {
	db := database.GetDB()

	// Core transport tables
	dbmigrate.Check(db.AutoMigrate(&TransportProgram{}))
	dbmigrate.Check(db.AutoMigrate(&TransportProgramStaff{}))
	dbmigrate.Check(db.AutoMigrate(&TransportRoute{}))
	// AutoMigrate adds new columns (paused_from_status, pause_reason) but
	// doesn't widen an existing enum column's allowed values — without this,
	// the DB column stays enum('planned',...,'completed') and rejects
	// 'paused' with a truncation error.
	if db.Migrator().HasColumn(&TransportRoute{}, "Status") {
		db.Migrator().AlterColumn(&TransportRoute{}, "Status")
	}
	dbmigrate.Check(db.AutoMigrate(&RouteCoordinator{}))
	dbmigrate.Check(db.AutoMigrate(&RouteConductor{}))
	dbmigrate.Check(db.AutoMigrate(&TransportVehicle{}))
	dbmigrate.Check(db.AutoMigrate(&VehicleAssignment{}))
	dbmigrate.Check(db.AutoMigrate(&VehicleStatusLog{}))
	dbmigrate.Check(db.AutoMigrate(&VehicleRequest{}))
	dbmigrate.Check(db.AutoMigrate(&RouteDataLog{}))
	dbmigrate.Check(db.AutoMigrate(&TransportAlert{}))
	dbmigrate.Check(db.AutoMigrate(&TransportOperationsLog{}))
	dbmigrate.Check(db.AutoMigrate(&ReturnTransport{}))
	dbmigrate.Check(db.AutoMigrate(&ReturnVehicleAssignment{}))
	dbmigrate.Check(db.AutoMigrate(&TransportMessage{}))
}
