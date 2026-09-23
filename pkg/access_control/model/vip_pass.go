package model

import (
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

// VIPPass represents a VIP pass
type VIPPass struct {
	ID        uint      `json:"id,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	// Personal identity fields
	Prefix     string `json:"prefix,omitempty"`
	FirstName  string `gorm:"not null" json:"first_name"`
	MiddleName string `json:"middle_name,omitempty"`
	LastName   string `gorm:"not null" json:"last_name"`
	Aliases    string `json:"aliases,omitempty"`
	Suffix     string `json:"suffix,omitempty"`
	// Contact & demographics
	PhoneNumber   string `gorm:"not null" json:"contact_number"`
	Email         string `json:"email,omitempty"`
	Address       string `json:"address,omitempty"`
	StateOfOrigin string `json:"state_of_origin,omitempty"`
	LGA           string `json:"lga,omitempty"`
	Gender        string `json:"gender,omitempty"`         // Male, Female
	MaritalStatus string `json:"marital_status,omitempty"` // Single, Engaged, Married, Divorced, Widowed
	// Family & membership
	HasChildren               bool   `gorm:"default:false" json:"has_children"`
	NumberOfChildren          uint   `json:"number_of_children,omitempty"`
	MembershipStatus          string `json:"membership_status,omitempty"`
	YearJoined                uint   `json:"year_joined,omitempty"`
	DepartmentUnitAffiliation string `json:"department_unit_affiliation,omitempty"`
	// Hospitality & assistance
	HospitalityNeeds         string `json:"hospitality_needs,omitempty"` // comma-separated
	PersonalAssistantName    string `json:"personal_assistant_name,omitempty"`
	PersonalAssistantNumber  string `json:"personal_assistant_number,omitempty"`
	PersonalAssistantAddress string `json:"personal_assistant_address,omitempty"`
	// Emergency contact
	EmergencyContactName         string `json:"emergency_contact_name,omitempty"`
	EmergencyContactRelationship string `json:"emergency_contact_relationship,omitempty"`
	EmergencyContactNumber       string `json:"emergency_contact_number,omitempty"`
	// Privileges
	ParkingPrivileges         string           `json:"parking_privileges,omitempty"` // Yes, No, Conditional
	PrivilegedSeatingPosition bool             `gorm:"default:false" json:"privileged_seating_position"`
	Motorcade                 bool             `gorm:"default:false" json:"motorcade"`
	NumberOfCarsInMotorcade   uint             `json:"number_of_cars_in_motorcade,omitempty"`
	PlateNumberOfPriorityCar  string           `json:"plate_number_of_priority_car,omitempty"`
	AccessLevel               string           `gorm:"default:'VIP'" json:"access_level"`         // Always "VIP"
	Photo                     string           `gorm:"not null" json:"photo"`                     // Base64 or URL
	PassNumber                string           `gorm:"unique" json:"pass_number,omitempty"`       // Auto-generated pass number
	Status                    string           `gorm:"default:'active'" json:"status"`            // active, expired, revoked, suspended, inactive
	PrintStatus               string           `gorm:"default:'not_printed'" json:"print_status"` // not_printed, printed, reprinted
	IsLost                    bool             `gorm:"default:false" json:"is_lost"`              // Whether pass is reported lost
	ExpiresAt                 *time.Time       `json:"expires_at,omitempty"`                      // Optional expiration date
	IssuedBy                  *userModel.Users `gorm:"foreignKey:IssuedById" json:"issued_by,omitempty"`
	IssuedById                uint             `gorm:"not null" json:"issued_by_id"`
	Notes                     string           `gorm:"type:text" json:"notes,omitempty"`
	AllowedAreas              string           `gorm:"type:text" json:"allowed_areas,omitempty"` // Comma-separated list of allowed areas
}

// VIPPassRequest for creating/updating a VIP pass
type VIPPassRequest struct {
	Prefix                       string     `json:"prefix,omitempty"`
	FirstName                    string     `json:"first_name"`
	MiddleName                   string     `json:"middle_name,omitempty"`
	LastName                     string     `json:"last_name"`
	Aliases                      string     `json:"aliases,omitempty"`
	Suffix                       string     `json:"suffix,omitempty"`
	ContactNumber                string     `json:"contact_number"`
	Email                        string     `json:"email,omitempty"`
	Address                      string     `json:"address,omitempty"`
	StateOfOrigin                string     `json:"state_of_origin,omitempty"`
	LGA                          string     `json:"lga,omitempty"`
	Gender                       string     `json:"gender,omitempty"`
	MaritalStatus                string     `json:"marital_status,omitempty"`
	HasChildren                  bool       `json:"has_children,omitempty"`
	NumberOfChildren             uint       `json:"number_of_children,omitempty"`
	MembershipStatus             string     `json:"membership_status,omitempty"`
	YearJoined                   uint       `json:"year_joined,omitempty"`
	DepartmentUnitAffiliation    string     `json:"department_unit_affiliation,omitempty"`
	HospitalityNeeds             string     `json:"hospitality_needs,omitempty"`
	PersonalAssistantName        string     `json:"personal_assistant_name,omitempty"`
	PersonalAssistantNumber      string     `json:"personal_assistant_number,omitempty"`
	PersonalAssistantAddress     string     `json:"personal_assistant_address,omitempty"`
	EmergencyContactName         string     `json:"emergency_contact_name,omitempty"`
	EmergencyContactRelationship string     `json:"emergency_contact_relationship,omitempty"`
	EmergencyContactNumber       string     `json:"emergency_contact_number,omitempty"`
	ParkingPrivileges            string     `json:"parking_privileges,omitempty"`
	PrivilegedSeatingPosition    bool       `json:"privileged_seating_position,omitempty"`
	Motorcade                    bool       `json:"motorcade,omitempty"`
	NumberOfCarsInMotorcade      uint       `json:"number_of_cars_in_motorcade,omitempty"`
	PlateNumberOfPriorityCar     string     `json:"plate_number_of_priority_car,omitempty"`
	Photo                        string     `json:"photo"`
	ExpiresAt                    *time.Time `json:"expires_at,omitempty"`
	Notes                        string     `json:"notes,omitempty"`
	AllowedAreas                 string     `json:"allowed_areas,omitempty"` // Comma-separated list of allowed areas
}

func (v VIPPassRequest) Validate() error {
	return validation.ValidateStruct(&v,
		validation.Field(&v.FirstName, validation.Required, validation.Length(1, 100)),
		validation.Field(&v.LastName, validation.Required, validation.Length(1, 100)),
		validation.Field(&v.ContactNumber, validation.Required),
		validation.Field(&v.Photo, validation.Required),
	)
}

// GeneratePassNumber generates a unique pass number
func (v *VIPPass) GeneratePassNumber() {
	// Format: VIP-YYYYMMDD-XXXX (where XXXX is last 4 digits of ID)
	if v.ID > 0 {
		year, month, day := v.CreatedAt.Date()
		v.PassNumber = fmt.Sprintf("VIP-%04d%02d%02d-%04d", year, month, day, v.ID%10000)
	}
}

// InitVIPPass migrates VIPPass table
func InitVIPPass() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&VIPPass{}))
}
