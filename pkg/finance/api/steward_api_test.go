package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/finance/model"
	notifModel "github.com/ksf-service/pkg/notifications/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func meRoutes(t *testing.T, r *mux.Router) []route {
	var out []route
	require.NoError(t, r.Walk(func(rt *mux.Route, _ *mux.Router, _ []*mux.Route) error {
		tpl, err := rt.GetPathTemplate()
		if err != nil || !strings.HasPrefix(tpl, "/api/v1/finance-me/") {
			return nil
		}
		methods, _ := rt.GetMethods()
		for _, m := range methods {
			out = append(out, route{m, strings.ReplaceAll(tpl, "{id:[0-9]+}", "1")})
		}
		return nil
	}))
	return out
}

func TestFinanceMeRoutesAreGone(t *testing.T) {
	// owner decision 2026-10-15: no route is open to people who are not Finance holders any more
	db := apiDB(t)
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	require.Empty(t, meRoutes(t, r), "the finance-me routes were removed")
	kemi := mkUser(t, db, "kemi")
	for _, p := range []struct{ method, path string }{
		{"GET", "/api/v1/finance-me/advances"},
		{"POST", "/api/v1/finance-me/advances/1/confirm"},
		{"POST", "/api/v1/finance-me/advances/1/retire"},
		{"GET", "/api/v1/finance-me/advances/1/slip.pdf"},
	} {
		w := call(r, p.method, p.path, `{}`, kemi.ID)
		require.Equal(t, http.StatusNotFound, w.Code, "%s %s is gone", p.method, p.path)
	}
}

func TestAdvanceIsRecordedAsHandedOverAndOnlyTheStewardActsOnIt(t *testing.T) {
	db := apiDB(t)
	require.NoError(t, db.AutoMigrate(&notifModel.Notification{}))
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	st := mkUser(t, db, "steward", userModel.ROLE_FINANCE)
	kemi := mkUser(t, db, "kemi")
	other := mkUser(t, db, "other")
	admin := mkUser(t, db, "theadmin", userModel.ROLE_ADMIN)
	gideon := mkUser(t, db, "gid", userModel.ROLE_GIDEON)

	do := func(u userModelUser, method, path, body string, want int) envelope {
		w := call(r, method, path, body, u.ID)
		require.Equal(t, want, w.Code, "%s %s -> %s", method, path, w.Body.String())
		var e envelope
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &e))
		return e
	}
	e := do(st, "POST", "/api/v1/finance/accounts", `{"name":"Secret Vault Account","type":"cash","opening_balance":"100000"}`, 201)
	var acct struct {
		ID uint `json:"id"`
	}
	require.NoError(t, json.Unmarshal(e.Data, &acct))
	var cats []model.Category
	e = do(st, "GET", "/api/v1/finance/categories?kind=expense", "", 200)
	require.NoError(t, json.Unmarshal(e.Data, &cats))

	// the old collected_in_person field is still accepted but ignored: the advance is open at once either way
	give := `{"person_id":` + strconv.Itoa(int(kemi.ID)) + `,"amount":"20000","account_id":` + strconv.Itoa(int(acct.ID)) + `,"purpose":"Fuel for the outreach","category_id":` +
		strconv.Itoa(int(cats[0].ID)) + `,"collected_in_person":false,"due_on":"` + time.Now().AddDate(0, 0, 30).Format("2006-01-02") + `"}`
	e = do(st, "POST", "/api/v1/finance/advances", give, 201)
	var adv struct {
		ID     uint   `json:"id"`
		Status string `json:"status"`
	}
	require.NoError(t, json.Unmarshal(e.Data, &adv))
	require.Equal(t, "open", adv.Status)
	id := strconv.Itoa(int(adv.ID))

	// nobody who is not a Finance holder can see or act on advances: the person, a stranger, the Admin, Gideon
	for _, u := range []userModelUser{kemi, other, admin, gideon} {
		do(u, "GET", "/api/v1/finance/advances", "", 403)
		do(u, "GET", "/api/v1/finance/advances/"+id, "", 403)
		do(u, "POST", "/api/v1/finance/advances/"+id+"/retire", `{"lines":[{"description":"x","amount":"1"}]}`, 403)
		do(u, "POST", "/api/v1/finance/advances/"+id+"/accept-retirement", `{}`, 403)
		do(u, "GET", "/api/v1/finance/dashboard", "", 403)
		do(u, "GET", "/api/v1/finance/warnings", "", 403)
		do(u, "GET", "/api/v1/finance/reports/church?month=2026-10&format=html", "", 403)
	}

	// the Steward records the report for the person, then accepts it
	do(st, "POST", "/api/v1/finance/advances/"+id+"/retire", `{"lines":[{"description":"Fuel","amount":"15000"}],"returned_amount":"5000","returned_account_id":`+strconv.Itoa(int(acct.ID))+`}`, 200)
	do(st, "POST", "/api/v1/finance/advances/"+id+"/accept-retirement", `{}`, 200)
	e = do(st, "GET", "/api/v1/finance/advances/"+id, "", 200)
	require.Contains(t, string(e.Data), `"status":"retired"`)

	// the person was never sent a notification about any of it
	var ns []notifModel.Notification
	db.Find(&ns)
	require.Empty(t, ns)
}

type userModelUser = userModel.Users

func TestChurchReportOverHTTP(t *testing.T) {
	db := apiDB(t)
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	st := mkUser(t, db, "steward", userModel.ROLE_FINANCE)
	get := func(path string) *httptest.ResponseRecorder { return call(r, "GET", path, "", st.ID) }

	w := get("/api/v1/finance/reports/church?month=2026-10")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"title":"October 2026"`)
	w = get("/api/v1/finance/reports/church?quarter=2026-Q4&format=csv")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Header().Get("Content-Type"), "text/csv")
	require.Contains(t, w.Header().Get("Content-Disposition"), "attachment")
	require.Contains(t, w.Body.String(), "section,label,amount_naira,detail")
	w = get("/api/v1/finance/reports/church?year=2026&format=html")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Header().Get("Content-Type"), "text/html")
	require.Contains(t, w.Header().Get("Content-Security-Policy"), "default-src 'none'")
	require.Equal(t, "nosniff", w.Header().Get("X-Content-Type-Options"))
	require.Contains(t, w.Body.String(), "KSF account for Koinonia Global")
	require.Equal(t, 400, get("/api/v1/finance/reports/church").Code)
	require.Equal(t, 400, get("/api/v1/finance/reports/church?month=2026-10&format=pdf").Code)
	require.Equal(t, 400, get("/api/v1/finance/reports/church?month=nope").Code)
}

func TestCountDryRunAndWarningsOverHTTP(t *testing.T) {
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
	do("POST", "/api/v1/finance/accounts", `{"name":"Cash on hand","type":"cash","opening_balance":"100000"}`, 201)
	e := do("POST", "/api/v1/finance/counts", `{"account_id":1,"counted_kobo":9950000,"dry_run":true}`, 200)
	require.Contains(t, string(e.Data), `"needs_reason":true`)
	do("POST", "/api/v1/finance/counts", `{"account_id":1,"counted_kobo":9950000}`, 400)
	e = do("POST", "/api/v1/finance/counts", `{"account_id":1,"counted_kobo":9950000,"reason":"Small change lost"}`, 201)
	require.Contains(t, string(e.Data), `"count_adjustment"`)
	do("GET", "/api/v1/finance/counts", "", 200)

	do("GET", "/api/v1/finance/warning-settings", "", 200)
	do("PUT", "/api/v1/finance/warning-settings/budget_burn", `{"params":{"min_days":99}}`, 400)
	do("PUT", "/api/v1/finance/warning-settings/budget_burn", `{"enabled":true,"params":{"min_days":9}}`, 200)
	do("PUT", "/api/v1/finance/warning-settings/nonsense", `{}`, 400)
	do("POST", "/api/v1/finance/warnings/run", `{}`, 200)
	e = do("POST", "/api/v1/finance/warnings/run", `{}`, 400)
	require.Contains(t, e.Message, "a minute")
	do("GET", "/api/v1/finance/warnings?status=all", "", 200)
	do("GET", "/api/v1/finance/warnings?status=weird", "", 400)
	do("POST", "/api/v1/finance/warnings/999/understood", `{"note":"all good here"}`, 400)
	e = do("GET", "/api/v1/finance/summary", "", 200)
	require.Contains(t, string(e.Data), "morning_line")
	do("GET", "/api/v1/finance/forecast", "", 400)
	e = do("POST", "/api/v1/finance/can-afford", `{"amount":"5","category_id":1,"account_id":1}`, 200)
	require.Contains(t, string(e.Data), `"ok":true`)
	do("POST", "/api/v1/finance/can-afford", `{"amount":"5","category_id":999,"account_id":1}`, 400)
}

func TestPeoplePickerAndNairaSettingsOverHTTP(t *testing.T) {
	db := apiDB(t)
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	st := mkUser(t, db, "steward", userModel.ROLE_FINANCE)
	ada := mkUser(t, db, "adaobi", userModel.ROLE_QUICK_RESPONSE)
	db.Model(&userModel.Users{}).Where("id = ?", ada.ID).Updates(map[string]interface{}{"contact": "08031234567"})
	gone := mkUser(t, db, "adagone")
	require.NoError(t, db.Delete(&userModel.Users{}, gone.ID).Error)
	mkUser(t, db, "adaoff")
	db.Model(&userModel.Users{}).Where("user_name = ?", "adaoff").Update("status", "suspended")
	admin := mkUser(t, db, "admin", userModel.ROLE_ADMIN)
	gideon := mkUser(t, db, "gideon", userModel.ROLE_GIDEON)

	w := call(r, "GET", "/api/v1/finance/people?q=ADA&limit=5", "", st.ID)
	require.Equal(t, 200, w.Code, w.Body.String())
	body := w.Body.String()
	require.Contains(t, body, `"name":"adaobi T"`)
	require.Contains(t, body, `"role_labels":["QRF"]`)
	for _, leak := range []string{"adagone", "adaoff", "08031234567", "contact", "user_name", "email", "photo"} {
		require.NotContains(t, body, leak)
	}
	w = call(r, "GET", "/api/v1/finance/people?q=&limit=1", "", st.ID)
	require.Equal(t, 200, w.Code)
	var env struct {
		Data []map[string]interface{} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &env))
	require.Len(t, env.Data, 1)
	for _, u := range []userModelUser{admin, gideon, ada} {
		w = call(r, "GET", "/api/v1/finance/people?q=ada", "", u.ID)
		require.Equal(t, 403, w.Code)
		require.Contains(t, w.Body.String(), "Only the Finance role can see this.")
		require.NotContains(t, w.Body.String(), "adaobi")
	}

	// the settings screens: labelled, with units, and typed in naira
	w = call(r, "GET", "/api/v1/finance/settings/detail", "", st.ID)
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"unit":"naira"`)
	require.Contains(t, w.Body.String(), `"value_text":"20000"`)
	w = call(r, "PUT", "/api/v1/finance/settings", `{"receipt_large_threshold_kobo":"50,000"}`, st.ID)
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"value":5000000`)
	w = call(r, "PUT", "/api/v1/finance/settings", `{"receipt_large_threshold_kobo":"fifty"}`, st.ID)
	require.Equal(t, 400, w.Code)
	w = call(r, "PUT", "/api/v1/finance/warning-settings/large_payment", `{"params":{"threshold_kobo":"100,000"}}`, st.ID)
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"value_text":"100000"`)
	require.Contains(t, w.Body.String(), `"value":10000000`)
	w = call(r, "PUT", "/api/v1/finance/warning-settings/large_payment", `{"params":{"threshold_kobo":"20000000000"}}`, st.ID)
	require.Equal(t, 400, w.Code)
	for _, u := range []userModelUser{admin, gideon} {
		require.Equal(t, 403, call(r, "GET", "/api/v1/finance/settings/detail", "", u.ID).Code)
		require.Equal(t, 403, call(r, "PUT", "/api/v1/finance/settings", `{"receipt_days_small":"3"}`, u.ID).Code)
	}
}
