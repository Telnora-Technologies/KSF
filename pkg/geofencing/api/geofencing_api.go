package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/geofencing/model"
	"github.com/ksf-service/pkg/geofencing/usecase"
	req "github.com/ksf-service/utils/http"
)

type GeofencingAPI struct {
	usecase usecase.GeofencingUsecase
}

func NewGeofencingAPI(usecase usecase.GeofencingUsecase) *GeofencingAPI {
	return &GeofencingAPI{usecase: usecase}
}

// InitRoutes initializes geofencing routes. Previously the whole subrouter
// used plain AuthMiddleware — "are you logged in" — for every route,
// including zone create/update/delete (whose own handler comment says
// "Admin only" but nothing enforced it) and every read of someone else's
// location/alert data. Any of the 10 roles could create, edit, or delete
// any zone, and read anyone's location history.
func (api *GeofencingAPI) InitRoutes(router *mux.Router) {
	geofencingRouter := router.PathPrefix("/api/v1/geofencing").Subrouter()

	// Self-service: reporting your own current location and having it
	// evaluated against zones. Legitimately open to any authenticated user
	// — this isn't reading or changing anyone else's data.
	selfRoute := geofencingRouter.PathPrefix("").Subrouter()
	selfRoute.Use(req.AuthMiddleware)
	selfRoute.HandleFunc("/check", api.CheckUserLocation).Methods("POST")
	selfRoute.HandleFunc("/check-alerts", api.CheckAndTriggerAlerts).Methods("POST")

	// Zone management: create/update/delete a zone, and acknowledging an
	// alert (a real security action, not a read). Admin/Gideon own zone
	// management outright, matching how they're treated everywhere else in
	// the app; Quick Response can also acknowledge, since they're the
	// org-wide field responders to whatever a zone alert reports.
	writeRoute := geofencingRouter.PathPrefix("").Subrouter()
	writeRoute.Use(req.AuthMiddlewareAdminOrGideon)
	writeRoute.HandleFunc("/zones", api.CreateGeofence).Methods("POST")
	writeRoute.HandleFunc("/zones/{id:[0-9]+}", api.UpdateGeofence).Methods("PUT")
	writeRoute.HandleFunc("/zones/{id:[0-9]+}", api.DeleteGeofence).Methods("DELETE")

	ackRoute := geofencingRouter.PathPrefix("").Subrouter()
	ackRoute.Use(req.AuthMiddlewareAdminOrGideonOrQRF)
	ackRoute.HandleFunc("/alerts/{id:[0-9]+}/acknowledge", api.AcknowledgeAlert).Methods("PUT")

	// Reads: zone details, who's in a zone, and anyone's location/alert
	// history. Scoped to the oversight tier (Admin/Gideon/Monitoring) —
	// this closes the "any of the 10 roles" gap immediately. Finer,
	// per-field-role read scoping (e.g. Access Control only seeing
	// entry-point zones) is a follow-up business decision, not yet built.
	readRoute := geofencingRouter.PathPrefix("").Subrouter()
	readRoute.Use(req.AuthMiddlewareAdminOrGideonOrMonitoring)
	readRoute.HandleFunc("/zones", api.GetAllGeofences).Methods("GET")
	readRoute.HandleFunc("/zones/active", api.GetActiveGeofences).Methods("GET")
	readRoute.HandleFunc("/zones/{id:[0-9]+}", api.GetGeofenceByID).Methods("GET")
	readRoute.HandleFunc("/alerts/geofence/{id:[0-9]+}", api.GetAlertsByGeofence).Methods("GET")
	readRoute.HandleFunc("/alerts/user/{id:[0-9]+}", api.GetAlertsByUser).Methods("GET")
	readRoute.HandleFunc("/alerts/unacknowledged", api.GetUnacknowledgedAlerts).Methods("GET")
	readRoute.HandleFunc("/zones/{id:[0-9]+}/users", api.GetUsersInGeofence).Methods("GET")
	readRoute.HandleFunc("/zones/{id:[0-9]+}/statuses", api.GetUserStatusesByGeofence).Methods("GET")
}

// CreateGeofence creates a new geofence zone (Admin only)
func (api *GeofencingAPI) CreateGeofence(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)

	var request model.CreateGeofenceRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	geofence, err := api.usecase.CreateGeofence(&request, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, geofence, "Geofence zone created successfully", http.StatusCreated)
}

// GetGeofenceByID retrieves a specific geofence by ID
func (api *GeofencingAPI) GetGeofenceByID(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	geofence, err := api.usecase.GetGeofenceByID(uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, geofence, "Geofence zone retrieved successfully", http.StatusOK)
}

// GetAllGeofences retrieves all geofences
func (api *GeofencingAPI) GetAllGeofences(w http.ResponseWriter, r *http.Request) {
	geofences, err := api.usecase.GetAllGeofences()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, geofences, "Geofences retrieved successfully", http.StatusOK)
}

// GetActiveGeofences retrieves all active geofences
func (api *GeofencingAPI) GetActiveGeofences(w http.ResponseWriter, r *http.Request) {
	geofences, err := api.usecase.GetActiveGeofences()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, geofences, "Active geofences retrieved successfully", http.StatusOK)
}

// UpdateGeofence updates an existing geofence
func (api *GeofencingAPI) UpdateGeofence(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	var request model.UpdateGeofenceRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	geofence, err := api.usecase.UpdateGeofence(uint(intID), &request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, geofence, "Geofence zone updated successfully", http.StatusOK)
}

// DeleteGeofence deletes a geofence
func (api *GeofencingAPI) DeleteGeofence(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	if err := api.usecase.DeleteGeofence(uint(intID)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Geofence zone deleted successfully", http.StatusOK)
}

// CheckUserLocation checks which geofences a user's location is within
func (api *GeofencingAPI) CheckUserLocation(w http.ResponseWriter, r *http.Request) {
	var request model.CheckGeofenceRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	geofences, err := api.usecase.CheckUserLocation(&request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, geofences, "Location checked successfully", http.StatusOK)
}

// CheckAndTriggerAlerts checks user location and triggers entry/exit alerts
func (api *GeofencingAPI) CheckAndTriggerAlerts(w http.ResponseWriter, r *http.Request) {
	var request model.CheckGeofenceRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := api.usecase.CheckAndTriggerAlerts(request.UserId, request.Latitude, request.Longitude); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Alerts checked and triggered successfully", http.StatusOK)
}

// GetAlertsByGeofence retrieves alerts for a specific geofence
func (api *GeofencingAPI) GetAlertsByGeofence(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	alerts, err := api.usecase.GetAlertsByGeofence(uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, alerts, "Alerts retrieved successfully", http.StatusOK)
}

// GetAlertsByUser retrieves alerts for a specific user
func (api *GeofencingAPI) GetAlertsByUser(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid user ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid user ID", http.StatusBadRequest)
		return
	}

	alerts, err := api.usecase.GetAlertsByUser(uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, alerts, "Alerts retrieved successfully", http.StatusOK)
}

// GetUnacknowledgedAlerts retrieves all unacknowledged alerts
func (api *GeofencingAPI) GetUnacknowledgedAlerts(w http.ResponseWriter, r *http.Request) {
	alerts, err := api.usecase.GetUnacknowledgedAlerts()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, alerts, "Unacknowledged alerts retrieved successfully", http.StatusOK)
}

// AcknowledgeAlert marks an alert as acknowledged
func (api *GeofencingAPI) AcknowledgeAlert(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid alert ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid alert ID", http.StatusBadRequest)
		return
	}

	if err := api.usecase.AcknowledgeAlert(uint(intID)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Alert acknowledged successfully", http.StatusOK)
}

// GetUsersInGeofence retrieves users currently inside a geofence
func (api *GeofencingAPI) GetUsersInGeofence(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	statuses, err := api.usecase.GetUsersInGeofence(uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, statuses, "Users in geofence retrieved successfully", http.StatusOK)
}

// GetUserStatusesByGeofence retrieves all user statuses for a geofence
func (api *GeofencingAPI) GetUserStatusesByGeofence(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	intID, err := strconv.Atoi(id)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid geofence ID", http.StatusBadRequest)
		return
	}

	statuses, err := api.usecase.GetUserStatusesByGeofence(uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, statuses, "User statuses retrieved successfully", http.StatusOK)
}
