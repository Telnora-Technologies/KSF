package usecase

import "testing"

// A blank plate used to match the FIRST registered vehicle (GORM drops empty
// struct conditions), so a checkpoint scan with no plate could report someone
// else's car as registered. It must say "not registered". Returns before the
// database is used, so no database is needed.
func TestCheckNumberPlate_BlankIsNotRegistered(t *testing.T) {
	got, err := CheckNumberPlate("")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.IsRegistered || got.Authorized {
		t.Fatalf("a blank plate must not be registered or authorized: %+v", got)
	}
}
