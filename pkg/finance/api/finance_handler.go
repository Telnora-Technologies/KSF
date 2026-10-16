package api

// HTTP for Finance. Handlers only read the request and call the use case; every rule is in the use case.
// Every route is behind AuthMiddlewareFinance (Finance holders only); the use case checks again.

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/finance/usecase"
	req "github.com/ksf-service/utils/http"
)

func fail(w http.ResponseWriter, err error) {
	var ue usecase.UserError
	switch {
	case errors.Is(err, usecase.ErrNotFinance):
		req.SendSuccessResponse(w, false, nil, usecase.NotFinanceMessage, http.StatusForbidden)
	case errors.As(err, &ue):
		req.SendSuccessResponse(w, false, nil, ue.Msg, http.StatusBadRequest)
	default:
		log.Println("finance: unexpected error:", err)
		req.SendSuccessResponse(w, false, nil, "Something went wrong, please try again.", http.StatusInternalServerError)
	}
}

func ok(w http.ResponseWriter, data interface{}, msg string) {
	req.SendSuccessResponse(w, true, data, msg, http.StatusOK)
}

func created(w http.ResponseWriter, data interface{}, msg string) {
	req.SendSuccessResponse(w, true, data, msg, http.StatusCreated)
}

func idParam(r *http.Request, key string) uint {
	n, _ := strconv.ParseUint(mux.Vars(r)[key], 10, 64)
	return uint(n)
}

func qint(r *http.Request, key string) int {
	n, _ := strconv.Atoi(r.URL.Query().Get(key))
	return n
}

func body(w http.ResponseWriter, r *http.Request, into interface{}) bool {
	if err := req.GetRequestBody(r, into); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return false
	}
	return true
}

// ---- me, dashboard, audit

func Me(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.WhoAmI(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "OK")
}

func GetDashboard(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetDashboard(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Dashboard retrieved")
}

func ListAudit(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListAudit(req.GetLoggedInUser(r), qint(r, "page"), qint(r, "limit"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Audit trail retrieved")
}

// ---- settings

func GetSettings(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetSettings(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Settings retrieved")
}

func SaveSettings(w http.ResponseWriter, r *http.Request) {
	var b map[string]json.RawMessage
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.SaveSettingsFlex(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Settings saved")
}

// GetSettingsDetail is the Steward-facing list: each setting with its unit, label, help, bounds and naira text.
func GetSettingsDetail(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetSettingsDetail(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Settings retrieved")
}

// SearchPeople is the Finance-only people picker: id, name and role labels of active people, nothing private.
func SearchPeople(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	offset, _ := strconv.Atoi(q.Get("offset"))
	v, err := usecase.SearchPeople(req.GetLoggedInUser(r), q.Get("q"), limit, offset)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "People retrieved")
}

// ---- accounts, categories, projects

func ListAccounts(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListAccounts(req.GetLoggedInUser(r), r.URL.Query().Get("include_inactive") == "true")
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Accounts retrieved")
}

func CreateAccount(w http.ResponseWriter, r *http.Request) {
	var b usecase.CreateAccountIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CreateAccount(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Account created")
}

func UpdateAccount(w http.ResponseWriter, r *http.Request) {
	var b usecase.UpdateAccountIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.UpdateAccount(req.GetLoggedInUser(r), idParam(r, "id"), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Account updated")
}

func ListCategories(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListCategories(req.GetLoggedInUser(r), r.URL.Query().Get("kind"), r.URL.Query().Get("include_inactive") == "true")
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Categories retrieved")
}

func CreateCategory(w http.ResponseWriter, r *http.Request) {
	var b usecase.CategoryIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CreateCategory(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Category created")
}

func UpdateCategory(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Name   string `json:"name"`
		Active *bool  `json:"active"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.UpdateCategory(req.GetLoggedInUser(r), idParam(r, "id"), b.Name, b.Active)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Category updated")
}

func ListProjects(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListProjects(req.GetLoggedInUser(r), r.URL.Query().Get("include_inactive") == "true")
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Projects retrieved")
}

func CreateProject(w http.ResponseWriter, r *http.Request) {
	var b usecase.ProjectIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CreateProject(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Project created")
}

func UpdateProject(w http.ResponseWriter, r *http.Request) {
	var b usecase.ProjectIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.UpdateProject(req.GetLoggedInUser(r), idParam(r, "id"), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Project updated")
}

// ---- money in, payments, transfers, reversals, ledger

func RecordIncome(w http.ResponseWriter, r *http.Request) {
	var b usecase.IncomeIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RecordIncome(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Income recorded. Receipt number "+v.ReceiptNumber)
}

func RecordPayment(w http.ResponseWriter, r *http.Request) {
	var b usecase.PaymentIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RecordPayment(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Payment recorded")
}

func AttachReceipt(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Receipt string `json:"receipt"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.AttachReceipt(req.GetLoggedInUser(r), idParam(r, "id"), b.Receipt)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Receipt saved")
}

func MissingReceipts(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MissingReceipts(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Payments without a receipt retrieved")
}

func Transfer(w http.ResponseWriter, r *http.Request) {
	var b usecase.TransferIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.Transfer(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Money moved")
}

func Reverse(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Reason string `json:"reason"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.Reverse(req.GetLoggedInUser(r), idParam(r, "id"), b.Reason)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Reversed")
}

func ListLedger(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := usecase.ListLedger(req.GetLoggedInUser(r), usecase.LedgerFilter{
		AccountID: uint(qint(r, "account")), CategoryID: uint(qint(r, "category")), ProjectID: uint(qint(r, "project")),
		Month: q.Get("month"), Kind: q.Get("kind"), Q: q.Get("q"), Page: qint(r, "page"), Limit: qint(r, "limit"),
	})
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Ledger retrieved")
}

// ---- reports

func Statement(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MonthlyStatement(req.GetLoggedInUser(r), r.URL.Query().Get("month"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Statement retrieved")
}

func ByCategory(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.SpendByCategory(req.GetLoggedInUser(r), r.URL.Query().Get("from"), r.URL.Query().Get("to"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Report retrieved")
}

func AuditPack(w http.ResponseWriter, r *http.Request) {
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	if r.URL.Query().Get("format") == "csv" {
		b, err := usecase.AuditPackCSV(req.GetLoggedInUser(r), from, to)
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="finance-audit-pack.csv"`)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(b)
		return
	}
	v, err := usecase.AuditPack(req.GetLoggedInUser(r), from, to)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Audit pack retrieved")
}

// ---- months

func ListMonths(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListMonths(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Months retrieved")
}

func CloseMonth(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Note string `json:"note"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CloseMonth(req.GetLoggedInUser(r), mux.Vars(r)["month"], b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Month closed")
}

// ---- budgets and allocations

func ListBudgets(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListBudgets(req.GetLoggedInUser(r), r.URL.Query().Get("period"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Budgets retrieved")
}

func CreateBudget(w http.ResponseWriter, r *http.Request) {
	var b usecase.BudgetIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CreateBudget(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Budget created")
}

func ChangeBudget(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Amount usecase.Amount `json:"amount"`
		Reason string         `json:"reason"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.ChangeBudget(req.GetLoggedInUser(r), idParam(r, "id"), b.Amount, b.Reason)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Budget changed")
}

func BudgetChanges(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.BudgetChanges(req.GetLoggedInUser(r), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Budget changes retrieved")
}

func ListAllocations(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListAllocations(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Allocations retrieved")
}

func CreateAllocation(w http.ResponseWriter, r *http.Request) {
	var b usecase.AllocationIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CreateAllocation(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Allocation recorded")
}

func AllocationReceived(w http.ResponseWriter, r *http.Request) {
	var b struct {
		AccountID uint   `json:"account_id"`
		Date      string `json:"date"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkAllocationReceived(req.GetLoggedInUser(r), idParam(r, "id"), b.AccountID, b.Date)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Allocation recorded as received")
}

func AllocationsSummary(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.AllocationsSummary(req.GetLoggedInUser(r), r.URL.Query().Get("year"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Summary retrieved")
}

// Router registers every Finance route under /api/v1/finance, all behind the Finance-holders-only middleware.
// (The Admin is not let in.)
func Router(router *mux.Router) {
	RouterWith(router, req.AuthMiddlewareFinance, req.AuthMiddlewareFinanceSeat)
	AdminRouterWith(router, req.AuthMiddlewareAdmin)
}

// RouterWith is Router with the access middleware chosen by the caller (tests pass stand-ins for the token check):
// auth guards /api/v1/finance (holders only, from their registered Finance phone); seatAuth guards the Seat routes
// (holders only, from any phone, so a holder on a new phone can enter the seat code).
func RouterWith(router *mux.Router, auth mux.MiddlewareFunc, seatAuth mux.MiddlewareFunc) {
	SeatRouterWith(router, seatAuth)
	PublicRouter(router) // the payee's confirm page: no sign-in, so it is outside the Finance door below
	g :=router.PathPrefix("/api/v1/finance").Subrouter()
	g.Use(auth)
	g.HandleFunc("/me", Me).Methods("GET")
	g.HandleFunc("/dashboard", GetDashboard).Methods("GET")
	g.HandleFunc("/audit", ListAudit).Methods("GET")
	g.HandleFunc("/settings", GetSettings).Methods("GET")
	g.HandleFunc("/settings", SaveSettings).Methods("PUT")
	g.HandleFunc("/settings/detail", GetSettingsDetail).Methods("GET")
	g.HandleFunc("/people", SearchPeople).Methods("GET")
	g.HandleFunc("/accounts", ListAccounts).Methods("GET")
	g.HandleFunc("/accounts", CreateAccount).Methods("POST")
	g.HandleFunc("/accounts/{id:[0-9]+}", UpdateAccount).Methods("PATCH")
	g.HandleFunc("/categories", ListCategories).Methods("GET")
	g.HandleFunc("/categories", CreateCategory).Methods("POST")
	g.HandleFunc("/categories/{id:[0-9]+}", UpdateCategory).Methods("PATCH")
	g.HandleFunc("/projects", ListProjects).Methods("GET")
	g.HandleFunc("/projects", CreateProject).Methods("POST")
	g.HandleFunc("/projects/{id:[0-9]+}", UpdateProject).Methods("PATCH")
	g.HandleFunc("/income", RecordIncome).Methods("POST")
	g.HandleFunc("/payments", RecordPayment).Methods("POST")
	g.HandleFunc("/payments/{id:[0-9]+}/receipt", AttachReceipt).Methods("POST")
	g.HandleFunc("/receipts/missing", MissingReceipts).Methods("GET")
	g.HandleFunc("/transfers", Transfer).Methods("POST")
	g.HandleFunc("/entries/{id:[0-9]+}/reverse", Reverse).Methods("POST")
	g.HandleFunc("/ledger", ListLedger).Methods("GET")
	g.HandleFunc("/reports/statement", Statement).Methods("GET")
	g.HandleFunc("/reports/by-category", ByCategory).Methods("GET")
	g.HandleFunc("/reports/audit-pack", AuditPack).Methods("GET")
	g.HandleFunc("/months", ListMonths).Methods("GET")
	g.HandleFunc("/months/{month}/close", CloseMonth).Methods("POST")
	g.HandleFunc("/budgets", ListBudgets).Methods("GET")
	g.HandleFunc("/budgets", CreateBudget).Methods("POST")
	g.HandleFunc("/budgets/{id:[0-9]+}", ChangeBudget).Methods("PATCH")
	g.HandleFunc("/budgets/{id:[0-9]+}/changes", BudgetChanges).Methods("GET")
	g.HandleFunc("/allocations", ListAllocations).Methods("GET")
	g.HandleFunc("/allocations", CreateAllocation).Methods("POST")
	g.HandleFunc("/allocations/summary", AllocationsSummary).Methods("GET")
	g.HandleFunc("/allocations/{id:[0-9]+}/received", AllocationReceived).Methods("POST")
	g.HandleFunc("/advances", GiveAdvance).Methods("POST")
	g.HandleFunc("/advances", ListAdvances).Methods("GET")
	g.HandleFunc("/advances/holdings", AdvanceHoldings).Methods("GET")
	g.HandleFunc("/advances/{id:[0-9]+}", GetAdvance).Methods("GET")
	g.HandleFunc("/advances/{id:[0-9]+}/retire", RetireForPerson).Methods("POST")
	g.HandleFunc("/advances/{id:[0-9]+}/accept-retirement", AcceptRetirement).Methods("POST")
	g.HandleFunc("/advances/{id:[0-9]+}/send-back", SendBackRetirement).Methods("POST")
	g.HandleFunc("/counts", RecordCount).Methods("POST")
	g.HandleFunc("/counts", ListCounts).Methods("GET")
	g.HandleFunc("/bank-checks", CheckBank).Methods("POST")
	g.HandleFunc("/bank-checks", ListBankChecks).Methods("GET")
	g.HandleFunc("/months/{month}/checklist", MonthChecklist).Methods("GET")
	g.HandleFunc("/reports/church", ChurchReport).Methods("GET")
	g.HandleFunc("/warnings", ListWarnings).Methods("GET")
	g.HandleFunc("/warnings/run", RunWarnings).Methods("POST")
	g.HandleFunc("/warnings/{id:[0-9]+}/understood", WarningUnderstood).Methods("POST")
	g.HandleFunc("/warning-settings", ListWarningSettings).Methods("GET")
	g.HandleFunc("/warning-settings/{check_key}", SaveWarningSetting).Methods("PUT")
	g.HandleFunc("/summary", GetSummary).Methods("GET")
	g.HandleFunc("/forecast", GetForecast).Methods("GET")
	g.HandleFunc("/can-afford", CanAfford).Methods("POST")
	g.HandleFunc("/documents", ListDocuments).Methods("GET")
	g.HandleFunc("/documents/{kind}/{id:[0-9]+}", PreviewDocument).Methods("GET")
	g.HandleFunc("/documents/{kind}/{id:[0-9]+}/issue", IssueDocument).Methods("POST")
	g.HandleFunc("/documents/{kind}/{id:[0-9]+}/pdf", DocumentPDF).Methods("GET")
	g.HandleFunc("/documents/{kind}/{id:[0-9]+}/confirm-link", MakeConfirmLink).Methods("POST")
	g.HandleFunc("/documents/{kind}/{id:[0-9]+}/confirm-link", GetConfirmLink).Methods("GET")
	g.HandleFunc("/documents/{kind}/{id:[0-9]+}/confirm-link", WithdrawConfirmLink).Methods("DELETE")

	// Owner decision 2026-10-15: there are no routes for people who are not Finance holders (the old
	// /api/v1/finance-me/* routes for a person's own advances were removed).
}

func muxVar(r *http.Request, key string) string { return mux.Vars(r)[key] }
