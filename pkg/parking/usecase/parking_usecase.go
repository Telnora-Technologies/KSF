package usecase

import (
	"errors"
	"fmt"
	"time"

	"github.com/ksf-service/pkg/parking/model"
	"github.com/ksf-service/pkg/parking/repository"
)

// ParkingUseCase contains business logic for parking operations
type ParkingUseCase struct {
	repo *repository.ParkingRepository
}

// NewParkingUseCase creates a new instance of ParkingUseCase
func NewParkingUseCase(repo *repository.ParkingRepository) *ParkingUseCase {
	return &ParkingUseCase{repo: repo}
}

// RecordTrafficParking records a vehicle in traffic parking
func (u *ParkingUseCase) RecordTrafficParking(req *model.ParkingRequest, officerName string) (*model.ParkingResponse, error) {
	// Validate sub-zone is a valid traffic zone
	validTrafficZones := map[string]bool{
		"A": true, "B": true, "C": true, "OVERFLOW": true, "DROP_OFF": true,
	}
	if !validTrafficZones[req.SubZone] {
		return nil, errors.New("invalid traffic parking sub-zone")
	}

	parking := &model.ParkingRecord{
		MainZone:    model.TRAFFIC_ZONE,
		SubZone:     req.SubZone,
		PlateNumber: req.PlateNumber,
		Category:    req.Category,
		HandledBy:   officerName, // Store officer name instead of ID
		Notes:       req.Notes,
		Status:      model.STATUS_ARRIVED,
	}

	err := u.repo.CreateParking(parking)
	if err != nil {
		return nil, err
	}

	return mapToResponse(parking), nil
}

// RecordAccessParking records a vehicle in access parking
func (u *ParkingUseCase) RecordAccessParking(req *model.ParkingRequest, officerName string) (*model.ParkingResponse, error) {
	// Validate sub-zone is a valid access zone
	validAccessZones := map[string]bool{
		"VIP": true, "STAFF": true, "MEDIA": true, "SPECIAL_GUEST": true, "PERFORMER": true, "ARTIST": true,
	}
	if !validAccessZones[req.SubZone] {
		return nil, errors.New("invalid access parking sub-zone")
	}

	parking := &model.ParkingRecord{
		MainZone:    model.ACCESS_ZONE,
		SubZone:     req.SubZone,
		PlateNumber: req.PlateNumber,
		Category:    req.Category,
		HandledBy:   officerName, // Store officer name instead of ID
		Notes:       req.Notes,
		Status:      model.STATUS_ARRIVED,
	}

	err := u.repo.CreateParking(parking)
	if err != nil {
		return nil, err
	}

	return mapToResponse(parking), nil
}

// UpdateParkingStatus updates the status of a parking record
func (u *ParkingUseCase) UpdateParkingStatus(id uint, statusReq *model.StatusUpdateRequest) (*model.ParkingResponse, error) {
	// The model tag declares oneof=ARRIVED PARKED EXITED, but nothing was
	// ever calling a validator on this request — an invalid or empty status
	// was written straight to the DB, and since "currently parked" views
	// filter by status IN (ARRIVED, PARKED), the record would silently
	// disappear from tracking without ever reaching EXITED.
	switch statusReq.Status {
	case model.STATUS_ARRIVED, model.STATUS_PARKED, model.STATUS_EXITED:
	default:
		return nil, fmt.Errorf("invalid status %q: must be one of ARRIVED, PARKED, EXITED", statusReq.Status)
	}

	parking, err := u.repo.GetParkingByID(id)
	if err != nil {
		return nil, errors.New("parking record not found")
	}

	err = u.repo.UpdateParkingStatus(id, statusReq.Status, statusReq.Notes)
	if err != nil {
		return nil, err
	}

	// Fetch updated record
	parking, _ = u.repo.GetParkingByID(id)
	return mapToResponse(parking), nil
}

// GetTrafficParkingRecords retrieves traffic parking records
func (u *ParkingUseCase) GetTrafficParkingRecords(filters map[string]interface{}) ([]model.ParkingResponse, error) {
	records, err := u.repo.GetTrafficParkingRecords(filters)
	if err != nil {
		return nil, err
	}

	var responses []model.ParkingResponse
	for _, record := range records {
		responses = append(responses, *mapToResponse(&record))
	}
	return responses, nil
}

// GetAccessParkingRecords retrieves access parking records
func (u *ParkingUseCase) GetAccessParkingRecords(filters map[string]interface{}) ([]model.ParkingResponse, error) {
	records, err := u.repo.GetAccessParkingRecords(filters)
	if err != nil {
		return nil, err
	}

	var responses []model.ParkingResponse
	for _, record := range records {
		responses = append(responses, *mapToResponse(&record))
	}
	return responses, nil
}

// GetCurrentlyParkedVehicles retrieves all currently parked vehicles
func (u *ParkingUseCase) GetCurrentlyParkedVehicles() ([]model.ParkingResponse, error) {
	records, err := u.repo.GetCurrentlyParkedVehicles()
	if err != nil {
		return nil, err
	}

	var responses []model.ParkingResponse
	for _, record := range records {
		responses = append(responses, *mapToResponse(&record))
	}
	return responses, nil
}

// GetCurrentlyParkedByZone retrieves currently parked vehicles in a specific zone
func (u *ParkingUseCase) GetCurrentlyParkedByZone(zoneType model.ParkingZoneType) ([]model.ParkingResponse, error) {
	records, err := u.repo.GetCurrentlyParkedByZone(zoneType)
	if err != nil {
		return nil, err
	}

	var responses []model.ParkingResponse
	for _, record := range records {
		responses = append(responses, *mapToResponse(&record))
	}
	return responses, nil
}

// GetParkingRecordsByDateRange retrieves parking records within a date range
func (u *ParkingUseCase) GetParkingRecordsByDateRange(startDate, endDate time.Time) ([]model.ParkingResponse, error) {
	records, err := u.repo.GetParkingRecordsByDateRange(startDate, endDate)
	if err != nil {
		return nil, err
	}

	var responses []model.ParkingResponse
	for _, record := range records {
		responses = append(responses, *mapToResponse(&record))
	}
	return responses, nil
}

// GetParkingById retrieves a specific parking record by ID
func (u *ParkingUseCase) GetParkingById(id uint) (*model.ParkingResponse, error) {
	parking, err := u.repo.GetParkingByID(id)
	if err != nil {
		return nil, errors.New("parking record not found")
	}
	return mapToResponse(parking), nil
}

// GetParkingSummary retrieves parking statistics
func (u *ParkingUseCase) GetParkingSummary() (*model.ParkingSummary, error) {
	return u.repo.GetParkingSummary()
}

// Helper function to map model to response
func mapToResponse(parking *model.ParkingRecord) *model.ParkingResponse {
	category := ""
	if parking.Category != nil {
		category = string(*parking.Category)
	}

	return &model.ParkingResponse{
		ID:          parking.ID,
		MainZone:    string(parking.MainZone),
		SubZone:     parking.SubZone,
		TimeIn:      parking.TimeIn,
		TimeOut:     parking.TimeOut,
		Status:      string(parking.Status),
		PlateNumber: parking.PlateNumber,
		Category:    &category,
		HandledBy:   parking.HandledBy,
		Notes:       parking.Notes,
		CreatedAt:   parking.CreatedAt,
		UpdatedAt:   parking.UpdatedAt,
	}
}
