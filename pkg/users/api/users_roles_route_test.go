package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"
)

// The list of roles used to answer anyone on the internet. It now needs a
// sign-in, on both places it is served.
func TestRolesListNeedsSignIn(t *testing.T) {
	r := mux.NewRouter()
	Router(r)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/roles", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Errorf("GET /api/v1/auth/roles without sign-in: got %d, want 401", rec.Code)
	}
}

// The sign-in door itself must stay reachable without a token.
func TestLoginRouteStillPublic(t *testing.T) {
	r := mux.NewRouter()
	Router(r)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil))
	if rec.Code == http.StatusUnauthorized || rec.Code == http.StatusNotFound {
		t.Errorf("POST /api/v1/auth/login: got %d, the login route must stay public", rec.Code)
	}
}
