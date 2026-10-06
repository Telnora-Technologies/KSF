package model

import "time"

// TransportProgramStaff says who works a transport program and in which
// transport role. It is the source of truth for program access: Admin and M&E
// see every program, a Lead sees the programs they created or are staffed on,
// and Dispatchers / Coordinators / Conductors see the programs they are
// staffed on. One person can be staffed on several programs, and can hold more than one transport role on the same program.
type TransportProgramStaff struct {
	ID        uint      `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt time.Time `json:"created_at" gorm:"autoCreateTime"`
	ProgramID uint      `json:"program_id" gorm:"not null;uniqueIndex:idx_program_staff_user"`
	UserID    uint      `json:"user_id" gorm:"not null;uniqueIndex:idx_program_staff_user"`
	Role      string    `json:"role" gorm:"type:varchar(40);not null;uniqueIndex:idx_program_staff_user"`
	AddedBy   uint      `json:"added_by"`
}

func (TransportProgramStaff) TableName() string { return "transport_program_staff" }

// ProgramStaffMember is one staff row joined with the person's name.
type ProgramStaffMember struct {
	UserID    uint   `json:"user_id"`
	Name      string `json:"name"`
	UserName  string `json:"username"`
	Role      string `json:"role"`
	ProgramID uint   `json:"program_id"`
}

// AddProgramStaffRequest adds one person to a program in a transport role.
type AddProgramStaffRequest struct {
	UserID uint   `json:"user_id"`
	Role   string `json:"role"`
}
