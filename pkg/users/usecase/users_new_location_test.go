package usecase

import (
	"testing"
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// A phone reports where a person is; it must not be able to name another
// location record's id and overwrite it.
func TestNewLocationFromRequest_DropsId(t *testing.T) {
	got := NewLocationFromRequest(userModel.CurrentLocation{
		ID: 44, Longitude: 3.4, Latitude: 6.5, Address: "Ikeja", CreatedAt: time.Now(), UpdatedAt: time.Now(),
	})
	if got.ID != 0 {
		t.Errorf("id must be dropped, got %d", got.ID)
	}
	if got.Longitude != 3.4 || got.Latitude != 6.5 || got.Address != "Ikeja" {
		t.Errorf("reported position was lost: %+v", got)
	}
	if !got.CreatedAt.IsZero() || !got.UpdatedAt.IsZero() {
		t.Errorf("timestamps are the server's, must be dropped")
	}
}
