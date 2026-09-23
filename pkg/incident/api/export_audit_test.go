package api

import (
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

func TestExportAuditText(t *testing.T) {
	admin := userModel.Users{ID: 1, Firstname: "Grace", Lastname: "Mensah", UserName: "grace.m"}

	if got, want := exportAuditText(admin, 42, "", "", "", ""), "Grace Mensah (grace.m) exported 42 incident report(s)"; got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	got := exportAuditText(admin, 3, "open", "high", "2026-09-01", "2026-09-21")
	want := "Grace Mensah (grace.m) exported 3 incident report(s) (status open, severity high, from 2026-09-01, to 2026-09-21)"
	if got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}
