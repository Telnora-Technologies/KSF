package usecase

import "testing"

func TestUserTargetsForIds_DropsTheSenderAndRepeats(t *testing.T) {
	targets := userTargetsForIds([]uint{7, 11, 12, 11, 13}, 7)

	if len(targets) != 3 {
		t.Fatalf("expected 3 targets (11,12,13), got %d", len(targets))
	}
	want := []uint{11, 12, 13}
	for i, tg := range targets {
		if tg.UserId == nil || *tg.UserId != want[i] {
			t.Fatalf("target %d: expected user %d, got %v", i, want[i], tg.UserId)
		}
	}
}

func TestUserTargetsForIds_NoOneLeftMeansEmpty(t *testing.T) {
	if got := userTargetsForIds([]uint{7}, 7); len(got) != 0 {
		t.Fatalf("a roster of only the sender must give no targets, got %d", len(got))
	}
	if got := userTargetsForIds(nil, 7); len(got) != 0 {
		t.Fatalf("an empty roster must give no targets, got %d", len(got))
	}
}
