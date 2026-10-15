package api

import (
	"errors"
	"net/http"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/tutor/usecase"
	req "github.com/ksf-service/utils/http"
)

func fail(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, usecase.ErrNotFound):
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
	case errors.Is(err, usecase.ErrOnlyAdmin):
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
	default:
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
	}
}

func ListLessons(w http.ResponseWriter, r *http.Request) {
	rows, err := usecase.ListLessons(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, rows, "Lessons retrieved", http.StatusOK)
}

func GetLesson(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetLesson(req.GetLoggedInUser(r), mux.Vars(r)["id"])
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Lesson retrieved", http.StatusOK)
}

func StartLesson(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Start(req.GetLoggedInUser(r), mux.Vars(r)["id"])
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Lesson started", http.StatusOK)
}

func GetActive(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Active(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	if v == nil {
		req.SendSuccessResponse(w, true, nil, "No lesson is running", http.StatusOK)
		return
	}
	req.SendSuccessResponse(w, true, v, "Active lesson retrieved", http.StatusOK)
}

type advanceBody struct {
	Action string `json:"action"`
}

func Advance(w http.ResponseWriter, r *http.Request) {
	var b advanceBody
	if err := req.GetRequestBody(r, &b); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	v, err := usecase.Advance(req.GetLoggedInUser(r), b.Action)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Lesson moved", http.StatusOK)
}

type answerBody struct {
	Question *int `json:"question"`
	Choice   *int `json:"choice"`
}

func Answer(w http.ResponseWriter, r *http.Request) {
	var b answerBody
	if err := req.GetRequestBody(r, &b); err != nil || b.Question == nil || b.Choice == nil {
		req.SendSuccessResponse(w, false, nil, "Send the question number and your choice", http.StatusBadRequest)
		return
	}
	res, err := usecase.Answer(req.GetLoggedInUser(r), *b.Question, *b.Choice)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, res, "Answer recorded", http.StatusOK)
}

func Stop(w http.ResponseWriter, r *http.Request) {
	if err := usecase.Stop(req.GetLoggedInUser(r)); err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Lesson paused. Your place is saved", http.StatusOK)
}

func GetNext(w http.ResponseWriter, r *http.Request) {
	n, err := usecase.GetNext(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, n, "Next lesson retrieved", http.StatusOK)
}

func FirstDayOffered(w http.ResponseWriter, r *http.Request) {
	if err := usecase.MarkFirstDayOffered(req.GetLoggedInUser(r)); err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Noted", http.StatusOK)
}

func DismissFirstDay(w http.ResponseWriter, r *http.Request) {
	if err := usecase.DismissFirstDay(req.GetLoggedInUser(r)); err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, nil, "You will not be asked again", http.StatusOK)
}

func Summary(w http.ResponseWriter, r *http.Request) {
	s, err := usecase.GetAdminSummary(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, s, "Summary retrieved", http.StatusOK)
}

func History(w http.ResponseWriter, r *http.Request) {
	rows, err := usecase.History(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, rows, "History retrieved", http.StatusOK)
}

func registerRoutes(base *mux.Router) {
	base.HandleFunc("/lessons", ListLessons).Methods("GET")
	base.HandleFunc("/lessons/{id}", GetLesson).Methods("GET")
	base.HandleFunc("/lessons/{id}/start", StartLesson).Methods("POST")
	base.HandleFunc("/active", GetActive).Methods("GET")
	base.HandleFunc("/active/advance", Advance).Methods("POST")
	base.HandleFunc("/active/answer", Answer).Methods("POST")
	base.HandleFunc("/active/stop", Stop).Methods("POST")
	base.HandleFunc("/next", GetNext).Methods("GET")
	base.HandleFunc("/first-day/offered", FirstDayOffered).Methods("POST")
	base.HandleFunc("/first-day/dismiss", DismissFirstDay).Methods("POST")
	base.HandleFunc("/history", History).Methods("GET")
	base.HandleFunc("/summary", Summary).Methods("GET")
}

// Router registers the tutor endpoints. Everyone signed in may use their own lessons; the summary
// is re-checked for Admin inside the usecase.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/tutor").Subrouter()
	base.Use(req.AuthMiddleware, req.ActingRoleMiddleware)
	registerRoutes(base)
}
