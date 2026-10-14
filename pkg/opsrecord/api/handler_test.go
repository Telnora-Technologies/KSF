package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	attModel "github.com/ksf-service/pkg/attendance/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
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
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{}, &userModel.LocationHistory{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{}, &incModel.IncidentLocation{}, &incModel.Incident{},
		&rcModel.RoutineCheck{}, &rcModel.Request{}, &rcModel.RequestTarget{}, &attModel.Attendance{}, &attModel.CheckAttempt{}))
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

func call(t *testing.T, user userModel.Users, path string) *httptest.ResponseRecorder {
	t.Helper()
	router := mux.NewRouter()
	// the real router also has AuthMiddlewareAdmin; here the signed-in person is put in place by hand
	registerRoutes(router.PathPrefix("/api/v1/admin/operation-record").Subrouter())
	r := httptest.NewRequest("GET", path, nil)
	r = req.WithLoggedInUserForTest(r, user)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, r)
	return w
}

type envelope struct {
	Success bool                   `json:"success"`
	Message string                 `json:"message"`
	Data    map[string]interface{} `json:"data"`
}

func decode(t *testing.T, w *httptest.ResponseRecorder) envelope {
	var e envelope
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &e), w.Body.String())
	return e
}

func TestRoutesAndAccess(t *testing.T) {
	db := apiDB(t)
	admin := apiUser(t, db, "Ada", userModel.ROLE_ADMIN)
	gideon := apiUser(t, db, "Gid", userModel.ROLE_GIDEON)
	mande := apiUser(t, db, "Mne", userModel.ROLE_MONITORING)
	member := apiUser(t, db, "Mem", userModel.ROLE_ACCESS_CONTROL)
	op := opModel.Operations{Name: "Jericho March", Venue: "v", EventDate: "2026-10-14", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&op).Error)
	oid := "/api/v1/admin/operation-record/1"
	require.EqualValues(t, 1, op.ID)

	paths := []string{oid + "/summary", oid + "/incidents", oid + "/timeline?limit=5", oid + "/gps", oid + "/export?category=all&format=pdf", oid + "/export?category=incidents&format=csv"}
	for _, u := range []userModel.Users{gideon, mande, member} {
		for _, p := range paths {
			w := call(t, u, p)
			require.Equal(t, http.StatusForbidden, w.Code, p)
			e := decode(t, w)
			require.False(t, e.Success)
			require.NotContains(t, w.Body.String(), "Jericho")
		}
	}

	w := call(t, admin, oid+"/summary")
	require.Equal(t, 200, w.Code)
	e := decode(t, w)
	require.True(t, e.Success)
	require.Equal(t, "Jericho March", e.Data["operation"].(map[string]interface{})["name"])
	require.Contains(t, e.Data, "counts")
	require.Contains(t, e.Data, "people_total")

	// "gps", "summary" and "export" are never taken for a category
	w = call(t, admin, oid+"/gps?max_points=10")
	require.Equal(t, 200, w.Code)
	require.Contains(t, decode(t, w).Data, "people")
	w = call(t, admin, oid+"/activity?limit=10")
	require.Equal(t, 200, w.Code)
	e = decode(t, w)
	for _, k := range []string{"items", "total", "page", "limit", "filters_used"} {
		require.Contains(t, e.Data, k)
	}

	// plain-sentence errors
	w = call(t, admin, "/api/v1/admin/operation-record/999/summary")
	require.Equal(t, 404, w.Code)
	require.Equal(t, "That operation was not found.", decode(t, w).Message)
	require.Equal(t, 404, call(t, admin, "/api/v1/admin/operation-record/abc/incidents").Code)
	for _, p := range []string{oid + "/incidents?from=yesterday", oid + "/incidents?limit=500", oid + "/nonsense", oid + "/incidents?to=2026-99-99",
		oid + "/export?category=zzz&format=csv", oid + "/export?category=all&format=exe", oid + "/gps?max_points=1"} {
		w = call(t, admin, p)
		require.Equal(t, 400, w.Code, p)
		m := decode(t, w).Message
		require.NotEmpty(t, m)
		require.True(t, strings.HasSuffix(m, "."), m)
	}

	// downloads
	w = call(t, admin, oid+"/export?category=incidents&format=csv&from=2026-10-01")
	require.Equal(t, 200, w.Code)
	require.Equal(t, "text/csv; charset=utf-8", w.Header().Get("Content-Type"))
	require.Equal(t, `attachment; filename="Jericho-March_incidents_`+todayWAT()+`.csv"`, w.Header().Get("Content-Disposition"))
	require.True(t, strings.HasPrefix(w.Body.String(), "\xEF\xBB\xBF"))
	w = call(t, admin, oid+"/export?category=all&format=pdf")
	require.Equal(t, 200, w.Code)
	require.Equal(t, "application/pdf", w.Header().Get("Content-Type"))
	require.Contains(t, w.Header().Get("Content-Disposition"), "attachment;")
	require.True(t, strings.HasPrefix(w.Body.String(), "%PDF"))

	var n int64
	db.Model(&userModel.Audit{}).Where("action = ?", "opsrecord").Count(&n)
	require.EqualValues(t, 2, n)
}

func todayWAT() string {
	return time.Now().In(time.FixedZone("WAT", 3600)).Format("2006-01-02")
}
