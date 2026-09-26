package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"
)

// The blacklist routes are split into a read router (Admin/Gideon/Monitoring)
// and a write router (Admin/Monitoring). This checks that every route still
// resolves after the split - an unauthenticated call must be rejected with
// 401 by a middleware, never 404 (route lost) or 405 (method not matched).
func TestBlacklistRoutesResolveAndRequireAuth(t *testing.T) {
	router := mux.NewRouter()
	Router(router)

	routes := []struct{ method, path string }{
		{http.MethodGet, "/api/v1/blacklist"},
		{http.MethodGet, "/api/v1/blacklist/check"},
		{http.MethodGet, "/api/v1/blacklist/5/history"},
		{http.MethodPost, "/api/v1/blacklist"},
		{http.MethodPut, "/api/v1/blacklist/5"},
		{http.MethodDelete, "/api/v1/blacklist/5"},
		{http.MethodGet, "/api/v1/blacklist/other-users/search"},
		{http.MethodPost, "/api/v1/blacklist/other-users"},
	}
	for _, rt := range routes {
		t.Run(rt.method+" "+rt.path, func(t *testing.T) {
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest(rt.method, rt.path, nil))
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("expected 401, got %d", rec.Code)
			}
		})
	}
}
