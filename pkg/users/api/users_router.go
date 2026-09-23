package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// UsersHandler handles routing
func Router(router *mux.Router) {
	// Public routes (no authentication required)
	publicRoute := router.PathPrefix("/api/v1/auth").Subrouter()
	publicRoute.HandleFunc("/register", CreatUsers).Methods("POST")
	publicRoute.HandleFunc("/login", Login).Methods("POST")

	// Protected routes (authentication required)
	protectedRoute := router.PathPrefix("/api/v1/auth").Subrouter()
	protectedRoute.Use(req.AuthMiddleware)
	protectedRoute.HandleFunc("/logout", Logout).Methods("POST")
	// The list of roles used to be public. It is only useful to a signed-in app.
	protectedRoute.HandleFunc("/roles", GetAllRoles).Methods("GET")

	userRoute := router.PathPrefix("/api/v1/user").Subrouter()
	userRoute.Use(req.AuthMiddleware)
	userRoute.HandleFunc("", GetUser).Methods("GET")
	userRoute.HandleFunc("/location", AddOrUpdateUserLocation).Methods("POST")
	userRoute.HandleFunc("/photo", UpdateUserPhotoHandler).Methods("PATCH")
	userRoute.HandleFunc("/password", ChangePasswordHandler).Methods("PATCH")

	// Admin-only routes: creating users, designating who leads each role,
	// and changing what role a user holds are all Admin-exclusive — Gideon/
	// Unit Head/Team Lead must not reach these even though some of them
	// share the rest of the /admin subrouter below.
	adminOnlyRoute := router.PathPrefix("/api/v1/admin").Subrouter()
	adminOnlyRoute.Use(req.AuthMiddlewareAdmin)
	adminOnlyRoute.HandleFunc("/register", AdminCreateUser).Methods("POST")
	adminOnlyRoute.HandleFunc("/register/bulk", BulkCreateUsers).Methods("POST")
	adminOnlyRoute.HandleFunc("/register/bulk/{job_id:[0-9]+}", GetBulkImportJobStatus).Methods("GET")
	adminOnlyRoute.HandleFunc("/roles/assign-head", AssignRoleHead).Methods("POST")
	adminOnlyRoute.HandleFunc("/roles/{roleId:[0-9]+}/head", RemoveRoleHead).Methods("DELETE")
	adminOnlyRoute.HandleFunc("/users/{user_id}/roles", UpdateUserRoleHandler).Methods("PATCH")
	adminOnlyRoute.HandleFunc("/users/{user_id}/reset-password", ResetUserPasswordHandler).Methods("POST")

	// Scoped user-management routes: any authenticated user may reach these,
	// but each handler's usecase (AuthorizeActingOnUser / VisibleUserIds)
	// restricts what they actually see or touch to themselves, members of a
	// unit they permanently head, or members of an operation+role group
	// they currently lead as Team Lead — Admin/Gideon remain unrestricted.
	// Previously gated by AuthMiddlewareAdminOrGideonOrUnitHead, which could
	// only ever admit a Team Lead if they also separately held the Unit
	// Head role, defeating the point of a per-operation-scoped lead.
	adminRoute := router.PathPrefix("/api/v1/admin").Subrouter()
	adminRoute.Use(req.AuthMiddleware)
	adminRoute.HandleFunc("/users/locations", GetAllUsersLocationsHandler).Methods("GET")
	adminRoute.HandleFunc("/users/{user_id}/location-history", GetUserLocationHistoryHandler).Methods("GET")
	adminRoute.HandleFunc("/users/{user_id}", UpdateUserHandler).Methods("PATCH")
	adminRoute.HandleFunc("/users/{user_id}", DeleteUserHandler).Methods("DELETE")
	adminRoute.HandleFunc("/users/count", GetUserCountHandler).Methods("GET")
	adminRoute.HandleFunc("/users/activity-logs", GetUserActivityLogsHandler).Methods("GET")
}
