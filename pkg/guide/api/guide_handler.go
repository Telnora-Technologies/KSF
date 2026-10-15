package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/guide/model"
	"github.com/ksf-service/pkg/guide/usecase"
	req "github.com/ksf-service/utils/http"
)

// GetMe is the Guide's opening screen: the greeting and the topics for the signed-in person.
func GetMe(w http.ResponseWriter, r *http.Request) {
	me, err := usecase.GetMe(req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, me, "Guide retrieved", http.StatusOK)
}

// GetTopic returns one guide with its steps.
func GetTopic(w http.ResponseWriter, r *http.Request) {
	topic, err := usecase.GetTopic(req.GetLoggedInUser(r), mux.Vars(r)["topic_id"])
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}
	req.SendSuccessResponse(w, true, topic, "Guide retrieved", http.StatusOK)
}

// Ask answers a typed question (?q=).
func Ask(w http.ResponseWriter, r *http.Request) {
	res, err := usecase.Ask(req.GetLoggedInUser(r), r.URL.Query().Get("q"))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, res, "Answer retrieved", http.StatusOK)
}

// SaveQuestion records a question the Guide could not answer, and forwards it when asked.
func SaveQuestion(w http.ResponseWriter, r *http.Request) {
	var body model.AskRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	q, sent, err := usecase.SaveQuestion(req.GetLoggedInUser(r), body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	msg := "Your question was saved. Thank you: it helps us write the next guide."
	switch {
	case body.SendTo != "" && sent > 0:
		msg = "Your question was sent."
	case body.SendTo != "" && sent == 0:
		msg = "Your question was saved, but I could not find anyone to send it to. Please ask your team lead or Admin directly."
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"id": q.ID, "sent_to_people": sent}, msg, http.StatusCreated)
}

// ListQuestions (Admin) shows the questions the Guide could not answer.
func ListQuestions(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	rows, err := usecase.ListQuestions(limit)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, rows, "Questions retrieved", http.StatusOK)
}

// Router registers the KSF Guide endpoints. Everyone who is signed in may use the Guide; what it
// shows is decided inside the usecase from who they are. Only Admin reads the saved questions.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/guide").Subrouter()
	base.Use(req.AuthMiddleware, req.ActingRoleMiddleware)
	base.HandleFunc("/me", GetMe).Methods("GET")
	base.HandleFunc("/topics/{topic_id}", GetTopic).Methods("GET")
	base.HandleFunc("/ask", Ask).Methods("GET")
	base.HandleFunc("/questions", SaveQuestion).Methods("POST")

	admin := router.PathPrefix("/api/v1/guide").Subrouter()
	admin.Use(req.AuthMiddlewareAdmin)
	admin.HandleFunc("/questions", ListQuestions).Methods("GET")
}
