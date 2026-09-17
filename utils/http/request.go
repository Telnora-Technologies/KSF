package http

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"

	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/system_settings/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	crypt "github.com/ksf-service/utils/encryption"
	"github.com/ksf-service/utils/token"
)

// loggedInUserContextKey is the request-context key the auth middlewares
// attach the authenticated user under. A single package-level variable was
// used here before — since Go serves each request on its own goroutine, that
// let concurrent requests race on the same shared value, occasionally
// running one request's handler with a DIFFERENT request's user attached.
// Storing the user on the request's own context makes it request-scoped and
// race-free.
type contextKey string

const loggedInUserContextKey contextKey = "loggedInUser"

// withLoggedInUser returns a copy of r carrying user in its context.
func withLoggedInUser(r *http.Request, user userModel.Users) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), loggedInUserContextKey, user))
}

// GetLoggedInUser returns the user an auth middleware attached to this
// specific request. Must be called with the same *http.Request the handler
// received (or one derived from it) after passing through an AuthMiddleware*.
func GetLoggedInUser(r *http.Request) userModel.Users {
	user, _ := r.Context().Value(loggedInUserContextKey).(userModel.Users)
	return user
}

func GetRequestBody(r *http.Request, item interface{}) error {
	err := json.NewDecoder(r.Body).Decode(&item)
	if err != nil {
		return err
	}
	return nil
}

func GetRequestParams(r *http.Request, param string) (string, error) {
	vars := mux.Vars(r) // Get path variables
	item := vars[param]
	if item == "" {
		return "", fmt.Errorf(fmt.Sprintf("%s not found", param))
	}
	return item, nil
}

func GetRequestQueryItem(r *http.Request, item string) string {
	query := r.URL.Query()
	res := query.Get(item)
	return res
}

func GetPossibleTransactionFilters(r *http.Request) map[string]string {
	query := r.URL.Query()
	filters := map[string]string{
		"start_date":   query.Get("start_date"),
		"end_date":     query.Get("end_date"),
		"status":       query.Get("status"),
		"payment_type": query.Get("payment_type"),
		"reversal":     query.Get("reversal"),
		"drcr":         query.Get("drcr"),
		"page":         query.Get("page"),
	}

	for key, value := range filters {
		if value == "" {
			delete(filters, key)
		}
	}
	return filters
}

func GetRequestHeaderItem(r *http.Request, item string) string {
	headers := r.Header
	res := headers.Get(item)
	return res
}

func fetchUserFromToken(r *http.Request) (userModel.Users, string, error) {
	header := GetRequestHeaderItem(r, "Authorization")
	if header == "" {
		return userModel.Users{}, "", fmt.Errorf("authorization header not found")
	}
	// Validate the header
	const bearerPrefix = "Bearer "
	if len(header) < len(bearerPrefix) || header[:len(bearerPrefix)] != bearerPrefix {
		return userModel.Users{}, "", fmt.Errorf("authorization header not found")
	}
	tokenStr := strings.TrimSpace(header[len(bearerPrefix):])
	if tokenStr == "" {
		return userModel.Users{}, "", fmt.Errorf("authorization header not found")
	}

	// Check if token is still active in Redis
	isActive, err := token.VerifyToken(tokenStr)
	if err != nil {
		log.Println("error verifying token:", err)
		return userModel.Users{}, "", fmt.Errorf("error verifying token")
	}
	if !isActive {
		return userModel.Users{}, "", fmt.Errorf("token is no longer valid - user logged out")
	}

	// Decode the JWT
	jwt, err := crypt.DecodeJwt(tokenStr)
	if err != nil {
		log.Println("error decoding jwt", err)
		return userModel.Users{}, "", fmt.Errorf("authorization header not found")
	}
	claimsMap, ok := jwt["user"].(map[string]interface{})
	if !ok {
		return userModel.Users{}, "", fmt.Errorf("authorization header not found")
	}
	var userID uint
	switch v := claimsMap["ID"].(type) {
	case float64:
		userID = uint(v)
	case int:
		userID = uint(v)
	case uint:
		userID = v
	default:
		return userModel.Users{}, "", fmt.Errorf("Invalid user ID type in JWT")
	}
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return userModel.Users{}, "", fmt.Errorf("error fetching user: %v", err)
	}
	return user, tokenStr, nil
}

func AuthMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}

		// Skip lockdown check for system/lockdown endpoint
		if r.URL.Path == "/api/v1/system/lockdown" {
			next.ServeHTTP(w, withLoggedInUser(r, user))
			return
		}

		// Check lockdown status for non-admin/gideon users
		isAdminOrGideon := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == "admin" || role.Role.Name == "gideon") {
				isAdminOrGideon = true
				break
			}
		}

		if !isAdminOrGideon {
			// Check lockdown status
			settingsRepo := repository.NewSystemSettingsRepository(database.GetDB())
			settings, err := settingsRepo.GetSettings()
			if err != nil {
				log.Println("error fetching lockdown settings:", err)
			} else if settings.Lockdown {
				SendSuccessResponse(w, false, nil, "System is currently in lockdown. Contact administrator.", http.StatusForbidden)
				return
			}
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have admin role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAdmin := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_ADMIN {
				isAdmin = true
				break
			}
		}
		if !isAdmin {
			log.Println("user does not have admin role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareAdminOrAccessControl(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_ACCESS_CONTROL) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin or access_control role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrGideonOrAccessControl gates Access Control's
// sensitive reads (VIP visit history, badge/vehicle activity logs,
// expired-list/by-number lookups) — these were reachable by any of the 10
// roles under plain AuthMiddleware, letting e.g. a Crowd Control officer
// pull a VIP member's full visit history or org-wide badge scan logs, data
// with no connection to their own role's domain.
func AuthMiddlewareAdminOrGideonOrAccessControl(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_ACCESS_CONTROL) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, or access_control role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrGideonOrAccessControlOrMonitoring gates Access
// Control's overview reads (the plain badge/pass/member/vehicle lists) —
// broader than the sensitive-detail gate above, because Monitoring &
// Evaluation's and Surveillance's entire operational purpose is org-wide
// oversight (the same reasoning already applied to geofencing reads in this
// codebase), and Surveillance's dashboard already has a real, working
// dependency on the badge list. Every other field role (Crowd Control,
// Traffic Unit, Quick Response) has no demonstrated need for this data and
// is not included.
func AuthMiddlewareAdminOrGideonOrAccessControlOrMonitoring(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_ACCESS_CONTROL || role.Role.Name == userModel.ROLE_SURVEILLANCE || role.Role.Name == userModel.ROLE_MONITORING) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, access_control, surveillance, or monitoring role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrGideonOrAccessControlOrMonitoringOrTrafficUnit gates
// the VIP Vehicle overview list only — same role set as the badges/vip-pass
// overview above, plus Traffic Unit. Traffic Unit's own VIPVehiclesScreen
// frontend calls this endpoint but traffic_unit was never included in any
// tier of the shared badge/pass/vehicle middleware, so every call 403'd;
// live-tested and confirmed. Kept as its own function (rather than adding
// traffic_unit to the shared badges/vip-pass overview) since Traffic Unit
// has no need for badge/VIP-pass data, only vehicles.
func AuthMiddlewareAdminOrGideonOrAccessControlOrMonitoringOrTrafficUnit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_ACCESS_CONTROL || role.Role.Name == userModel.ROLE_SURVEILLANCE || role.Role.Name == userModel.ROLE_MONITORING || role.Role.Name == userModel.ROLE_TRAFFIC_UNIT) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, access_control, surveillance, monitoring, or traffic_unit role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrGideonOrAccessControlOrTrafficUnit gates VIP Vehicle
// detail/search reads only — same reasoning as the function above.
func AuthMiddlewareAdminOrGideonOrAccessControlOrTrafficUnit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_ACCESS_CONTROL || role.Role.Name == userModel.ROLE_TRAFFIC_UNIT) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, access_control, or traffic_unit role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrTrafficUnitOrAccessControl gates the parking
// package's mutation routes — that package previously used plain
// AuthMiddleware for everything, letting any authenticated user of any role
// create/mutate parking records or flip a vehicle's parking status.
func AuthMiddlewareAdminOrTrafficUnitOrAccessControl(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_TRAFFIC_UNIT || role.Role.Name == userModel.ROLE_ACCESS_CONTROL) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, traffic_unit, or access_control role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrTrafficUnit gates traffic_control's vehicle/parking
// mutation routes — that package previously used plain AuthMiddleware
// (any authenticated user, any role) for everything, letting any user clear
// a vehicle for gate access or open/close a parking zone.
func AuthMiddlewareAdminOrTrafficUnit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_TRAFFIC_UNIT) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin or traffic_unit role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrGideonOrQRF gates the QRF incident-workflow routes
// (accept/en-route/on-scene/close/note/media) — these previously used plain
// AuthMiddleware, letting any authenticated user of any role act on any
// incident in the shared QRF queue. Deliberately does NOT restrict an action
// to only the specific responder an incident is assigned to: incidents in
// this queue are a shared team responsibility, so any QRF member (or
// Admin/Gideon) may act on any of them, e.g. close an incident a teammate
// accepted.
func AuthMiddlewareAdminOrGideonOrQRF(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_QUICK_RESPONSE) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, or quick_response role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrGideonOrFieldResponse covers every role that can
// claim and work an incident out of a role-based shared queue (the pattern
// Quick Response originated): QRF itself, plus access_control, surveillance,
// crowd_control, and traffic_unit now that Gideon can reassign an incident
// to any of those roles' own queues, not just QRF's.
func AuthMiddlewareAdminOrGideonOrFieldResponse(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN ||
				role.Role.Name == userModel.ROLE_GIDEON ||
				role.Role.Name == userModel.ROLE_QUICK_RESPONSE ||
				role.Role.Name == userModel.ROLE_ACCESS_CONTROL ||
				role.Role.Name == userModel.ROLE_SURVEILLANCE ||
				role.Role.Name == userModel.ROLE_CROWD_CONTROL ||
				role.Role.Name == userModel.ROLE_TRAFFIC_UNIT) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have a field-response role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareAdminOrGideonOrCrowdControl(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_CROWD_CONTROL) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, or crowd_control role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareAdminOrGideonOrMonitoring(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_MONITORING) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, or monitoring role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareGideon(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have gideon role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isGideon := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_GIDEON {
				isGideon = true
				break
			}
		}
		if !isGideon {
			log.Println("user does not have a gideon role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareAdminOrGideon(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin or gideon role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareAdminOrGideonOrUnitHead(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), http.StatusUnauthorized)
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		if len(user.Roles) == 0 {
			log.Println("user does not have required role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_UNIT_HEAD) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, gideon, or unit head role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}
