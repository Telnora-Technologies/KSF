package model

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

type SystemSettings struct {
	ID        uint      `json:"id" gorm:"primaryKey"`
	CreatedAt time.Time `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt time.Time `json:"updated_at" gorm:"autoUpdateTime"`
	Lockdown  bool      `json:"lockdown" gorm:"default:false"`
}

func (s *SystemSettings) Validate() error {
	return nil
}

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&SystemSettings{}))
}
