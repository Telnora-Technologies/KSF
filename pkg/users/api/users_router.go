package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// UsersHandler handles routing
func Router(router *mux.Router) {
	// Public routes (no authentication required)
	publicRoute := router.PathPrefix("/api/v1/auth").Subrouter()
	publicRoute.HandleFunc("/roles", GetAllRoles).Methods("GET")
	publicRoute.HandleFunc("/register", CreatUsers).Methods("POST")
	publicRoute.HandleFunc("/login", Login).Methods("POST")

	// Protected routes (authentication required)
	protectedRoute := router.PathPrefix("/api/v1/auth").Subrouter()
	protectedRoute.Use(req.AuthMiddleware)
	protectedRoute.HandleFunc("/logout", Logout).Methods("POST")

	userRoute := router.PathPrefix("/api/v1/user").Subrouter()
	userRoute.Use(req.AuthMiddleware)
	userRoute.HandleFunc("", GetUser).Methods("GET")
	userRoute.HandleFunc("/location", AddOrUpdateUserLocation).Methods("POST")
	userRoute.HandleFunc("/photo", UpdateUserPhotoHandler).Methods("PATCH")
	userRoute.HandleFunc("/password", ChangePasswordHandler).Methods("PATCH")

	// User-creation routes are Admin-only: Admin is the sole role permitted
	// to create new accounts, so Gideon/Unit Head must not reach these even
	// though they share the rest of the /admin subrouter below.
	adminCreateRoute := router.PathPrefix("/api/v1/admin").Subrouter()
	adminCreateRoute.Use(req.AuthMiddlewareAdmin)
	adminCreateRoute.HandleFunc("/register", AdminCreateUser).Methods("POST")
	adminCreateRoute.HandleFunc("/register/bulk", BulkCreateUsers).Methods("POST")

	// Admin routes (admin authentication required)
	adminRoute := router.PathPrefix("/api/v1/admin").Subrouter()
	adminRoute.Use(req.AuthMiddlewareAdminOrGideonOrUnitHead)
	adminRoute.HandleFunc("/users/locations", GetAllUsersLocationsHandler).Methods("GET")
	adminRoute.HandleFunc("/users/{user_id}/location-history", GetUserLocationHistoryHandler).Methods("GET")
	adminRoute.HandleFunc("/users/{user_id}/roles", UpdateUserRoleHandler).Methods("PATCH")
	adminRoute.HandleFunc("/users/{user_id}", UpdateUserHandler).Methods("PATCH")
	adminRoute.HandleFunc("/users/{user_id}", DeleteUserHandler).Methods("DELETE")
	adminRoute.HandleFunc("/users/count", GetUserCountHandler).Methods("GET")
	adminRoute.HandleFunc("/users/activity-logs", GetUserActivityLogsHandler).Methods("GET")
	adminRoute.HandleFunc("/roles/assign-head", AssignRoleHead).Methods("POST")
	adminRoute.HandleFunc("/roles/{roleId:[0-9]+}/head", RemoveRoleHead).Methods("DELETE")
}
