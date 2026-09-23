package http

import (
	"fmt"
	"net/http"
	"testing"
)

// While a password change is pending, only three requests get through.
func TestPasswordChangeAllowed(t *testing.T) {
	tests := []struct {
		method, path string
		want         bool
	}{
		{http.MethodPatch, "/api/v1/user/password", true},
		{http.MethodPatch, "/api/v1/user/password/", true},
		{http.MethodGet, "/api/v1/user", true},
		{http.MethodPost, "/api/v1/auth/logout", true},
		{http.MethodGet, "/api/v1/user/password", false},
		{http.MethodPatch, "/api/v1/user/photo", false},
		{http.MethodPost, "/api/v1/user/location", false},
		{http.MethodGet, "/api/v1/incident", false},
		{http.MethodPost, "/api/v1/incident", false},
		{http.MethodPatch, "/api/v1/admin/users/3", false},
	}
	for _, tc := range tests {
		if got := passwordChangeAllowed(tc.method, tc.path); got != tc.want {
			t.Errorf("%s %s: got %v, want %v", tc.method, tc.path, got, tc.want)
		}
	}
}

// A pending password change must be 403: the app signs people out on any 401,
// which would trap them before they could change the password.
func TestAuthFailureStatus(t *testing.T) {
	if got := authFailureStatus(ErrPasswordChangeRequired); got != http.StatusForbidden {
		t.Errorf("password change required: got %d, want 403", got)
	}
	if got := authFailureStatus(fmt.Errorf("wrapped: %w", ErrPasswordChangeRequired)); got != http.StatusForbidden {
		t.Errorf("wrapped password change required: got %d, want 403", got)
	}
	if got := authFailureStatus(fmt.Errorf("token is no longer valid")); got != http.StatusUnauthorized {
		t.Errorf("any other failure: got %d, want 401", got)
	}
}
