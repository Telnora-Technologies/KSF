package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/Training/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

// An uploader must not be able to overwrite an existing training item.
func TestNewTrainingFromRequest_DropsIdAndCreator(t *testing.T) {
	got := NewTrainingFromRequest(model.Training{
		Title: "Fire drill", Type: "text", Message: "Steps", UnitId: 2,
		ID: 9, CreatorId: 99, Creator: &userModel.Users{ID: 99},
	})
	if got.ID != 0 || got.CreatorId != 0 || got.Creator != nil {
		t.Errorf("id / creator must be dropped: %d %d %v", got.ID, got.CreatorId, got.Creator)
	}
	if got.Title != "Fire drill" || got.Type != "text" || got.Message != "Steps" || got.UnitId != 2 {
		t.Errorf("allowed fields were lost: %+v", got)
	}
}
