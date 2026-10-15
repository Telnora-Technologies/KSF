package api

import (
	"net/http"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/assistant/model"
	"github.com/ksf-service/pkg/assistant/usecase"
	req "github.com/ksf-service/utils/http"
)

// Message handles one message of the Admin's conversation with the Assistant.
func Message(w http.ResponseWriter, r *http.Request) {
	var body model.Request
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	resp, err := usecase.Message(req.GetLoggedInUser(r), body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, resp, "OK", http.StatusOK)
}

// Router registers the KSF Assistant endpoint. Admin only: the route and the usecase both check it.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/assistant").Subrouter()
	// Anyone signed in may open the Assistant; what they are offered, and what the server lets them do,
	// is decided per role inside the usecase (flowDef.Who).
	base.Use(req.AuthMiddleware, req.ActingRoleMiddleware)
	base.HandleFunc("/message", Message).Methods("POST")
}
