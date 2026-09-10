package repository

import (
	"time"

	"github.com/ksf-service/pkg/parking/model"

	"gorm.io/gorm"
)

// ParkingRepository handles all database operations for parking records
type ParkingRepository struct {
	db *gorm.DB
}

// NewParkingRepository creates a new instance of ParkingRepository
func NewParkingRepository(db *gorm.DB) *ParkingRepository {
	return &ParkingRepository{db: db}
}

// CreateParking creates a new parking record
func (r *ParkingRepository) CreateParking(parking *model.ParkingRecord) error {
	if parking.Status == "" {
		parking.Status = model.STATUS_ARRIVED
	}
	parking.TimeIn = time.Now()
	return r.db.Create(parking).Error
}

// GetParkingByID retrieves a parking record by ID
func (r *ParkingRepository) GetParkingByID(id uint) (*model.ParkingRecord, error) {
	var parking model.ParkingRecord
	err := r.db.First(&parking, id).Error
	if err != nil {
		return nil, err
	}
	return &parking, nil
}

// UpdateParkingStatus updates the status of a parking record
func (r *ParkingRepository) UpdateParkingStatus(id uint, status model.ParkingStatus, notes *string) error {
	update := map[string]interface{}{
		"status": status,
	}

	if status == model.STATUS_EXITED {
		now := time.Now()
		update["time_out"] = now
	}

	if notes != nil {
		update["notes"] = *notes
	}

	return r.db.Model(&model.ParkingRecord{}).Where("id = ?", id).Updates(update).Error
}

// GetTrafficParkingRecords retrieves all traffic parking records with optional filtering
func (r *ParkingRepository) GetTrafficParkingRecords(filters map[string]interface{}) ([]model.ParkingRecord, error) {
	var records []model.ParkingRecord
	query := r.db.Where("main_zone = ?", model.TRAFFIC_ZONE)

	if subZone, ok := filters["sub_zone"]; ok {
		query = query.Where("sub_zone = ?", subZone)
	}
	if status, ok := filters["status"]; ok {
		query = query.Where("status = ?", status)
	}
	if handledBy, ok := filters["handled_by"]; ok {
		query = query.Where("handled_by = ?", handledBy)
	}

	err := query.Order("created_at DESC").Find(&records).Error
	return records, err
}

// GetAccessParkingRecords retrieves all access parking records with optional filtering
func (r *ParkingRepository) GetAccessParkingRecords(filters map[string]interface{}) ([]model.ParkingRecord, error) {
	var records []model.ParkingRecord
	query := r.db.Where("main_zone = ?", model.ACCESS_ZONE)

	if subZone, ok := filters["sub_zone"]; ok {
		query = query.Where("sub_zone = ?", subZone)
	}
	if status, ok := filters["status"]; ok {
		query = query.Where("status = ?", status)
	}
	if handledBy, ok := filters["handled_by"]; ok {
		query = query.Where("handled_by = ?", handledBy)
	}
	if category, ok := filters["category"]; ok {
		query = query.Where("category = ?", category)
	}

	err := query.Order("created_at DESC").Find(&records).Error
	return records, err
}

// GetParkingByPlateNumber retrieves parking records by vehicle plate number
func (r *ParkingRepository) GetParkingByPlateNumber(plateNumber string) ([]model.ParkingRecord, error) {
	var records []model.ParkingRecord
	err := r.db.Where("plate_number = ?", plateNumber).Order("created_at DESC").Find(&records).Error
	return records, err
}

// GetCurrentlyParckedVehicles retrieves all vehicles currently parked
func (r *ParkingRepository) GetCurrentlyParkedVehicles() ([]model.ParkingRecord, error) {
	var records []model.ParkingRecord
	err := r.db.Where("status IN (?, ?)", model.STATUS_ARRIVED, model.STATUS_PARKED).
		Where("time_out IS NULL").
		Order("created_at DESC").
		Find(&records).Error
	return records, err
}

// GetCurrentlyParkedByZone retrieves vehicles currently parked in a specific zone
func (r *ParkingRepository) GetCurrentlyParkedByZone(zoneType model.ParkingZoneType) ([]model.ParkingRecord, error) {
	var records []model.ParkingRecord
	err := r.db.Where("main_zone = ?", zoneType).
		Where("status IN (?, ?)", model.STATUS_ARRIVED, model.STATUS_PARKED).
		Where("time_out IS NULL").
		Order("created_at DESC").
		Find(&records).Error
	return records, err
}

// GetParkingRecordsByDateRange retrieves parking records within a date range
func (r *ParkingRepository) GetParkingRecordsByDateRange(startDate, endDate time.Time) ([]model.ParkingRecord, error) {
	var records []model.ParkingRecord
	err := r.db.Where("created_at >= ? AND created_at <= ?", startDate, endDate).
		Order("created_at DESC").
		Find(&records).Error
	return records, err
}

// GetParkingSummary retrieves parking statistics
func (r *ParkingRepository) GetParkingSummary() (*model.ParkingSummary, error) {
	summary := &model.ParkingSummary{
		TrafficCounts: make(map[string]int64),
		AccessCounts:  make(map[string]int64),
	}

	// Total records
	r.db.Model(&model.ParkingRecord{}).Count(&summary.TotalRecords)

	// Traffic zone count
	r.db.Model(&model.ParkingRecord{}).Where("main_zone = ?", model.TRAFFIC_ZONE).Count(&summary.TrafficZoneCount)

	// Access zone count
	r.db.Model(&model.ParkingRecord{}).Where("main_zone = ?", model.ACCESS_ZONE).Count(&summary.AccessZoneCount)

	// Currently parked
	r.db.Model(&model.ParkingRecord{}).
		Where("status IN (?, ?)", model.STATUS_ARRIVED, model.STATUS_PARKED).
		Where("time_out IS NULL").
		Count(&summary.CurrentlyParked)

	// Traffic sub-zone counts
	trafficSubZones := []string{"A", "B", "C", "OVERFLOW", "DROP_OFF"}
	for _, zone := range trafficSubZones {
		var count int64
		r.db.Model(&model.ParkingRecord{}).
			Where("main_zone = ? AND sub_zone = ?", model.TRAFFIC_ZONE, zone).
			Count(&count)
		summary.TrafficCounts[zone] = count
	}

	// Access sub-zone counts
	accessSubZones := []string{"VIP", "STAFF", "MEDIA", "SPECIAL_GUEST", "PERFORMER", "ARTIST"}
	for _, zone := range accessSubZones {
		var count int64
		r.db.Model(&model.ParkingRecord{}).
			Where("main_zone = ? AND sub_zone = ?", model.ACCESS_ZONE, zone).
			Count(&count)
		summary.AccessCounts[zone] = count
	}

	return summary, nil
}

// DeleteParkingRecord soft deletes a parking record
func (r *ParkingRepository) DeleteParkingRecord(id uint) error {
	return r.db.Delete(&model.ParkingRecord{}, id).Error
}
