package http

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ksf-service/config/database"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// The X-Acting-Role header ("hat"): read by ActingRoleMiddleware for the Assistant, Guide and Tutor routes only.

func hatDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{}))
	database.SetTestDB(db)
	return db
}

func hatUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "T", UserName: strings.ToLower(name), Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
	}
	require.NoError(t, u.GetRoles())
	return u
}

// seen is what the handler behind the middleware saw.
type seen struct {
	called bool
	hat    userModel.Role
	roles  []string
	admin  bool
	fin    bool
}

func run(t *testing.T, u userModel.Users, header string, setHeader bool) (*httptest.ResponseRecorder, seen) {
	t.Helper()
	var s seen
	h := ActingRoleMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := GetLoggedInUser(r)
		s.called = true
		s.hat = got.ActingRole
		for _, ur := range got.Roles {
			s.roles = append(s.roles, string(ur.Role.Name))
		}
		s.admin = userUsecase.CallerHasRole(got, userModel.ROLE_ADMIN)
		s.fin = userUsecase.CallerHasRole(got, userModel.ROLE_FINANCE)
		w.WriteHeader(http.StatusOK)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/assistant/message", nil)
	if setHeader {
		req.Header.Set(userModel.ActingRoleHeader, header)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, withLoggedInUser(req, u))
	return rec, s
}

func TestActingRoleMiddlewareMissingHeaderKeepsEveryRole(t *testing.T) {
	db := hatDB(t)
	u := hatUser(t, db, "Both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	for _, h := range []struct {
		v   string
		set bool
	}{{"", false}, {"", true}, {"   ", true}} {
		rec, s := run(t, u, h.v, h.set)
		require.Equal(t, http.StatusOK, rec.Code)
		require.True(t, s.called)
		require.Equal(t, userModel.Role(""), s.hat)
		require.ElementsMatch(t, []string{"admin", "finance"}, s.roles, "no hat: the union, exactly as before")
		require.True(t, s.admin && s.fin)
	}
}

func TestActingRoleMiddlewareNarrowsToTheHat(t *testing.T) {
	db := hatDB(t)
	u := hatUser(t, db, "Both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)

	rec, s := run(t, u, "Finance", true) // case-insensitive
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, userModel.ROLE_FINANCE, s.hat)
	require.Equal(t, []string{"finance"}, s.roles)
	require.True(t, s.fin)
	require.False(t, s.admin, "Finance hat: the Admin role does not count")

	_, s = run(t, u, " ADMIN ", true)
	require.Equal(t, []string{"admin"}, s.roles)
	require.True(t, s.admin)
	require.False(t, s.fin)

	// Reloading the roles by id (as the Assistant does) keeps the hat.
	reload := userModel.Users{ID: u.ID, ActingRole: userModel.ROLE_ADMIN}
	require.NoError(t, reload.GetRoles())
	require.Len(t, reload.Roles, 1)
	require.Equal(t, userModel.ROLE_ADMIN, reload.Roles[0].Role.Name)
}

func TestActingRoleMiddlewareRefusesARoleThatIsNotTheirs(t *testing.T) {
	db := hatDB(t)
	u := hatUser(t, db, "Ada", userModel.ROLE_ADMIN)
	for _, v := range []string{"finance", "inventory", "not_a_role", "gideon"} {
		rec, s := run(t, u, v, true)
		require.Equal(t, http.StatusForbidden, rec.Code, v)
		require.Contains(t, rec.Body.String(), "Your role changed. Please choose your role again.")
		require.False(t, s.called, "the request must not reach the handler")
	}
}

func TestActingRoleMiddlewareCountsRosterRolesAndCommand(t *testing.T) {
	db := hatDB(t)
	admin := hatUser(t, db, "Ada", userModel.ROLE_ADMIN)
	op := opModel.Operations{Name: "Ops", Status: opModel.OperationStatusActive, CreatorId: admin.ID}
	require.NoError(t, db.Create(&op).Error)

	// A QRF member by the roster only (no user_roles row).
	require.NoError(t, db.Create(&userModel.Roles{Name: userModel.ROLE_QUICK_RESPONSE}).Error)
	q := hatUser(t, db, "Quin", userModel.ROLE_INVENTORY)
	require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{OperationID: op.ID, UserID: q.ID, Role: srModel.SpecialRole("quick_response"), AssignedByID: admin.ID}).Error)
	require.NoError(t, q.GetRoles())
	rec, s := run(t, q, "quick_response", true)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, []string{"quick_response"}, s.roles)

	// A Gideon whose role row is missing but who commands an operation.
	g := hatUser(t, db, "Gid", userModel.ROLE_MONITORING)
	rec, _ = run(t, g, "gideon", true)
	require.Equal(t, http.StatusForbidden, rec.Code, "not a Gideon yet")
	require.NoError(t, db.Model(&op).Update("gideon_id", g.ID).Error)
	rec, s = run(t, g, "gideon", true)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, []string{"gideon"}, s.roles)
}

func TestActingRoleMiddlewareLeavesOtherRoutesAlone(t *testing.T) {
	db := hatDB(t)
	u := hatUser(t, db, "Ada", userModel.ROLE_ADMIN)
	// A route without the middleware simply ignores the header, even a wrong one: the union is used.
	var got userModel.Users
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { got = GetLoggedInUser(r) })
	req := httptest.NewRequest(http.MethodGet, "/api/v1/incidents", nil)
	req.Header.Set(userModel.ActingRoleHeader, "finance")
	h.ServeHTTP(httptest.NewRecorder(), withLoggedInUser(req, u))
	require.Equal(t, userModel.Role(""), got.ActingRole)
	require.True(t, userUsecase.CallerHasRole(got, userModel.ROLE_ADMIN))
}

// The Gideon hat is for people who hold the Gideon role or command a RUNNING operation. A coming-up (scheduled)
// operation does not count, because the Assistant, the Guide and the attendance checks only look at running ones.
func TestActingRoleMiddlewareGideonHatNeedsARunningOperation(t *testing.T) {
	db := hatDB(t)
	admin := hatUser(t, db, "Ada", userModel.ROLE_ADMIN)
	g := hatUser(t, db, "Gid", userModel.ROLE_MONITORING)
	op := opModel.Operations{Name: "Later", Status: "scheduled", CreatorId: admin.ID, GideonId: g.ID}
	require.NoError(t, db.Create(&op).Error)

	rec, s := run(t, g, "gideon", true)
	require.Equal(t, http.StatusForbidden, rec.Code, "a scheduled-only operation does not give the Gideon hat")
	require.Contains(t, rec.Body.String(), userModel.ActingRoleStaleMessage)
	require.False(t, s.called)

	require.NoError(t, db.Model(&op).Update("status", "active").Error)
	rec, s = run(t, g, "gideon", true)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, []string{"gideon"}, s.roles)

	// The in-memory Gideon role survives every reload of the roles (GetRoles narrows again each time).
	reload := userModel.Users{ID: g.ID, ActingRole: userModel.ROLE_GIDEON}
	require.NoError(t, reload.GetRoles())
	require.Len(t, reload.Roles, 1)
	require.Equal(t, userModel.ROLE_GIDEON, reload.Roles[0].Role.Name)

	// Once the operation ends the hat is stale again.
	require.NoError(t, db.Model(&op).Update("status", "completed").Error)
	reload2 := userModel.Users{ID: g.ID, ActingRole: userModel.ROLE_GIDEON}
	require.NoError(t, reload2.GetRoles())
	require.Len(t, reload2.Roles, 0)
}

// The stale-hat refusal has one fixed text: the apps reload the person's roles when they see it.
func TestActingRoleStaleMessageIsFixed(t *testing.T) {
	require.Equal(t, "Your role changed. Please choose your role again.", userModel.ActingRoleStaleMessage)
}
