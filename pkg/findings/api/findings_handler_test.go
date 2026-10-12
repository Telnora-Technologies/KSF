package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/findings/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func apiDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&notificationsModel.Notification{}, &notificationsModel.PushToken{}, &model.Finding{}, &model.JobRun{}))
	database.SetTestDB(db)
	return db
}

func apiUser(t *testing.T, db *gorm.DB, name string, role userModel.Role) userModel.Users {
	u := userModel.Users{Firstname: name, Lastname: "X", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	r := userModel.Roles{}
	require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
	require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
	u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	return u
}

type envelope struct {
	Success bool                   `json:"success"`
	Message string                 `json:"message"`
	Data    map[string]interface{} `json:"data"`
}

func call(t *testing.T, user userModel.Users, method, path, body string) (int, envelope) {
	t.Helper()
	router := mux.NewRouter()
	// the real router also has AuthMiddlewareAdmin; here the logged-in user is put in place by hand
	g := router.PathPrefix("/api/v1/findings").Subrouter()
	g.HandleFunc("", List).Methods("GET")
	g.HandleFunc("/summary", Summary).Methods("GET")
	g.HandleFunc("/run", RunChecksNow).Methods("POST")
	g.HandleFunc("/{id}", Get).Methods("GET")
	g.HandleFunc("/{id}/acknowledge", Acknowledge).Methods("POST")
	g.HandleFunc("/{id}/resolve", Resolve).Methods("POST")
	r := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	r = req.WithLoggedInUserForTest(r, user)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, r)
	var env envelope
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &env))
	return w.Code, env
}

func TestFindingsApi(t *testing.T) {
	db := apiDB(t)
	admin := apiUser(t, db, "Ada", userModel.ROLE_ADMIN)
	member := apiUser(t, db, "Dan", userModel.ROLE_ACCESS_CONTROL)
	now := time.Now()
	f := model.Finding{DedupeKey: "op_no_gideon:operation:1", Kind: "op_no_gideon", SubjectType: "operation", SubjectID: 1, SubjectLabel: "Dawn March",
		Severity: "critical", Title: "Dawn March has no Gideon", Why: "why", Suggestion: "assign", Status: "open",
		FirstSeen: now.Add(-5 * time.Hour), LastSeen: now, OpenedAt: now.Add(-5 * time.Hour), Occurrences: 1}
	require.NoError(t, db.Create(&f).Error)

	// non-admins are refused
	code, env := call(t, member, "GET", "/api/v1/findings", "")
	require.Equal(t, http.StatusForbidden, code)
	require.False(t, env.Success)

	code, env = call(t, admin, "GET", "/api/v1/findings?status=open&limit=10", "")
	require.Equal(t, http.StatusOK, code)
	list := env.Data["findings"].([]interface{})
	require.Len(t, list, 1)
	first := list[0].(map[string]interface{})
	require.Equal(t, "critical, open 5 h, not yet seen", first["score_reason"])
	require.EqualValues(t, 115, first["score"])
	require.Equal(t, "op_no_gideon", first["kind"])
	require.Equal(t, "open", first["status"])
	require.EqualValues(t, 1, env.Data["count"])

	code, env = call(t, admin, "GET", "/api/v1/findings/summary", "")
	require.Equal(t, http.StatusOK, code)
	require.EqualValues(t, 1, env.Data["open"])
	require.EqualValues(t, 1, env.Data["critical"])
	require.Equal(t, true, env.Data["jobs_ok"])

	code, env = call(t, admin, "POST", "/api/v1/findings/1/acknowledge", `{"note":"on it"}`)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, "acknowledged", env.Data["status"])
	require.Equal(t, "on it", env.Data["note"])

	code, env = call(t, admin, "GET", "/api/v1/findings/1", "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, "Dawn March", env.Data["subject_label"])

	code, env = call(t, admin, "POST", "/api/v1/findings/1/resolve", "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, "resolved", env.Data["status"])
	require.Contains(t, env.Message, "may open it again")

	code, env = call(t, admin, "GET", "/api/v1/findings?status=all", "")
	require.Len(t, env.Data["findings"].([]interface{}), 1)
	code, env = call(t, admin, "GET", "/api/v1/findings", "")
	require.Len(t, env.Data["findings"].([]interface{}), 0, "resolved ones are not in the default list")

	code, _ = call(t, admin, "POST", "/api/v1/findings/77/resolve", "")
	require.Equal(t, http.StatusBadRequest, code)
	code, _ = call(t, admin, "GET", "/api/v1/findings?status=bogus", "")
	require.Equal(t, http.StatusBadRequest, code)

	// run now: tables of other modules are missing here, so detectors fail one by one, and it still answers
	code, env = call(t, admin, "POST", "/api/v1/findings/run", "")
	require.Equal(t, http.StatusOK, code)
	require.EqualValues(t, 13, env.Data["detectors"])
	require.NotNil(t, env.Data["failed_detectors"])

	require.Eventually(t, func() bool {
		var n int64
		db.Model(&userModel.Audit{}).Where("action = ?", "findings").Count(&n)
		return n >= 3
	}, 3*time.Second, 20*time.Millisecond)
}
