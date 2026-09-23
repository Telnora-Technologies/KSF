package http

import (
	"errors"
	"net/http"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

// A suspended or inactive account is refused on every request, whatever the
// route; an active one (or one with a blank status) gets through.
func TestCheckAccountAccess(t *testing.T) {
	tests := []struct {
		name    string
		user    userModel.Users
		method  string
		path    string
		wantErr error
	}{
		{"active user", userModel.Users{Status: "active"}, http.MethodGet, "/api/v1/incident", nil},
		{"blank status counts as active", userModel.Users{Status: ""}, http.MethodGet, "/api/v1/incident", nil},
		{"suspended user", userModel.Users{Status: "suspended"}, http.MethodGet, "/api/v1/incident", ErrAccountNotActive},
		{"inactive user", userModel.Users{Status: "inactive"}, http.MethodPost, "/api/v1/incident", ErrAccountNotActive},
		{"suspended user cannot use even the password route", userModel.Users{Status: "suspended"}, http.MethodPatch, "/api/v1/user/password", ErrAccountNotActive},
		{"reset-flagged user may change password", userModel.Users{Status: "active", MustChangePassword: true}, http.MethodPatch, "/api/v1/user/password", nil},
		{"reset-flagged user blocked elsewhere", userModel.Users{Status: "active", MustChangePassword: true}, http.MethodGet, "/api/v1/incident", ErrPasswordChangeRequired},
		{"suspended AND reset-flagged: suspended wins", userModel.Users{Status: "suspended", MustChangePassword: true}, http.MethodPatch, "/api/v1/user/password", ErrAccountNotActive},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := checkAccountAccess(tc.user, tc.method, tc.path)
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("got %v, want %v", err, tc.wantErr)
			}
		})
	}
}

// A suspended person must get 401 so the app signs them out and returns to the
// login screen (a 403 would leave them stuck inside the app).
func TestAccountNotActiveIs401(t *testing.T) {
	if got := authFailureStatus(ErrAccountNotActive); got != http.StatusUnauthorized {
		t.Fatalf("got %d, want 401", got)
	}
}
