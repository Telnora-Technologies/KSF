package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/guide/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	specialModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func guideAPIDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &opModel.Operations{},
		&specialModel.SpecialRoleAssignment{}, &attendanceModel.Attendance{}, &notificationsModel.Notification{}, &model.Question{}))
	database.SetTestDB(db)
	return db
}

func guideAPIUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "X", UserName: strings.ToLower(name), Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

func guideCall(t *testing.T, user userModel.Users, hat, path string) (int, map[string]interface{}) {
	t.Helper()
	router := mux.NewRouter()
	sub := router.PathPrefix("/api/v1/guide").Subrouter()
	sub.Use(req.ActingRoleMiddleware)
	sub.HandleFunc("/me", GetMe).Methods("GET")
	sub.HandleFunc("/ask", Ask).Methods("GET")
	r := httptest.NewRequest("GET", path, nil)
	if hat != "" {
		r.Header.Set(userModel.ActingRoleHeader, hat)
	}
	r = req.WithLoggedInUserForTest(r, user)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, r)
	var env map[string]interface{}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &env))
	return w.Code, env
}

func TestGuideApiFollowsTheActingRoleHeader(t *testing.T) {
	db := guideAPIDB(t)
	both := guideAPIUser(t, db, "Both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)

	lines := func(hat string) string {
		code, env := guideCall(t, both, hat, "/api/v1/guide/me")
		require.Equal(t, http.StatusOK, code, hat)
		data := env["data"].(map[string]interface{})
		parts := []string{}
		for _, l := range data["lines"].([]interface{}) {
			parts = append(parts, l.(string))
		}
		return strings.Join(parts, " ")
	}
	require.Contains(t, lines("admin"), "You are signed in as Admin.")
	require.Contains(t, lines("FINANCE"), "You are signed in as Finance (the Faithful Steward).")
	require.Contains(t, lines(""), "You are signed in as Admin.", "no header: as before")

	for _, path := range []string{"/api/v1/guide/me", "/api/v1/guide/ask?q=hello"} {
		code, env := guideCall(t, both, "inventory", path)
		require.Equal(t, http.StatusForbidden, code, path)
		require.Equal(t, "Your role changed. Please choose your role again.", env["message"])
	}
}
