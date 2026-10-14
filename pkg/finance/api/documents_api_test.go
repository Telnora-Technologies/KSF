package api

import (
	"encoding/json"
	"net/http"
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

func TestDocumentsOverHTTP(t *testing.T) {
	db := apiDB(t)
	require.NoError(t, db.AutoMigrate(&notifModel.Notification{}))
	r := mux.NewRouter()
	RouterWith(r, testAuth(db), testAuth(db))
	st := mkUser(t, db, "steward", userModel.ROLE_FINANCE)
	admin := mkUser(t, db, "theadmin", userModel.ROLE_ADMIN)
	kemi := mkUser(t, db, "kemi")
	other := mkUser(t, db, "other")

	do := func(u userModel.Users, method, path, body string, want int) envelope {
		w := call(r, method, path, body, u.ID)
		require.Equal(t, want, w.Code, "%s %s -> %s", method, path, w.Body.String())
		var e envelope
		_ = json.Unmarshal(w.Body.Bytes(), &e)
		return e
	}
	e := do(st, "POST", "/api/v1/finance/accounts", `{"name":"Cash on hand","type":"cash","opening_balance":"100000"}`, 201)
	var acct struct {
		ID uint `json:"id"`
	}
	require.NoError(t, json.Unmarshal(e.Data, &acct))
	var inc, exp []model.Category
	e = do(st, "GET", "/api/v1/finance/categories?kind=income", "", 200)
	require.NoError(t, json.Unmarshal(e.Data, &inc))
	e = do(st, "GET", "/api/v1/finance/categories?kind=expense", "", 200)
	require.NoError(t, json.Unmarshal(e.Data, &exp))
	a := strconv.Itoa(int(acct.ID))

	e = do(st, "POST", "/api/v1/finance/income", `{"source":"Pastor John","amount":"50000","account_id":`+a+`,"category_id":`+strconv.Itoa(int(inc[0].ID))+`}`, 201)
	var entry struct {
		ID uint `json:"id"`
	}
	require.NoError(t, json.Unmarshal(e.Data, &entry))
	id := strconv.Itoa(int(entry.ID))
	base := "/api/v1/finance/documents/receipt/" + id

	// preview: no number counter moves, nothing is recorded
	e = do(st, "GET", base, "", 200)
	require.Contains(t, string(e.Data), `"status":"original"`)
	require.Contains(t, string(e.Data), `"amount_words":"Fifty thousand naira only"`)
	require.Contains(t, string(e.Data), `"reversed":null`)
	var n int64
	db.Model(&model.DocumentIssue{}).Count(&n)
	require.Zero(t, n)

	// issue twice
	e = do(st, "POST", base+"/issue", ``, 201)
	var v struct {
		Status string `json:"status"`
		CopyNo int    `json:"copy_no"`
		PDFURL string `json:"pdf_url"`
		Number string `json:"number"`
	}
	require.NoError(t, json.Unmarshal(e.Data, &v))
	require.Equal(t, "original", v.Status)
	require.Equal(t, 1, v.CopyNo)
	require.Equal(t, "KSF-2026-0001"[:4], v.Number[:4])
	require.True(t, strings.HasPrefix(v.PDFURL, base+"/pdf?issue_id="))
	e = do(st, "POST", base+"/issue", `{"note":"for the church"}`, 201)
	require.NoError(t, json.Unmarshal(e.Data, &v))
	require.Equal(t, "duplicate", v.Status)
	require.Equal(t, 2, v.CopyNo)

	// the PDF
	w := call(r, "GET", v.PDFURL, "", st.ID)
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "application/pdf", w.Header().Get("Content-Type"))
	require.Contains(t, w.Header().Get("Content-Disposition"), "attachment")
	require.Contains(t, w.Header().Get("Content-Disposition"), "-copy2.pdf")
	require.True(t, strings.HasPrefix(w.Body.String(), "%PDF"))
	require.Contains(t, w.Body.String(), "DUPLICATE - copy 2")

	// refusals
	do(st, "GET", base+"/pdf", "", 400)                                               // no issue_id
	do(st, "GET", base+"/pdf?issue_id=999", "", 400)                                  // no such issue
	do(st, "GET", "/api/v1/finance/documents/voucher/"+id+"/pdf?issue_id=1", "", 400) // wrong kind for that issue
	e = do(st, "GET", "/api/v1/finance/documents/cheque/"+id, "", 400)
	require.Equal(t, "The document kind must be receipt, voucher or advance.", e.Message)
	e = do(st, "GET", "/api/v1/finance/documents/receipt/9999", "", 400)
	require.Equal(t, "That receipt was not found.", e.Message)

	// the list
	e = do(st, "GET", "/api/v1/finance/documents?kind=receipt&q=john", "", 200)
	require.Contains(t, string(e.Data), `"copies":2`)
	require.Contains(t, string(e.Data), `"total":1`)

	// nobody else, the Admin included
	for _, u := range []userModel.Users{admin, kemi, other} {
		for _, p := range []string{base, "/api/v1/finance/documents", v.PDFURL} {
			e = do(u, "GET", p, "", 403)
			require.Equal(t, "Only the Finance role can see this.", e.Message)
		}
		e = do(u, "POST", base+"/issue", `{}`, 403)
		require.Equal(t, "Only the Finance role can see this.", e.Message)
	}
	db.Model(&model.DocumentIssue{}).Count(&n)
	require.EqualValues(t, 2, n, "refused calls issued nothing")

	// the person's own advance slip
	due := time.Now().AddDate(0, 0, 10).Format("2006-01-02")
	e = do(st, "POST", "/api/v1/finance/advances", `{"person_id":`+strconv.Itoa(int(kemi.ID))+`,"amount":"20000","account_id":`+a+`,"purpose":"Fuel for outreach","category_id":`+strconv.Itoa(int(exp[0].ID))+`,"due_on":"`+due+`"}`, 201)
	var adv struct {
		ID uint `json:"id"`
	}
	require.NoError(t, json.Unmarshal(e.Data, &adv))
	slip := "/api/v1/finance-me/advances/" + strconv.Itoa(int(adv.ID)) + "/slip.pdf"
	w = call(r, "GET", slip, "", kemi.ID)
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "application/pdf", w.Header().Get("Content-Type"))
	require.Contains(t, w.Header().Get("Content-Disposition"), "AS-")
	require.True(t, strings.HasPrefix(w.Body.String(), "%PDF"))
	require.NotContains(t, w.Body.String(), "Cash on hand")
	for name, u := range map[string]userModel.Users{"other": other, "admin": admin, "steward": st} {
		e = do(u, "GET", slip, "", 400)
		require.Equal(t, "That advance was not found.", e.Message, name)
	}
	e = do(kemi, "GET", "/api/v1/finance-me/advances/9999/slip.pdf", "", 400)
	require.Equal(t, "That advance was not found.", e.Message)
	// the Steward sees that the person took it
	e = do(st, "GET", "/api/v1/finance/documents?kind=advance", "", 200)
	require.Contains(t, string(e.Data), `"kind":"advance"`)
	require.Contains(t, string(e.Data), `"first_issued_by":"kemi T"`)
}
