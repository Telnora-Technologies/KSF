package api

import (
	"fmt"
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
	"github.com/ksf-service/pkg/tutor/model"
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
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&opModel.Operations{}, &specialModel.SpecialRoleAssignment{}, &model.Progress{}, &model.Profile{}))
	database.SetTestDB(db)
	return db
}

func apiUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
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

type envelope struct {
	Success bool            `json:"success"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

func call(t *testing.T, user userModel.Users, method, path, body string) (int, envelope) {
	t.Helper()
	router := mux.NewRouter()
	registerRoutes(router.PathPrefix("/api/v1/tutor").Subrouter())
	r := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	r = req.WithLoggedInUserForTest(r, user)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, r)
	var env envelope
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &env))
	return w.Code, env
}

func obj(t *testing.T, e envelope) map[string]interface{} {
	t.Helper()
	var m map[string]interface{}
	require.NoError(t, json.Unmarshal(e.Data, &m))
	return m
}

func TestTutorApiFlow(t *testing.T) {
	db := apiDB(t)
	pat := apiUser(t, db, "Pat")

	code, env := call(t, pat, "GET", "/api/v1/tutor/lessons", "")
	require.Equal(t, http.StatusOK, code)
	var list []map[string]interface{}
	require.NoError(t, json.Unmarshal(env.Data, &list))
	everyone := 0
	for _, l := range model.Lessons {
		for _, a := range l.Audience {
			if a == "everyone" {
				everyone++
				break
			}
		}
	}
	require.Len(t, list, everyone, "a plain user sees exactly the lessons meant for everyone")
	require.Equal(t, "first-day", list[0]["id"])
	require.Equal(t, "new", list[0]["status"])
	require.Equal(t, true, list[0]["recommended"])
	require.EqualValues(t, 5, list[0]["steps_total"])

	code, env = call(t, pat, "GET", "/api/v1/tutor/lessons/first-day", "")
	require.Equal(t, http.StatusOK, code)
	m := obj(t, env)
	require.Len(t, m["steps"], 5)
	q := m["questions"].([]interface{})[0].(map[string]interface{})
	require.NotContains(t, q, "correct")
	require.NotContains(t, q, "explanation")

	code, _ = call(t, pat, "GET", "/api/v1/tutor/lessons/admin-problems", "")
	require.Equal(t, http.StatusNotFound, code)
	code, _ = call(t, pat, "POST", "/api/v1/tutor/lessons/check-in/start", "")
	require.Equal(t, http.StatusNotFound, code)

	code, env = call(t, pat, "GET", "/api/v1/tutor/active", "")
	require.Equal(t, http.StatusOK, code)
	require.True(t, env.Success)
	require.True(t, len(env.Data) == 0 || string(env.Data) == "null")

	code, env = call(t, pat, "POST", "/api/v1/tutor/lessons/first-day/start", "")
	require.Equal(t, http.StatusOK, code)
	m = obj(t, env)
	require.Equal(t, "step", m["phase"])
	require.Equal(t, "header.notifications", m["step"].(map[string]interface{})["target"])
	require.Equal(t, "tap", m["step"].(map[string]interface{})["kind"])

	code, _ = call(t, pat, "POST", "/api/v1/tutor/active/advance", `{"action":"arrived"}`)
	require.Equal(t, http.StatusBadRequest, code)
	code, _ = call(t, pat, "POST", "/api/v1/tutor/active/advance", `not json`)
	require.Equal(t, http.StatusBadRequest, code)
	code, env = call(t, pat, "POST", "/api/v1/tutor/active/advance", `{"action":"tapped"}`)
	require.Equal(t, http.StatusOK, code)
	require.EqualValues(t, 1, obj(t, env)["step_index"])
	code, env = call(t, pat, "POST", "/api/v1/tutor/active/advance", `{"action":"back"}`)
	require.Equal(t, http.StatusOK, code)
	require.EqualValues(t, 0, obj(t, env)["step_index"])

	code, env = call(t, pat, "POST", "/api/v1/tutor/active/advance", `{"action":"hint"}`)
	require.Equal(t, http.StatusOK, code)
	require.NotEmpty(t, obj(t, env)["hint"])

	// answering before the quiz is refused
	code, _ = call(t, pat, "POST", "/api/v1/tutor/active/answer", `{"question":0,"choice":0}`)
	require.Equal(t, http.StatusBadRequest, code)

	for i := 0; i < 5; i++ {
		code, _ = call(t, pat, "POST", "/api/v1/tutor/active/advance", `{"action":"skip"}`)
		require.Equal(t, http.StatusOK, code)
	}
	code, env = call(t, pat, "GET", "/api/v1/tutor/active", "")
	m = obj(t, env)
	require.Equal(t, "quiz", m["phase"])
	require.Equal(t, "Where do you read what has been sent to you?", m["question"].(map[string]interface{})["text"])

	code, _ = call(t, pat, "POST", "/api/v1/tutor/active/answer", `{"question":0}`)
	require.Equal(t, http.StatusBadRequest, code)
	code, env = call(t, pat, "POST", "/api/v1/tutor/active/answer", `{"question":0,"choice":1}`)
	require.Equal(t, http.StatusOK, code)
	m = obj(t, env)
	require.Equal(t, false, m["correct"])
	require.NotEmpty(t, m["explanation"])
	require.EqualValues(t, 0, m["correct_choice"])
	code, env = call(t, pat, "POST", "/api/v1/tutor/active/answer", `{"question":1,"choice":1}`)
	m = obj(t, env)
	require.Equal(t, true, m["finished"])
	require.EqualValues(t, 1, m["score"].(map[string]interface{})["correct"])

	code, env = call(t, pat, "GET", "/api/v1/tutor/next", "")
	require.Equal(t, http.StatusOK, code)
	m = obj(t, env)
	require.Equal(t, "change-password", m["suggested"].(map[string]interface{})["id"])
	require.Equal(t, fmt.Sprintf("You have finished 1 of %d lessons.", everyone), m["progress_line"])
	require.Equal(t, false, m["offer_first_day"])

	code, _ = call(t, pat, "POST", "/api/v1/tutor/lessons/change-password/start", "")
	require.Equal(t, http.StatusOK, code)
	code, _ = call(t, pat, "POST", "/api/v1/tutor/active/stop", "")
	require.Equal(t, http.StatusOK, code)
	code, env = call(t, pat, "GET", "/api/v1/tutor/active", "")
	require.True(t, len(env.Data) == 0 || string(env.Data) == "null")
	code, _ = call(t, pat, "POST", "/api/v1/tutor/active/advance", `{"action":"next"}`)
	require.Equal(t, http.StatusBadRequest, code, "nothing is running")
}

func TestTutorApiFirstDayAndSummary(t *testing.T) {
	db := apiDB(t)
	admin := apiUser(t, db, "Ada", userModel.ROLE_ADMIN)
	pat := apiUser(t, db, "Pat")

	_, env := call(t, pat, "GET", "/api/v1/tutor/next", "")
	require.Equal(t, true, obj(t, env)["offer_first_day"])
	code, _ := call(t, pat, "POST", "/api/v1/tutor/first-day/dismiss", "")
	require.Equal(t, http.StatusOK, code)
	_, env = call(t, pat, "GET", "/api/v1/tutor/next", "")
	require.Equal(t, false, obj(t, env)["offer_first_day"])

	ada, env := call(t, admin, "GET", "/api/v1/tutor/next", "")
	require.Equal(t, http.StatusOK, ada)
	code, _ = call(t, admin, "POST", "/api/v1/tutor/first-day/offered", "")
	require.Equal(t, http.StatusOK, code)
	_, env = call(t, admin, "GET", "/api/v1/tutor/next", "")
	require.Equal(t, false, obj(t, env)["offer_first_day"])

	code, env = call(t, pat, "GET", "/api/v1/tutor/summary", "")
	require.Equal(t, http.StatusForbidden, code)
	require.False(t, env.Success)
	require.Equal(t, "only the Admin can do that", env.Message)

	code, env = call(t, admin, "GET", "/api/v1/tutor/summary", "")
	require.Equal(t, http.StatusOK, code)
	m := obj(t, env)
	require.EqualValues(t, 2, m["total_active_people"])
	require.EqualValues(t, 2, m["not_started_people"])
	require.Len(t, m["lessons"], len(model.Lessons)-len(model.FinanceLessonIDs()), "the Admin report leaves the Finance lessons out")
}

func TestTutorApiHistory(t *testing.T) {
	db := apiDB(t)
	pat := apiUser(t, db, "Pat")
	code, env := call(t, pat, "GET", "/api/v1/tutor/history", "")
	require.Equal(t, http.StatusOK, code)
	require.True(t, env.Success)
	code, _ = call(t, pat, "POST", "/api/v1/tutor/lessons/first-day/start", "")
	require.Equal(t, http.StatusOK, code)
	code, env = call(t, pat, "GET", "/api/v1/tutor/history", "")
	require.Equal(t, http.StatusOK, code)
	require.True(t, env.Success)
	require.Contains(t, string(env.Data), "\"lesson_id\":\"first-day\"")
}

// callHat is call with the acting-role middleware in front, as the real router has it.
func callHat(t *testing.T, user userModel.Users, hat, method, path string) (int, envelope) {
	t.Helper()
	router := mux.NewRouter()
	sub := router.PathPrefix("/api/v1/tutor").Subrouter()
	sub.Use(req.ActingRoleMiddleware)
	registerRoutes(sub)
	r := httptest.NewRequest(method, path, nil)
	if hat != "" {
		r.Header.Set(userModel.ActingRoleHeader, hat)
	}
	r = req.WithLoggedInUserForTest(r, user)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, r)
	var env envelope
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &env))
	return w.Code, env
}

func TestTutorApiFollowsTheActingRoleHeader(t *testing.T) {
	db := apiDB(t)
	both := apiUser(t, db, "Both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	ids := func(hat string) map[string]bool {
		code, env := callHat(t, both, hat, "GET", "/api/v1/tutor/lessons")
		require.Equal(t, http.StatusOK, code, hat)
		var list []map[string]interface{}
		require.NoError(t, json.Unmarshal(env.Data, &list))
		out := map[string]bool{}
		for _, l := range list {
			out[l["id"].(string)] = true
		}
		return out
	}
	financeIDs := func(m map[string]bool) int {
		n := 0
		for _, l := range model.Lessons {
			if model.IsFinanceLesson(l) && m[l.ID] {
				n++
			}
		}
		return n
	}
	require.Greater(t, financeIDs(ids("")), 0, "no header: the holder sees Finance lessons")
	require.Zero(t, financeIDs(ids("admin")), "Admin hat: none")
	require.Greater(t, financeIDs(ids("Finance")), 0)

	code, env := callHat(t, both, "inventory", "GET", "/api/v1/tutor/lessons")
	require.Equal(t, http.StatusForbidden, code)
	require.Equal(t, "Your role changed. Please choose your role again.", env.Message)
	code, _ = callHat(t, both, "secretariat", "POST", "/api/v1/tutor/lessons/first-day/start")
	require.Equal(t, http.StatusForbidden, code)
}
