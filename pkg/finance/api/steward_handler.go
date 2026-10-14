package api

// HTTP for Finance stages 3 to 6: advances, counts, bank checks, the month checklist, the church report, the
// Steward's private warnings, and the three "finance-me" routes a person uses for their OWN advances.

import (
	"encoding/json"
	"net/http"

	"github.com/ksf-service/pkg/finance/usecase"
	req "github.com/ksf-service/utils/http"
)

// maxRetireBody bounds a report with receipt photos (20 lines of up to 8 MB each, as base64, would be huge).
const maxRetireBody = 48 << 20

// ---- advances (Finance holders)

func GiveAdvance(w http.ResponseWriter, r *http.Request) {
	var b usecase.AdvanceIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.GiveAdvance(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Advance recorded")
}

func ListAdvances(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := usecase.ListAdvances(req.GetLoggedInUser(r), usecase.AdvanceFilter{Status: q.Get("status"), PersonID: uint(qint(r, "person")), Overdue: q.Get("overdue") == "true"})
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Advances retrieved")
}

func AdvanceHoldings(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Holdings(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Holdings retrieved")
}

func GetAdvance(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetAdvance(req.GetLoggedInUser(r), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Advance retrieved")
}

func RetireForPerson(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxRetireBody)
	var b usecase.RetireIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RetireForPerson(req.GetLoggedInUser(r), idParam(r, "id"), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Report recorded")
}

func AcceptRetirement(w http.ResponseWriter, r *http.Request) {
	var b usecase.AcceptIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.AcceptRetirement(req.GetLoggedInUser(r), idParam(r, "id"), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Report accepted")
}

func SendBackRetirement(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Note string `json:"note"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.SendBackRetirement(req.GetLoggedInUser(r), idParam(r, "id"), b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Report sent back")
}

// ---- counts, bank checks, checklist

func RecordCount(w http.ResponseWriter, r *http.Request) {
	var b usecase.CountIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RecordCount(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	if v.DryRun {
		ok(w, v, "Count checked, nothing recorded")
		return
	}
	created(w, v, "Count recorded")
}

func ListCounts(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListCounts(req.GetLoggedInUser(r), uint(qint(r, "account")))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Counts retrieved")
}

func CheckBank(w http.ResponseWriter, r *http.Request) {
	var b usecase.BankCheckIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CheckBank(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Bank check recorded")
}

func ListBankChecks(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListBankChecks(req.GetLoggedInUser(r), uint(qint(r, "account")))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Bank checks retrieved")
}

func MonthChecklist(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MonthChecklist(req.GetLoggedInUser(r), muxVar(r, "month"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Checklist retrieved")
}

// ---- the report for Koinonia Global

func ChurchReport(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	period := q.Get("month")
	if period == "" {
		period = q.Get("quarter")
	}
	if period == "" {
		period = q.Get("year")
	}
	u := req.GetLoggedInUser(r)
	switch q.Get("format") {
	case "csv":
		b, err := usecase.ChurchReportCSV(u, period)
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="ksf-account-for-koinonia-global.csv"`)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(b)
	case "html":
		b, err := usecase.ChurchReportHTML(u, period)
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(b)
	case "", "json":
		v, err := usecase.BuildChurchReport(u, period)
		if err != nil {
			fail(w, err)
			return
		}
		ok(w, v, "Report retrieved")
	default:
		req.SendSuccessResponse(w, false, nil, "The format must be json, csv or html.", http.StatusBadRequest)
	}
}

// ---- warnings

func ListWarnings(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListWarnings(req.GetLoggedInUser(r), r.URL.Query().Get("status"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Warnings retrieved")
}

func WarningUnderstood(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Note string `json:"note"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkUnderstood(req.GetLoggedInUser(r), idParam(r, "id"), b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Marked as understood")
}

func RunWarnings(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.RunWarningsNow(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Checks run")
}

func ListWarningSettings(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListWarningSettings(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Warning settings retrieved")
}

func SaveWarningSetting(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Enabled *bool                      `json:"enabled"`
		Params  map[string]json.RawMessage `json:"params"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.SaveWarningSettingFlex(req.GetLoggedInUser(r), muxVar(r, "check_key"), b.Enabled, b.Params)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Warning setting saved")
}

func GetSummary(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetSummary(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Summary retrieved")
}

func GetForecast(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetForecast(req.GetLoggedInUser(r), uint(qint(r, "category_id")), uint(qint(r, "budget_id")))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Forecast retrieved")
}

func CanAfford(w http.ResponseWriter, r *http.Request) {
	var b usecase.CanAffordIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CheckCanAfford(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Checked")
}

// ---- finance-me: a person's OWN advances (any signed-in person; the use case acts only on the caller's own)

func MyAdvances(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MyOpenAdvances(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Your advances retrieved")
}

func ConfirmMyAdvance(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Method    string   `json:"unlock_method"`
		Latitude  *float64 `json:"latitude"`
		Longitude *float64 `json:"longitude"`
	}
	if !body(w, r, &b) {
		return
	}
	msg, err := usecase.ConfirmMyAdvance(req.GetLoggedInUser(r), idParam(r, "id"), b.Method, b.Latitude, b.Longitude)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, msg)
}

func RetireMyAdvance(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxRetireBody)
	var b usecase.RetireIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RetireMyAdvance(req.GetLoggedInUser(r), idParam(r, "id"), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Thank you. Your report was sent to Finance.")
}
