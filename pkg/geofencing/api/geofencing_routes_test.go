package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"
)

// Geofencing was removed from APK 1: none of its routes may exist on the
// server, whatever the method. Before, /check-alerts trusted a user id sent in
// the request body, so any signed-in person could raise a zone alert about
// anyone. Each of the 15 former routes must answer 404 for every method.
func TestGeofencingRoutesAreNotRegistered(t *testing.T) {
	router := mux.NewRouter()
	NewGeofencingAPI(nil).InitRoutes(router)

	paths := []string{
		"/api/v1/geofencing/check",
		"/api/v1/geofencing/check-alerts",
		"/api/v1/geofencing/zones",
		"/api/v1/geofencing/zones/active",
		"/api/v1/geofencing/zones/3",
		"/api/v1/geofencing/zones/3/users",
		"/api/v1/geofencing/zones/3/statuses",
		"/api/v1/geofencing/alerts/geofence/3",
		"/api/v1/geofencing/alerts/user/12",
		"/api/v1/geofencing/alerts/unacknowledged",
		"/api/v1/geofencing/alerts/9/acknowledge",
	}
	methods := []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete}

	for _, p := range paths {
		for _, m := range methods {
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest(m, p, nil))
			if rec.Code != http.StatusNotFound {
				t.Errorf("%s %s: got %d, want 404 (the route must not exist)", m, p, rec.Code)
			}
		}
	}
}
