package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"
)

// System lockdown was removed from APK 1: there must be no route that reports
// or switches it, whatever the method, and no leftover flag can lock anyone out.
func TestLockdownRoutesAreNotRegistered(t *testing.T) {
	r := mux.NewRouter()
	Router(r, nil)

	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(method, "/api/v1/system/lockdown", nil))
		if rec.Code != http.StatusNotFound {
			t.Errorf("%s /api/v1/system/lockdown: got %d, want 404 (route must not exist)", method, rec.Code)
		}
	}
}
