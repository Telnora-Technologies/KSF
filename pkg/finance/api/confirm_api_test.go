package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/gorilla/mux"
	"github.com/ksf-service/middleware"
	"github.com/ksf-service/pkg/finance/model"
	notifModel "github.com/ksf-service/pkg/notifications/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

const invalidText = "This link is not valid any more. Ask the Steward for a new one."

// publicCall is a request from a stranger: no token, no role, no device, from the given address.
func publicCall(h http.Handler, method, path, body, ip string) *httptest.ResponseRecorder {
	rq := httptest.NewRequest(method, path, strings.NewReader(body))
	rq.Header.Set("Content-Type", "application/json")
	rq.Header.Set("X-Forwarded-For", ip)
	rq.Header.Set("User-Agent", "Mozilla/5.0 (Linux; Android 13) Chrome/120")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, rq)
	return w
}

type confirmEnv struct {
	r      *mux.Router
	db     *gorm.DB
	st     userModel.Users
	admin  userModel.Users
	plain  userModel.Users
	id     string
	url    string
	token  string
	public string
}

func setupConfirm(t *testing.T) (confirmEnv, func(u userModel.Users, method, path, body string, want int) envelope) {
	db := apiDB(t)
	require.NoError(t, db.AutoMigrate(&notifModel.Notification{}))
	ResetPublicLimitsForTest()
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	e := confirmEnv{r: r, db: db}
	e.st = mkUser(t, db, "steward", userModel.ROLE_FINANCE)
	e.admin = mkUser(t, db, "theadmin", userModel.ROLE_ADMIN)
	e.plain = mkUser(t, db, "plain")
	do := func(u userModel.Users, method, path, body string, want int) envelope {
		w := call(r, method, path, body, u.ID)
		require.Equal(t, want, w.Code, "%s %s -> %s", method, path, w.Body.String())
		var env envelope
		_ = json.Unmarshal(w.Body.Bytes(), &env)
		return env
	}
	var acct struct {
		ID uint `json:"id"`
	}
	env := do(e.st, "POST", "/api/v1/finance/accounts", `{"name":"Secret Treasury Account","type":"cash","opening_balance":"100000"}`, 201)
	require.NoError(t, json.Unmarshal(env.Data, &acct))
	var exp []model.Category
	env = do(e.st, "GET", "/api/v1/finance/categories?kind=expense", "", 200)
	require.NoError(t, json.Unmarshal(env.Data, &exp))
	env = do(e.st, "POST", "/api/v1/finance/payments", `{"payee":"Musa Fuel","amount":"20000","account_id":`+strconv.Itoa(int(acct.ID))+`,"category_id":`+strconv.Itoa(int(exp[0].ID))+`}`, 201)
	var entry struct {
		ID uint `json:"id"`
	}
	require.NoError(t, json.Unmarshal(env.Data, &entry))
	e.id = strconv.Itoa(int(entry.ID))
	do(e.st, "POST", "/api/v1/finance/documents/voucher/"+e.id+"/issue", `{}`, 201)
	env = do(e.st, "POST", "/api/v1/finance/documents/voucher/"+e.id+"/confirm-link", ``, 201)
	var made struct {
		URL string `json:"url"`
	}
	require.NoError(t, json.Unmarshal(env.Data, &made))
	e.url = made.URL
	e.token = made.URL[strings.LastIndex(made.URL, "/")+1:]
	e.public = "/api/v1/public/finance-confirm/" + e.token
	return e, do
}

func TestStewardRoutesAreFinanceOnlyAndNeverReturnTheToken(t *testing.T) {
	e, do := setupConfirm(t)
	base := "/api/v1/finance/documents/voucher/" + e.id + "/confirm-link"
	require.Contains(t, e.url, "/confirm/")

	// Admin and an ordinary person are refused on all three routes, and nothing changes.
	for _, u := range []userModel.Users{e.admin, e.plain} {
		for _, m := range []string{"POST", "GET", "DELETE"} {
			env := do(u, m, base, "", 403)
			require.Equal(t, "Only the Finance role can see this.", env.Message)
		}
	}
	// The Steward sees only the state.
	w := call(e.r, "GET", base, "", e.st.ID)
	require.Equal(t, 200, w.Code)
	require.NotContains(t, w.Body.String(), e.token)
	require.NotContains(t, w.Body.String(), "/confirm/")
	require.Contains(t, w.Body.String(), `"status":"open"`)
	// The document views carry the state but never the address.
	for _, p := range []string{"/api/v1/finance/documents/voucher/" + e.id, "/api/v1/finance/documents"} {
		w = call(e.r, "GET", p, "", e.st.ID)
		require.Equal(t, 200, w.Code)
		require.Contains(t, w.Body.String(), `"payee_confirmation"`)
		require.NotContains(t, w.Body.String(), e.token)
	}
	// The creation answer is never cached.
	w = call(e.r, "POST", base, "", e.st.ID)
	require.Equal(t, 201, w.Code)
	require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	// Withdraw.
	env := do(e.st, "DELETE", base, "", 200)
	require.Contains(t, string(env.Data), `"withdrawn"`)
	do(e.st, "DELETE", base, "", 400)
	// Receipts have no links.
	do(e.st, "POST", "/api/v1/finance/documents/receipt/1/confirm-link", "", 400)
}

func TestPublicPageShowsOnlyTheFacts(t *testing.T) {
	e, _ := setupConfirm(t)
	w := publicCall(e.r, "GET", e.public, "", "198.51.100.1")
	require.Equal(t, 200, w.Code, w.Body.String())
	body := w.Body.String()
	require.Contains(t, body, "Musa Fuel")
	require.Contains(t, body, "NGN 20,000.00")
	require.Contains(t, body, "Twenty thousand naira only")
	require.Contains(t, body, "PV-2026-")
	for _, banned := range []string{"Secret Treasury Account", "account", "balance", "steward T", "created_by", "issued_by", "token", e.token} {
		require.NotContains(t, body, banned)
	}
	require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
	require.Equal(t, "no-referrer", w.Header().Get("Referrer-Policy"))
}

func TestPublicConfirmOverHTTPAndTheStewardIsTold(t *testing.T) {
	e, do := setupConfirm(t)
	// Wrong input is a plain 400 and does not use up the link.
	w := publicCall(e.r, "POST", e.public, `{"action":"confirm","name":""}`, "198.51.100.2")
	require.Equal(t, 400, w.Code)
	require.Contains(t, w.Body.String(), "Please type your full name.")
	w = publicCall(e.r, "POST", e.public, `not json`, "198.51.100.2")
	require.Equal(t, 400, w.Code)

	w = publicCall(e.r, "POST", e.public, `{"action":"confirm","name":"Musa Ibrahim"}`, "198.51.100.2")
	require.Equal(t, 201, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), "Thank you")
	w = publicCall(e.r, "POST", e.public, `{"action":"confirm","name":"Musa Ibrahim"}`, "198.51.100.3")
	require.Equal(t, 409, w.Code)
	require.Contains(t, w.Body.String(), "You have already answered this. Thank you.")

	env := do(e.st, "GET", "/api/v1/finance/documents/voucher/"+e.id+"/confirm-link", "", 200)
	require.Contains(t, string(env.Data), `"confirmed"`)
	require.Contains(t, string(env.Data), "Musa Ibrahim")
	// The Finance holder has a private notice; the Admin has none.
	var mine, theirs int64
	e.db.Model(&notifModel.Notification{}).Where("user_id = ?", e.st.ID).Count(&mine)
	e.db.Model(&notifModel.Notification{}).Where("user_id = ?", e.admin.ID).Count(&theirs)
	require.EqualValues(t, 1, mine)
	require.Zero(t, theirs)
}

func TestUnknownWithdrawnAndExpiredLinksAllLookTheSame(t *testing.T) {
	e, do := setupConfirm(t)
	do(e.st, "DELETE", "/api/v1/finance/documents/voucher/"+e.id+"/confirm-link", "", 200)
	for i, p := range []string{e.public, "/api/v1/public/finance-confirm/" + strings.Repeat("A", 43), "/api/v1/public/finance-confirm/short"} {
		w := publicCall(e.r, "GET", p, "", "198.51.100."+strconv.Itoa(10+i))
		require.Equal(t, 404, w.Code, p)
		var env envelope
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &env))
		require.False(t, env.Success)
		require.Equal(t, invalidText, env.Message)
		require.Empty(t, string(env.Data))
		w = publicCall(e.r, "POST", p, `{"action":"confirm","name":"Musa Ibrahim"}`, "198.51.100."+strconv.Itoa(20+i))
		require.Equal(t, 404, w.Code, p)
		require.Contains(t, w.Body.String(), invalidText)
	}
}

func TestPublicRoutesAreRateLimited(t *testing.T) {
	e, _ := setupConfirm(t)
	ip := "192.0.2.50"
	for i := 0; i < 20; i++ {
		w := publicCall(e.r, "GET", "/api/v1/public/finance-confirm/"+strings.Repeat("B", 43), "", ip)
		require.Equal(t, 404, w.Code, "request %d", i)
	}
	w := publicCall(e.r, "GET", "/api/v1/public/finance-confirm/"+strings.Repeat("B", 43), "", ip)
	require.Equal(t, 429, w.Code)
	require.Contains(t, w.Body.String(), "Too many tries")
	require.NotEmpty(t, w.Header().Get("Retry-After"))
	// Another address is not affected.
	w = publicCall(e.r, "GET", e.public, "", "192.0.2.51")
	require.Equal(t, 200, w.Code)
	// A spoofed first entry in the forwarded list does not dodge the limit.
	w = publicCall(e.r, "GET", e.public, "", "9.9.9.9, "+ip)
	require.Equal(t, 429, w.Code)
}

func TestOnlyFiveAnswersPerLinkEvenFromDifferentAddresses(t *testing.T) {
	e, _ := setupConfirm(t)
	for i := 0; i < 5; i++ {
		w := publicCall(e.r, "POST", e.public, `{"action":"confirm","name":""}`, "203.0.113."+strconv.Itoa(i+1))
		require.Equal(t, 400, w.Code, "try %d", i)
	}
	w := publicCall(e.r, "POST", e.public, `{"action":"confirm","name":"Musa Ibrahim"}`, "203.0.113.99")
	require.Equal(t, 429, w.Code)
	// The link itself is still open (the limit blocked the answer, it did not use the link up).
	ResetPublicLimitsForTest()
	w = publicCall(e.r, "POST", e.public, `{"action":"confirm","name":"Musa Ibrahim"}`, "203.0.113.99")
	require.Equal(t, 201, w.Code)
}

func TestPublicRoutesNeedNoSignInAndSkipTheFinanceDoor(t *testing.T) {
	e, _ := setupConfirm(t)
	// With the REAL Finance middleware (token and phone checks) the public path still answers a stranger, while
	// the Steward's routes refuse the same stranger.
	r := mux.NewRouter()
	Router(r)
	w := publicCall(r, "GET", "/api/v1/public/finance-confirm/"+strings.Repeat("C", 43), "", "198.18.0.1")
	require.Equal(t, 404, w.Code)
	require.Contains(t, w.Body.String(), invalidText)
	w = publicCall(r, "GET", "/api/v1/finance/documents/voucher/1/confirm-link", "", "198.18.0.1")
	require.Equal(t, 401, w.Code)
	w = publicCall(r, "POST", "/api/v1/finance/documents/voucher/1/confirm-link", "", "198.18.0.1")
	require.Equal(t, 401, w.Code)
	w = publicCall(r, "DELETE", "/api/v1/finance/documents/voucher/1/confirm-link", "", "198.18.0.1")
	require.Equal(t, 401, w.Code)
	_ = e
}

func TestPublicRoutesAnswerOnlyTheOrganisationsWebsites(t *testing.T) {
	t.Setenv("ENVIRONMENT", "production")
	e, _ := setupConfirm(t)
	h := middleware.Cors().Handler(e.r)
	preflight := func(origin string) *httptest.ResponseRecorder {
		rq := httptest.NewRequest("OPTIONS", e.public, nil)
		rq.Header.Set("Origin", origin)
		rq.Header.Set("Access-Control-Request-Method", "POST")
		rq.Header.Set("Access-Control-Request-Headers", "content-type")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, rq)
		return w
	}
	w := preflight("https://koinoniaspecialforces.vercel.app")
	require.Equal(t, "https://koinoniaspecialforces.vercel.app", w.Header().Get("Access-Control-Allow-Origin"))
	w = preflight("https://evil.example.com")
	require.Empty(t, w.Header().Get("Access-Control-Allow-Origin"))
}
