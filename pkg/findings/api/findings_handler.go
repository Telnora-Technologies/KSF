package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/findings/usecase"
	req "github.com/ksf-service/utils/http"
)

func fail(w http.ResponseWriter, err error) {
	status := http.StatusBadRequest
	if err.Error() == "only the Admin can do that" {
		status = http.StatusForbidden
	}
	req.SendSuccessResponse(w, false, nil, err.Error(), status)
}

func idParam(w http.ResponseWriter, r *http.Request) (uint, bool) {
	n, err := strconv.ParseUint(mux.Vars(r)["id"], 10, 64)
	if err != nil || n == 0 {
		req.SendSuccessResponse(w, false, nil, "Invalid id", http.StatusBadRequest)
		return 0, false
	}
	return uint(n), true
}

type noteBody struct {
	Note string `json:"note"`
}

// readNote accepts an empty body: a note is optional.
func readNote(r *http.Request) string {
	var b noteBody
	if r.Body != nil && r.ContentLength != 0 {
		_ = req.GetRequestBody(r, &b)
	}
	return b.Note
}

func List(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	v, err := usecase.ListViews(req.GetLoggedInUser(r), r.URL.Query().Get("status"), r.URL.Query().Get("kind"), limit)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"findings": v, "count": len(v)}, "Findings retrieved", http.StatusOK)
}

func Summary(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Summary(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Findings summary retrieved", http.StatusOK)
}

func Get(w http.ResponseWriter, r *http.Request) {
	id, ok := idParam(w, r)
	if !ok {
		return
	}
	v, err := usecase.Get(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Finding retrieved", http.StatusOK)
}

func Acknowledge(w http.ResponseWriter, r *http.Request) {
	id, ok := idParam(w, r)
	if !ok {
		return
	}
	v, err := usecase.Acknowledge(req.GetLoggedInUser(r), id, readNote(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Acknowledged. It stays quiet while the problem lasts and closes by itself when the problem is gone.", http.StatusOK)
}

func Resolve(w http.ResponseWriter, r *http.Request) {
	id, ok := idParam(w, r)
	if !ok {
		return
	}
	v, err := usecase.Resolve(req.GetLoggedInUser(r), id, readNote(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Marked resolved. If the problem is still there, the next check may open it again.", http.StatusOK)
}

func RunChecksNow(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.RunNow(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Check finished", http.StatusOK)
}

func ListChecks(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListChecks(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"checks": v, "count": len(v)}, "Problem checks retrieved", http.StatusOK)
}

type setCheckBody struct {
	Enabled *bool              `json:"enabled"`
	Params  map[string]float64 `json:"params"`
}

func SetCheck(w http.ResponseWriter, r *http.Request) {
	var b setCheckBody
	if err := req.GetRequestBody(r, &b); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	v, err := usecase.SetCheck(req.GetLoggedInUser(r), mux.Vars(r)["kind"], b.Enabled, b.Params)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Saved. The change applies from the next check (within 5 minutes), or press Check now.", http.StatusOK)
}

func ResetCheck(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ResetCheck(req.GetLoggedInUser(r), mux.Vars(r)["kind"])
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Back to the standard settings, and switched on.", http.StatusOK)
}

func Morning(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Morning(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Morning summary retrieved", http.StatusOK)
}

func GetDigest(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetDigest(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Morning summary settings retrieved", http.StatusOK)
}

type setDigestBody struct {
	Enabled *bool `json:"enabled"`
	Hour    *int  `json:"hour"`
}

func SetDigest(w http.ResponseWriter, r *http.Request) {
	var b setDigestBody
	if err := req.GetRequestBody(r, &b); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	v, err := usecase.SetDigest(req.GetLoggedInUser(r), b.Enabled, b.Hour)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Saved", http.StatusOK)
}

func SendDigestTest(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.SendDigestTest(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Sent. Look at your notifications.", http.StatusOK)
}

// registerRoutes lists the routes in the order that matters: fixed paths such as "/checks" and "/morning" come
// BEFORE "/{id}", or the id route would swallow them.
func registerRoutes(g *mux.Router) {
	g.HandleFunc("", List).Methods("GET")
	g.HandleFunc("/summary", Summary).Methods("GET")
	g.HandleFunc("/run", RunChecksNow).Methods("POST")
	g.HandleFunc("/checks", ListChecks).Methods("GET")
	g.HandleFunc("/checks/{kind}", SetCheck).Methods("PUT")
	g.HandleFunc("/checks/{kind}/reset", ResetCheck).Methods("POST")
	g.HandleFunc("/morning", Morning).Methods("GET")
	g.HandleFunc("/digest", GetDigest).Methods("GET")
	g.HandleFunc("/digest", SetDigest).Methods("PUT")
	g.HandleFunc("/digest/test", SendDigestTest).Methods("POST")
	g.HandleFunc("/{id}", Get).Methods("GET")
	g.HandleFunc("/{id}/acknowledge", Acknowledge).Methods("POST")
	g.HandleFunc("/{id}/resolve", Resolve).Methods("POST")
}

// Router: Admin only, checked again inside every use case.
func Router(router *mux.Router) {
	g := router.PathPrefix("/api/v1/findings").Subrouter()
	g.Use(req.AuthMiddlewareAdmin)
	registerRoutes(g)
}
