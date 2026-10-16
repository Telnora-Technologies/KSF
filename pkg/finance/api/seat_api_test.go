package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/ksf-service/utils/mailer"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// gateAuth is the real Finance door (device rule included) for a person named in X-Test-User; only the token check
// (which needs Redis) is replaced.
func gateAuth(db *gorm.DB, needDevice bool) mux.MiddlewareFunc {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id, _ := strconv.Atoi(r.Header.Get("X-Test-User"))
			var u userModel.Users
			db.First(&u, id)
			_ = u.GetRoles()
			req.FinanceGateForTest(w, r, u, needDevice, next)
		})
	}
}

func seatRouter(db *gorm.DB) *mux.Router {
	userModel.SeatHooks = userModel.FinanceSeatHooks{CheckDevice: usecase.DeviceVerdict, Propose: usecase.ProposeFromAdmin}
	r := mux.NewRouter()
	RouterWith(r, gateAuth(db, true), gateAuth(db, false))
	AdminRouterWith(r, testAuth(db))
	return r
}

func callDev(h http.Handler, method, path, body string, userID uint, device string) *httptest.ResponseRecorder {
	rq := httptest.NewRequest(method, path, strings.NewReader(body))
	rq.Header.Set("X-Test-User", strconv.Itoa(int(userID)))
	rq.Header.Set("Content-Type", "application/json")
	if device != "" {
		rq.Header.Set("X-Device-Id", device)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, rq)
	return w
}

type seatEnv struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
	Data    struct {
		Reason string `json:"reason"`
	} `json:"data"`
}

func decode(t *testing.T, w *httptest.ResponseRecorder) seatEnv {
	var e seatEnv
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &e), w.Body.String())
	return e
}

func TestFinanceDoor_DeviceBinding_EndToEnd(t *testing.T) {
	db := apiDB(t)
	r := seatRouter(db)
	st := mkUser(t, db, "steward", userModel.ROLE_FINANCE)
	id := st.ID

	// An old app that sends no device id.
	w := callDev(r, "GET", "/api/v1/finance/me", "", id, "")
	require.Equal(t, 403, w.Code)
	e := decode(t, w)
	require.Equal(t, "update_app", e.Data.Reason)
	require.Equal(t, "Update your app to use Finance.", e.Message)

	// No seat code yet: Finance stays shut, but the Seat screen opens.
	w = callDev(r, "GET", "/api/v1/finance/me", "", id, "phone-1")
	require.Equal(t, 403, w.Code)
	require.Equal(t, "needs_seat_code", decode(t, w).Data.Reason)
	w = callDev(r, "GET", "/api/v1/finance/seat", "", id, "phone-1")
	require.Equal(t, 200, w.Code)

	// Choosing the code registers this phone; Finance opens.
	w = callDev(r, "POST", "/api/v1/finance/seat/code", `{"seat_code":"my-seat-code"}`, id, "phone-1")
	require.Equal(t, 201, w.Code, w.Body.String())
	require.NotContains(t, w.Body.String(), "my-seat-code")
	w = callDev(r, "GET", "/api/v1/finance/dashboard", "", id, "phone-1")
	require.Equal(t, 200, w.Code, w.Body.String())

	// Another phone is refused, with the exact sentence; the Seat screen still opens.
	w = callDev(r, "GET", "/api/v1/finance/dashboard", "", id, "phone-2")
	require.Equal(t, 403, w.Code)
	e = decode(t, w)
	require.Equal(t, "wrong_device", e.Data.Reason)
	require.Equal(t, "This is not your registered Finance phone. Enter your seat code to use this phone.", e.Message)
	w = callDev(r, "GET", "/api/v1/finance/seat", "", id, "phone-2")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"ready":false`)
	require.NotContains(t, w.Body.String(), "my-seat-code")

	// A wrong code does not move it; the right one does.
	w = callDev(r, "POST", "/api/v1/finance/device/register", `{"seat_code":"not-the-code"}`, id, "phone-2")
	require.Equal(t, 400, w.Code)
	require.Contains(t, decode(t, w).Message, "That is not your seat code")
	w = callDev(r, "POST", "/api/v1/finance/device/register", `{"seat_code":"my-seat-code"}`, id, "phone-2")
	require.Equal(t, 200, w.Code, w.Body.String())
	w = callDev(r, "GET", "/api/v1/finance/dashboard", "", id, "phone-2")
	require.Equal(t, 200, w.Code)
	w = callDev(r, "GET", "/api/v1/finance/dashboard", "", id, "phone-1")
	require.Equal(t, 403, w.Code)
}

func TestAdminSeatRoutes_ProposalsShowNoFinanceData(t *testing.T) {
	db := apiDB(t)
	r := seatRouter(db)
	admin := mkUser(t, db, "theadmin", userModel.ROLE_ADMIN)
	holderU := mkUser(t, db, "alice", userModel.ROLE_FINANCE)
	carol := mkUser(t, db, "carol")
	other := mkUser(t, db, "someone", userModel.ROLE_MONITORING)

	w := callDev(r, "POST", "/api/v1/finance/seat/code", `{"seat_code":"my-seat-code"}`, holderU.ID, "p1")
	require.Equal(t, 201, w.Code)

	// A non-admin cannot propose.
	w = callDev(r, "POST", "/api/v1/admin/finance-seat/proposals", `{"user_id":`+strconv.Itoa(int(carol.ID))+`,"action":"add"}`, other.ID, "")
	require.Equal(t, 400, w.Code)
	require.Contains(t, w.Body.String(), "Only an Admin")

	w = callDev(r, "POST", "/api/v1/admin/finance-seat/proposals", `{"user_id":`+strconv.Itoa(int(carol.ID))+`,"action":"add","reason":"treasurer"}`, admin.ID, "")
	require.Equal(t, 201, w.Code, w.Body.String())
	w = callDev(r, "GET", "/api/v1/admin/finance-seat/proposals", "", admin.ID, "")
	require.Equal(t, 200, w.Code)
	body := w.Body.String()
	require.Contains(t, body, "A change to a protected seat is waiting for approval.")
	for _, bad := range []string{"balance", "amount", "ledger", "seat_code", "hash"} {
		require.NotContains(t, strings.ToLower(body), bad)
	}
	// The Admin cannot reach any holder route.
	w = callDev(r, "GET", "/api/v1/finance/seat", "", admin.ID, "p1")
	require.Equal(t, 403, w.Code)
	require.Equal(t, "Only the Finance role can see this.", decode(t, w).Message)
	w = callDev(r, "POST", "/api/v1/finance/seat/proposals/1/approve", `{"seat_code":"x"}`, admin.ID, "p1")
	require.Equal(t, 403, w.Code)

	// The holder approves over HTTP; carol is seated.
	w = callDev(r, "POST", "/api/v1/finance/seat/proposals/1/approve", `{"seat_code":"my-seat-code"}`, holderU.ID, "p1")
	require.Equal(t, 200, w.Code, w.Body.String())
	var n int64
	db.Table("user_roles").Joins("JOIN roles ON roles.id=user_roles.role_id").Where("roles.name='finance' AND user_roles.user_id=?", carol.ID).Count(&n)
	require.EqualValues(t, 1, n)
}

func TestSeatRoutesRefuseAnonymousCalls(t *testing.T) {
	apiDB(t)
	r := mux.NewRouter()
	Router(r)
	for _, p := range []string{"/api/v1/finance/seat", "/api/v1/finance/device/register"} {
		m := "GET"
		if strings.HasSuffix(p, "register") {
			m = "POST"
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(m, p, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusUnauthorized, w.Code, p)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/admin/finance-seat/proposals", nil))
	require.Equal(t, http.StatusUnauthorized, w.Code)
}

type apiNow struct {
	calls int
	err   error
}

func (f *apiNow) SendNow(_ context.Context, _ []string, _, _ string) error {
	f.calls++
	return f.err
}

func TestTestAlertRoute_HoldersOnly_PlainResults_NoSecrets(t *testing.T) {
	db := apiDB(t)
	r := seatRouter(db)
	t.Setenv("FINANCE_ALERT_EMAIL", "owner@example.org, second@example.org")
	f := &apiNow{}
	t.Cleanup(usecase.SetTestEmailSenderForTest(f))
	admin := mkUser(t, db, "theadmin", userModel.ROLE_ADMIN)
	plain := mkUser(t, db, "carol")
	holderU := mkUser(t, db, "alice", userModel.ROLE_FINANCE)
	const path = "/api/v1/finance/seat/test-alert"

	// The Admin and a plain user are refused by the door, and nothing is sent.
	for _, id := range []uint{admin.ID, plain.ID} {
		w := callDev(r, "POST", path, "", id, "p1")
		require.Equal(t, 403, w.Code)
		require.Equal(t, "Only the Finance role can see this.", decode(t, w).Message)
	}
	require.Equal(t, 0, f.calls)

	// A holder gets the plain sentence and the stable code.
	w := callDev(r, "POST", path, "", holderU.ID, "p1")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"result":"sent"`)
	require.Contains(t, w.Body.String(), "Test email sent to 2 addresses. Check the inbox and the spam folder.")
	require.NotContains(t, w.Body.String(), "owner@example.org")
	require.Equal(t, 1, f.calls)

	// Trouble comes back with the right status and no raw server text.
	f.err = &mailer.SendError{Kind: mailer.KindBadLogin}
	w = callDev(r, "POST", path, "", holderU.ID, "p2")
	require.Equal(t, 502, w.Code)
	require.Contains(t, w.Body.String(), `"result":"bad_login"`)
	require.Contains(t, w.Body.String(), `"success":false`)
	f.err = errors.New("535 smtp.gmail.com password hunter2")
	w = callDev(r, "POST", path, "", holderU.ID, "p2")
	require.Equal(t, 500, w.Code)
	require.NotContains(t, w.Body.String(), "hunter2")
	require.NotContains(t, w.Body.String(), "gmail")

	// The fourth try in the hour is refused.
	w = callDev(r, "POST", path, "", holderU.ID, "p1")
	require.Equal(t, 429, w.Code)
	require.Contains(t, w.Body.String(), `"result":"too_often"`)
	require.Equal(t, 3, f.calls)
}
