package http

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"

	"github.com/gorilla/mux"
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

// ActingRoleMiddleware puts the person's "hat" on for the routes behind it (the Assistant, the Guide and the
// Tutor; every other route ignores the header and keeps working on all of the person's roles). It reads the
// X-Acting-Role header: missing or empty means no hat (today's behaviour, all roles together); a role the person
// does not hold (any more; case-insensitive, roster roles and a running operation's Gideon count) is refused with a plain 403 saying "Your role changed. Please choose your role again." (the apps reload the roles on that exact text); otherwise the logged-in user
// of this request keeps ONLY that role. Use it after an AuthMiddleware.
func ActingRoleMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The phone or browser id travels with the person, for the Finance flows of the Assistant (the protected seat).
		user := GetLoggedInUser(r)
		user.DeviceID = strings.TrimSpace(r.Header.Get(userModel.FinanceDeviceHeader))
		user.DeviceChecked = true
		raw := strings.TrimSpace(r.Header.Get(userModel.ActingRoleHeader))
		if raw == "" {
			next.ServeHTTP(w, withLoggedInUser(r, user))
			return
		}
		role := userModel.ParseActingRole(raw)
		if !user.HoldsRole(role) && !(role == userModel.ROLE_GIDEON && user.IsGideonOfAnOperation()) {
			SendSuccessResponse(w, false, nil, userModel.ActingRoleStaleMessage, http.StatusForbidden)
			return
		}
		user.NarrowToActingRole(role)
		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// WithLoggedInUserForTest attaches user to r's context exactly as an
// AuthMiddleware* would after a successful JWT/Redis check. Exported so
// handler-level tests elsewhere in the codebase can call a handler function
// directly (real DB, real usecase, real audit write) without also having to
// stand up the token/Redis pipeline just to get past auth.
func WithLoggedInUserForTest(r *http.Request, user userModel.Users) *http.Request {
	return withLoggedInUser(r, user)
}

// G7f: the raw json decode error (e.g. "json: cannot unmarshal number into
// Go struct field ...") used to be returned as-is, and every one of the ~78
// call sites across the backend that use this to read a request body then
// handed that exact raw text straight back to the caller - a clean, generic
// message here fixes all of them at once, rather than editing each handler.
func GetRequestBody(r *http.Request, item interface{}) error {
	if err := json.NewDecoder(r.Body).Decode(&item); err != nil {
		return errors.New("invalid request body")
	}
	return nil
}

func GetRequestParams(r *http.Request, param string) (string, error) {
	vars := mux.Vars(r) // Get path variables
	item := vars[param]
	if item == "" {
		return "", fmt.Errorf("%s not found", param)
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

// ErrPasswordChangeRequired is returned for a user whose password was reset by
// an Admin: until they choose their own, the only things they may do are change
// the password, read their own profile, and sign out.
var ErrPasswordChangeRequired = errors.New("you must change your password before continuing")

// ErrAccountNotActive is returned for a suspended or inactive account. It maps
// to 401 on purpose: the app treats 401 as "the session ended" and returns the
// person to the login screen, which is exactly what should happen.
var ErrAccountNotActive = errors.New("this account is not active. Contact your administrator")

// checkAccountAccess decides whether an already-authenticated user may make
// this request at all: the account must be active, and a person whose password
// was reset by an Admin may only change it (see passwordChangeAllowed).
func checkAccountAccess(user userModel.Users, method, path string) error {
	if !user.IsActive() {
		return ErrAccountNotActive
	}
	if user.MustChangePassword && !passwordChangeAllowed(method, path) {
		return ErrPasswordChangeRequired
	}
	return nil
}

func passwordChangeAllowed(method, path string) bool {
	path = strings.TrimRight(path, "/")
	switch {
	case method == http.MethodPatch && path == "/api/v1/user/password":
		return true
	case method == http.MethodGet && path == "/api/v1/user":
		return true
	case method == http.MethodPost && path == "/api/v1/auth/logout":
		return true
	}
	return false
}

// authFailureStatus maps a token/user lookup failure to its HTTP status. A
// pending password change is 403, not 401: the app treats every 401 as "the
// session ended" and signs the person out, which would trap them.
func authFailureStatus(err error) int {
	if errors.Is(err, ErrPasswordChangeRequired) {
		return http.StatusForbidden
	}
	return http.StatusUnauthorized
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
	return fetchUserFromTokenString(tokenStr, r)
}

// fetchUserFromTokenString is fetchUserFromToken's actual verify-decode-fetch
// core, split out so FetchUserFromTokenOrQuery below can reuse it with a
// token string pulled from somewhere other than the Authorization header.
func fetchUserFromTokenString(tokenStr string, r *http.Request) (userModel.Users, string, error) {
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
	if err := checkAccountAccess(user, r.Method, r.URL.Path); err != nil {
		return userModel.Users{}, "", err
	}
	return user, tokenStr, nil
}

// FetchUserFromTokenOrQuery is fetchUserFromToken plus one deliberate
// widening: if there's no Authorization header, it also accepts the same
// login token as a "token" query parameter. This is NOT part of the shared
// fetchUserFromToken/AuthMiddleware every ordinary REST endpoint uses - a
// token sitting in a URL can end up in server access logs or browser
// history, which is fine to accept only where there's no alternative.
// That's exactly the situation for the chat WebSocket upgrade request: a
// browser's native WebSocket client can never attach a custom Authorization
// header to it (the phone app's can, and keeps using the header path
// unchanged via fetchUserFromToken above). Exported for
// pkg/chat/websocket's HandleChatConnection, the only caller.
func FetchUserFromTokenOrQuery(r *http.Request) (userModel.Users, string, error) {
	header := GetRequestHeaderItem(r, "Authorization")
	const bearerPrefix = "Bearer "
	if len(header) >= len(bearerPrefix) && header[:len(bearerPrefix)] == bearerPrefix {
		if tokenStr := strings.TrimSpace(header[len(bearerPrefix):]); tokenStr != "" {
			return fetchUserFromTokenString(tokenStr, r)
		}
	}
	tokenStr := strings.TrimSpace(GetRequestQueryItem(r, "token"))
	if tokenStr == "" {
		return userModel.Users{}, "", fmt.Errorf("authorization header not found")
	}
	return fetchUserFromTokenString(tokenStr, r)
}

func AuthMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
			return
		}
		err = user.GetRoles()
		if err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}

		// (System lockdown was removed from APK 1. It used to be checked here for
		// non-Admin, non-Gideon users; a leftover "lockdown" flag in the database
		// can therefore never lock anyone out.)
		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

func AuthMiddlewareAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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

// AuthMiddlewareAdminOrTrafficUnitOrAccessControlOrQRF is
// AuthMiddlewareAdminOrTrafficUnitOrAccessControl plus Quick Response —
// QRF's own LiveVehicleEntryScreen records/updates parking entries too (a
// vehicle QRF stops at a checkpoint still needs a parking record), and the
// original three-role gate above left QRF's writes 403ing with no way
// through.
func AuthMiddlewareAdminOrTrafficUnitOrAccessControlOrQRF(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_TRAFFIC_UNIT || role.Role.Name == userModel.ROLE_ACCESS_CONTROL || role.Role.Name == userModel.ROLE_QUICK_RESPONSE) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin, traffic_unit, access_control, or quick_response role")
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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

// AuthMiddlewareAdminOrMonitoring is the write-tier sibling of
// AuthMiddlewareAdminOrGideonOrMonitoring: Gideon is an operation-only role,
// so it may read oversight data but not change it.
func AuthMiddlewareAdminOrMonitoring(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_MONITORING) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin or monitoring role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}

		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// AuthMiddlewareAdminOrInventory lets in the Admin and the Guardian (the Inventory role): the tier that
// keeps and issues what the force owns. Others reach only the few inventory routes that are open to every
// signed-in person (confirming a handover addressed to them) or to a Gideon / team lead (a request).
func AuthMiddlewareAdminOrInventory(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
			return
		}
		if err = user.GetRoles(); err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		isAuthorized := false
		for _, role := range user.Roles {
			if role.Role != nil && (role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_INVENTORY) {
				isAuthorized = true
				break
			}
		}
		if !isAuthorized {
			log.Println("user does not have admin or inventory role")
			SendSuccessResponse(w, false, nil, "Unauthorized access", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, withLoggedInUser(r, user))
	})
}

// FinanceOnlyMessage is the plain sentence every non-holder gets on a Finance route (the Admin included).
const FinanceOnlyMessage = "Only the Finance role can see this."

// financeGate is the door itself, after the person is known. It attaches the phone/browser id of the request to
// the person (DeviceID), lets in only Finance holders, and (when needDevice is set) only from the phone or browser
// the holder registered for Finance. It answers the request itself when it refuses.
func financeGate(w http.ResponseWriter, r *http.Request, user userModel.Users, needDevice bool, next http.Handler) {
	user.DeviceID = strings.TrimSpace(r.Header.Get(userModel.FinanceDeviceHeader))
	user.DeviceChecked = true
	holds := false
	for _, role := range user.Roles {
		if role.Role != nil && role.Role.Name == userModel.ROLE_FINANCE {
			holds = true
		}
	}
	if !holds {
		SendSuccessResponse(w, false, nil, FinanceOnlyMessage, http.StatusForbidden)
		return
	}
	if needDevice {
		if check := userModel.SeatHooks.CheckDevice; check != nil {
			if okDevice, reason, msg := check(user, user.DeviceID); !okDevice {
				SendSuccessResponse(w, false, map[string]string{"reason": reason}, msg, http.StatusForbidden)
				return
			}
		}
	}
	next.ServeHTTP(w, withLoggedInUser(r, user))
}

// FinanceGateForTest runs the door for a person a test already loaded (the token check needs Redis).
func FinanceGateForTest(w http.ResponseWriter, r *http.Request, user userModel.Users, needDevice bool, next http.Handler) {
	financeGate(w, r, user, needDevice, next)
}

func financeMiddleware(needDevice bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
			return
		}
		if err = user.GetRoles(); err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		financeGate(w, r, user, needDevice, next)
	})
}

// AuthMiddlewareFinance lets in ONLY people who hold the Finance role (the Faithful Steward, at most two), and
// only from the phone or browser that holder registered for Finance (the protected seat, owner decision
// 2026-10-16). The Admin is deliberately not let in: money is private to Finance. A request from another device
// is refused with 403 and a short "reason" (update_app, needs_seat_code, wrong_device) so the app opens the
// right screen.
func AuthMiddlewareFinance(next http.Handler) http.Handler { return financeMiddleware(true, next) }

// AuthMiddlewareFinanceSeat is the same holders-only door for the Seat routes, WITHOUT the registered-phone rule:
// a holder on a new phone must be able to reach the "enter your seat code" step. Every step that changes
// something still needs the seat code.
func AuthMiddlewareFinanceSeat(next http.Handler) http.Handler { return financeMiddleware(false, next) }

// SecretaryOnlyMessage is the plain sentence everyone but the Secretary gets on a Secretariat route (the Admin too).
const SecretaryOnlyMessage = "Only the Secretary can do that."

// AuthMiddlewareSecretariat lets in ONLY people who hold the Secretariat role (the Secretary). The Admin is
// deliberately not let in: the Admin only receives what the Secretary sends, like everyone else.
func AuthMiddlewareSecretariat(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
			return
		}
		if err = user.GetRoles(); err != nil {
			log.Println("error getting user roles", err)
			SendSuccessResponse(w, false, nil, "Invalid user", 405)
			return
		}
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_SECRETARIAT {
				next.ServeHTTP(w, withLoggedInUser(r, user))
				return
			}
		}
		SendSuccessResponse(w, false, nil, SecretaryOnlyMessage, http.StatusForbidden)
	})
}

func AuthMiddlewareGideon(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, err := fetchUserFromToken(r)
		if err != nil {
			log.Println("error fetching user from token:", err)
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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
			SendSuccessResponse(w, false, nil, err.Error(), authFailureStatus(err))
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

// C2c: AuthMiddlewareAdminOrGideonOrUnitHead and
// AuthMiddlewareAdminOrGideonOrUnitHeadOrMonitoring used to live here - their
// Unit Head branch was removed along with the rest of the retired units
// system, at which point each was identical to the already-existing
// AuthMiddlewareAdminOrGideon / AuthMiddlewareAdminOrGideonOrMonitoring
// above, so their one real caller (pkg/operations/api/operations_router.go)
// now uses those directly instead of carrying a duplicate. Already confirmed
// functionally inert for Unit Head specifically on that route group anyway:
// every handler behind it self-scopes to the actual Gideon of the operation
// regardless of what this middleware lets through.
