package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	opModel "github.com/ksf-service/pkg/operations/model"
	specialModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func assistantAPIDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.Operations{}, &specialModel.SpecialRoleAssignment{}))
	database.SetTestDB(db)
	return db
}

func assistantAPIUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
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

func say(t *testing.T, user userModel.Users, hat, text string) (int, map[string]interface{}) {
	t.Helper()
	router := mux.NewRouter()
	sub := router.PathPrefix("/api/v1/assistant").Subrouter()
	sub.Use(req.ActingRoleMiddleware)
	sub.HandleFunc("/message", Message).Methods("POST")
	body, _ := json.Marshal(map[string]string{"answer": text})
	r := httptest.NewRequest("POST", "/api/v1/assistant/message", bytes.NewReader(body))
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

func messagesOf(env map[string]interface{}) string {
	data, _ := env["data"].(map[string]interface{})
	parts := []string{}
	if ms, ok := data["messages"].([]interface{}); ok {
		for _, m := range ms {
			parts = append(parts, m.(string))
		}
	}
	return strings.Join(parts, " | ")
}

func TestAssistantApiFollowsTheActingRoleHeader(t *testing.T) {
	db := assistantAPIDB(t)
	both := assistantAPIUser(t, db, "Both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)

	// Admin hat: money talk is refused, even though the person also holds Finance.
	code, env := say(t, both, "admin", "how much do we have")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, "Money matters are only for the Finance role.", messagesOf(env))

	// Finance hat: the Admin's question is not theirs to ask.
	code, env = say(t, both, "finance", "any problems")
	require.Equal(t, http.StatusOK, code)
	require.Contains(t, messagesOf(env), "I cannot do that one for your role.")

	// A role that is not theirs: a plain 403, nothing is answered.
	code, env = say(t, both, "secretariat", "plan a meeting")
	require.Equal(t, http.StatusForbidden, code)
	require.Equal(t, "Your role changed. Please choose your role again.", env["message"])
	require.Equal(t, false, env["success"])
}
