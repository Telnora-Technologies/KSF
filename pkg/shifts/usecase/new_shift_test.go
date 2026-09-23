package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/shifts/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

// A caller must not be able to overwrite an existing shift, or create one that
// already has a status, check-in time or hours filled in.
func TestNewShiftFromRequest_DropsEverythingTheServerOwns(t *testing.T) {
	start := time.Now().Add(time.Hour)
	end := start.Add(8 * time.Hour)
	who := uint(3)
	boss := uint(4)
	now := time.Now()
	hostile := model.Shift{
		// allowed
		Name: "Night", Unit: "Alpha", DutyLocation: "Gate 1", SupervisorId: &boss,
		StartTime: start, EndTime: end, AssignedPersonnelId: &who, SpecialDutyTag: "vip",
		// server-owned
		ID: 21, CreatorId: 99, Creator: &userModel.Users{ID: 99},
		Supervisor: &userModel.Users{ID: 5}, AssignedPersonnel: &userModel.Users{ID: 6},
		Status: "Completed", CheckInTime: &now, CheckOutTime: &now,
		HoursWorked: 40, IsLateCheckIn: true, IsEarlyCheckOut: true,
	}

	got := NewShiftFromRequest(hostile)

	if got.ID != 0 || got.CreatorId != 0 || got.Creator != nil {
		t.Errorf("id / creator must be dropped: %d %d %v", got.ID, got.CreatorId, got.Creator)
	}
	if got.Supervisor != nil || got.AssignedPersonnel != nil {
		t.Errorf("nested user objects must be dropped (only ids are used)")
	}
	if got.Status != "" || got.CheckInTime != nil || got.CheckOutTime != nil ||
		got.HoursWorked != 0 || got.IsLateCheckIn || got.IsEarlyCheckOut {
		t.Errorf("status / check-in data must be dropped: %+v", got)
	}
	if got.Name != "Night" || got.Unit != "Alpha" || got.DutyLocation != "Gate 1" || got.SpecialDutyTag != "vip" ||
		!got.StartTime.Equal(start) || !got.EndTime.Equal(end) ||
		got.AssignedPersonnelId == nil || *got.AssignedPersonnelId != 3 ||
		got.SupervisorId == nil || *got.SupervisorId != 4 {
		t.Errorf("allowed fields were lost: %+v", got)
	}
}
