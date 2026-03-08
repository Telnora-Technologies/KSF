package model

import (
	"log"

	"github.com/ksf-service/config/database"
)

// Init initializes parking models in the database
func Init() {
	db := database.GetDB()

	// AutoMigrate creates tables if they don't exist
	err := db.AutoMigrate(
		&ParkingRecord{},
		&TrafficParking{},
		&AccessParking{},
	)

	if err != nil {
		log.Fatalf("Error migrating parking models: %v", err)
	}

	log.Println("Parking models initialized successfully")
}
