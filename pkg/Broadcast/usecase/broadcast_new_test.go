package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/Broadcast/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

// A sender must not be able to overwrite an existing broadcast, or point their
// recipient rows at another broadcast's rows, by sending ids.
func TestNewBroadcastFromRequest_DropsIdsAndCreator(t *testing.T) {
	uid := uint(7)
	role := "gideon"
	hostile := model.Broadcast{
		Title: "Alert", Type: "emergency", Message: "Go", UnitId: 0,
		ID: 33, CreatorId: 99, Creator: &userModel.Users{ID: 99},
		Targets: []model.BroadcastTarget{
			{ID: 500, BroadcastId: 12, UserId: &uid, UnitHeadsOnly: true},
			{ID: 501, BroadcastId: 12, RoleName: &role},
		},
	}

	got := NewBroadcastFromRequest(hostile)

	if got.ID != 0 || got.CreatorId != 0 || got.Creator != nil {
		t.Errorf("id / creator must be dropped: %d %d %v", got.ID, got.CreatorId, got.Creator)
	}
	if got.Title != "Alert" || got.Type != "emergency" || got.Message != "Go" {
		t.Errorf("allowed fields were lost: %+v", got)
	}
	if len(got.Targets) != 2 {
		t.Fatalf("expected 2 targets, got %d", len(got.Targets))
	}
	for i, tg := range got.Targets {
		if tg.ID != 0 || tg.BroadcastId != 0 {
			t.Errorf("target %d must have fresh ids, got id=%d broadcast_id=%d", i, tg.ID, tg.BroadcastId)
		}
	}
	if got.Targets[0].UserId == nil || *got.Targets[0].UserId != 7 || !got.Targets[0].UnitHeadsOnly {
		t.Errorf("target 0 details were lost: %+v", got.Targets[0])
	}
	if got.Targets[1].RoleName == nil || *got.Targets[1].RoleName != "gideon" {
		t.Errorf("target 1 details were lost: %+v", got.Targets[1])
	}
}

func TestNewBroadcastFromRequest_NoTargets(t *testing.T) {
	got := NewBroadcastFromRequest(model.Broadcast{Title: "t", Type: "text", Message: "m"})
	if len(got.Targets) != 0 {
		t.Fatalf("expected no targets, got %d", len(got.Targets))
	}
}
