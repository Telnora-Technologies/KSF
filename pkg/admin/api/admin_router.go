package api

import (
	"github.com/gorilla/mux"
	userhandler "github.com/ksf-service/pkg/users/api"
	req "github.com/ksf-service/utils/http"
)

// AdminHandler handles routing
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/admin").Subrouter()

	// add auth middleware
	baseRoute.Use(req.AuthMiddlewareAdmin)
	baseRoute.HandleFunc("/roles", userhandler.GetAllRoles).Methods("GET")
	baseRoute.HandleFunc("/other-user", AdminCreateOtherUser).Methods("POST")
	baseRoute.HandleFunc("/other-user/{user_id}", AdminEditOtherUser).Methods("PATCH")
	baseRoute.HandleFunc("/other-user/upload", AdminuploadHandler).Methods("POST")
	baseRoute.HandleFunc("/audit-logs/{user_id}", AdminGetAuditLogsForUser).Methods("GET")
	baseRoute.HandleFunc("/audit-logs", AdminGetAllAuditLogs).Methods("GET")
	baseRoute.HandleFunc("/analytics", AdminAnalytics).Methods("GET")

	// User endpoints: any authenticated user may reach these, but each is
	// scoped by AuthorizeActingOnUser/VisibleUserIds to Admin/Gideon
	// (unrestricted), a Unit Head's own unit, or a Team Lead's own
	// currently-led team — see the equivalent comment in
	// pkg/users/api/users_router.go for why this isn't Unit-Head-role-gated.
	userRoute := router.PathPrefix("/api/v1/admin").Subrouter()
	userRoute.Use(req.AuthMiddleware)
	userRoute.HandleFunc("/user/{user_id}", AdminGetUser).Methods("GET")
	userRoute.HandleFunc("/users", AdminGetAllUsers).Methods("GET")
	userRoute.HandleFunc("/users/export", AdminGetAllUsersForExport).Methods("GET")
	userRoute.HandleFunc("/users/search", AdminSearchUsers).Methods("GET")

	// Other-user listing is also needed by Access Control (e.g. vehicle owner lookups)
	otherUserReadRoute := router.PathPrefix("/api/v1/admin").Subrouter()
	otherUserReadRoute.Use(req.AuthMiddlewareAdminOrAccessControl)
	otherUserReadRoute.HandleFunc("/other-user", AdminGetAllOtherUsers).Methods("GET")
}
