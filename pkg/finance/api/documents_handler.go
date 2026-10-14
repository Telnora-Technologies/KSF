package api

// HTTP for the official documents (receipt, payment voucher, advance slip). Finance holders only, except the
// person's own advance slip. All rules are in the use case.

import (
	"net/http"

	"github.com/ksf-service/pkg/finance/usecase"
	req "github.com/ksf-service/utils/http"
)

func sendPDF(w http.ResponseWriter, b []byte, name string) {
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(b)
}

func PreviewDocument(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.PreviewDocument(req.GetLoggedInUser(r), muxVar(r, "kind"), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Document retrieved")
}

func IssueDocument(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Note string `json:"note"`
	}
	if r.Body != nil && r.ContentLength != 0 {
		if !body(w, r, &b) {
			return
		}
	}
	v, err := usecase.IssueDocument(req.GetLoggedInUser(r), muxVar(r, "kind"), idParam(r, "id"), b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Document issued")
}

func DocumentPDF(w http.ResponseWriter, r *http.Request) {
	b, name, err := usecase.DocumentPDF(req.GetLoggedInUser(r), muxVar(r, "kind"), idParam(r, "id"), uint(qint(r, "issue_id")))
	if err != nil {
		fail(w, err)
		return
	}
	sendPDF(w, b, name)
}

func ListDocuments(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := usecase.ListDocuments(req.GetLoggedInUser(r), usecase.DocumentFilter{Kind: q.Get("kind"), Q: q.Get("q"),
		From: q.Get("from"), To: q.Get("to"), Page: qint(r, "page"), Limit: qint(r, "limit")})
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Documents retrieved")
}

// MyAdvanceSlip: the person's own advance slip (any signed-in person; own advance only).
func MyAdvanceSlip(w http.ResponseWriter, r *http.Request) {
	b, name, err := usecase.MyAdvanceSlip(req.GetLoggedInUser(r), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	sendPDF(w, b, name)
}
