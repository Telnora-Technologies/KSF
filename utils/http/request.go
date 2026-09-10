package http

import (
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

var Currentuser userModel.Users

func GetLoggedInUser() userModel.Users {
	return Currentuser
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
			// Set and hold user
			Currentuser = user
			next.ServeHTTP(w, r)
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

		// Set and hold user
		Currentuser = user
		next.ServeHTTP(w, r)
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

		// Set and hold user
		Currentuser = user
		next.ServeHTTP(w, r)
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

		// Set and hold user
		Currentuser = user
		next.ServeHTTP(w, r)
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

		// Set and hold user
		Currentuser = user
		next.ServeHTTP(w, r)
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

		// Set and hold user
		Currentuser = user
		next.ServeHTTP(w, r)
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

		// Set and hold user
		Currentuser = user
		next.ServeHTTP(w, r)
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

		// Set and hold user
		Currentuser = user
		next.ServeHTTP(w, r)
	})
}
