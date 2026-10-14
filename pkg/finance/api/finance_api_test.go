package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/finance/model"
	opModel "github.com/ksf-service/pkg/operations/model"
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
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{}))
	require.NoError(t, db.AutoMigrate(model.Tables()...))
	model.SeedDefaults(db)
	database.SetTestDB(db)
	return db
}

func mkUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
	u := userModel.Users{Firstname: name, Lastname: "T", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
	}
	return u
}

// testAuth stands in for the token check: it loads the user named in X-Test-User with their roles and attaches
// them the way the real middleware does. The use case then makes the real decision.
func testAuth(db *gorm.DB) mux.MiddlewareFunc {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id, _ := strconv.Atoi(r.Header.Get("X-Test-User"))
			var u userModel.Users
			db.First(&u, id)
			_ = u.GetRoles()
			next.ServeHTTP(w, req.WithLoggedInUserForTest(r, u))
		})
	}
}

type route struct{ method, path string }

func allRoutes(t *testing.T, r *mux.Router) []route {
	var out []route
	require.NoError(t, r.Walk(func(rt *mux.Route, _ *mux.Router, _ []*mux.Route) error {
		tpl, err := rt.GetPathTemplate()
		if err != nil || !strings.HasPrefix(tpl, "/api/v1/finance/") {
			return nil
		}
		methods, _ := rt.GetMethods()
		for _, m := range methods {
			p := tpl
			p = strings.ReplaceAll(p, "{id:[0-9]+}", "1")
			p = strings.ReplaceAll(p, "{month}", "2026-01")
			p = strings.ReplaceAll(p, "{kind}", "receipt")
			p = strings.ReplaceAll(p, "{check_key}", "budget_burn")
			out = append(out, route{m, p})
		}
		return nil
	}))
	return out
}

func call(h http.Handler, method, path, body string, userID uint) *httptest.ResponseRecorder {
	rq := httptest.NewRequest(method, path, strings.NewReader(body))
	rq.Header.Set("X-Test-User", strconv.Itoa(int(userID)))
	rq.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, rq)
	return w
}

func TestEveryFinanceRouteRefusesEveryoneButFinanceHolders(t *testing.T) {
	db := apiDB(t)
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	routes := allRoutes(t, r)
	require.GreaterOrEqual(t, len(routes), 59, "the route list should not silently shrink")

	steward := mkUser(t, db, "steward", userModel.ROLE_FINANCE)
	others := map[string]userModel.Users{
		"admin":     mkUser(t, db, "admin", userModel.ROLE_ADMIN),
		"gideon":    mkUser(t, db, "gideon", userModel.ROLE_GIDEON),
		"guardian":  mkUser(t, db, "guardian", userModel.ROLE_INVENTORY),
		"secretary": mkUser(t, db, "secretary", userModel.ROLE_SECRETARIAT),
		"me":        mkUser(t, db, "me", userModel.ROLE_MONITORING),
		"transport": mkUser(t, db, "transport", userModel.ROLE_TRANSPORT_LEAD),
		"officer":   mkUser(t, db, "officer", userModel.ROLE_ACCESS_CONTROL),
		"plain":     mkUser(t, db, "plain"),
	}
	var before int64
	count := func() int64 {
		var total, n int64
		for _, tbl := range []string{"fin_ledger", "fin_accounts", "fin_projects", "fin_budgets", "fin_allocations", "fin_months", "fin_settings", "fin_audit", "fin_advances", "fin_counts", "fin_bank_checks", "fin_warnings", "fin_warning_settings", "fin_job_runs", "fin_document_issues", "fin_doc_numbers"} {
			db.Table(tbl).Count(&n)
			total += n
		}
		return total
	}
	before = count()
	for name, u := range others {
		for _, rt := range routes {
			body := ""
			if rt.method != "GET" {
				body = `{}`
			}
			w := call(r, rt.method, rt.path, body, u.ID)
			require.Equal(t, http.StatusForbidden, w.Code, "%s %s as %s", rt.method, rt.path, name)
			var env struct {
				Success bool            `json:"success"`
				Message string          `json:"message"`
				Data    json.RawMessage `json:"data"`
			}
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &env))
			require.False(t, env.Success)
			require.Equal(t, "Only the Finance role can see this.", env.Message, "%s %s as %s", rt.method, rt.path, name)
			require.NotContains(t, w.Body.String(), "balance")
		}
	}
	require.Equal(t, before, count(), "refused calls write nothing")

	// The Steward is never answered with 403.
	for _, rt := range routes {
		body := ""
		if rt.method != "GET" {
			body = `{}`
		}
		w := call(r, rt.method, rt.path, body, steward.ID)
		require.NotEqual(t, http.StatusForbidden, w.Code, "%s %s as the Steward", rt.method, rt.path)
	}
}

func TestRealMiddlewareLetsNobodyInWithoutAToken(t *testing.T) {
	apiDB(t)
	r := mux.NewRouter()
	Router(r)
	for _, rt := range allRoutes(t, r) {
		rq := httptest.NewRequest(rt.method, rt.path, strings.NewReader(`{}`))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, rq)
		require.Equal(t, http.StatusUnauthorized, w.Code, "%s %s", rt.method, rt.path)
	}
}

type envelope struct {
	Success bool            `json:"success"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

func TestStewardHappyPathOverHTTP(t *testing.T) {
	db := apiDB(t)
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	st := mkUser(t, db, "steward", userModel.ROLE_FINANCE)

	do := func(method, path, body string, want int) envelope {
		w := call(r, method, path, body, st.ID)
		require.Equal(t, want, w.Code, "%s %s -> %s", method, path, w.Body.String())
		var e envelope
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &e))
		return e
	}
	e := do("POST", "/api/v1/finance/accounts", `{"name":"Cash on hand","type":"cash","opening_balance":"100,000.50"}`, 201)
	var acct struct {
		ID      uint   `json:"id"`
		Balance string `json:"balance"`
	}
	require.NoError(t, json.Unmarshal(e.Data, &acct))
	require.Equal(t, "₦100,000.50", acct.Balance)

	var cats []model.Category
	e = do("GET", "/api/v1/finance/categories?kind=income", "", 200)
	require.NoError(t, json.Unmarshal(e.Data, &cats))
	require.NotEmpty(t, cats)

	e = do("POST", "/api/v1/finance/income", `{"source":"Mrs Ade","amount":2500,"account_id":`+strconv.Itoa(int(acct.ID))+`,"category_id":`+strconv.Itoa(int(cats[0].ID))+`}`, 201)
	require.Contains(t, e.Message, "KSF-")

	// A bad amount is a plain 400, not a crash.
	e = do("POST", "/api/v1/finance/income", `{"source":"Mrs Ade","amount":"15k","account_id":1,"category_id":1}`, 400)
	require.Contains(t, e.Message, "naira")

	// Too much to pay: plain refusal.
	var exp []model.Category
	e = do("GET", "/api/v1/finance/categories?kind=expense", "", 200)
	require.NoError(t, json.Unmarshal(e.Data, &exp))
	e = do("POST", "/api/v1/finance/payments", `{"payee":"Big Vendor","amount":"9,999,999","account_id":`+strconv.Itoa(int(acct.ID))+`,"category_id":`+strconv.Itoa(int(exp[0].ID))+`}`, 400)
	require.Contains(t, e.Message, "below zero")

	e = do("GET", "/api/v1/finance/ledger", "", 200)
	require.Contains(t, string(e.Data), `"total":2`) // opening + income
	w := call(r, "GET", "/api/v1/finance/reports/audit-pack?from=2020-01-01&to=2099-01-01&format=csv", "", st.ID)
	require.Contains(t, w.Header().Get("Content-Type"), "text/csv")
	require.Contains(t, w.Body.String(), "amount_naira")
}
