package api

import (
	"net/http"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/insights/model"
	"github.com/ksf-service/pkg/insights/usecase"
	req "github.com/ksf-service/utils/http"
)

func fail(w http.ResponseWriter, err error) {
	req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
}

func Metrics(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Metrics(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Metrics retrieved", http.StatusOK)
}

func Chart(w http.ResponseWriter, r *http.Request) {
	var q model.Query
	if err := req.GetRequestBody(r, &q); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	v, err := usecase.Build(req.GetLoggedInUser(r), q)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Chart built", http.StatusOK)
}

func Drivers(w http.ResponseWriter, r *http.Request) {
	var q model.Query
	if err := req.GetRequestBody(r, &q); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	v, err := usecase.Drivers(req.GetLoggedInUser(r), q)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "What changed", http.StatusOK)
}

func Overview(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Overview(req.GetLoggedInUser(r), r.URL.Query().Get("period"))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"charts": v}, "Overview built", http.StatusOK)
}

// Router: Admin only, checked again inside every use case.
func Router(router *mux.Router) {
	g := router.PathPrefix("/api/v1/insights").Subrouter()
	g.Use(req.AuthMiddlewareAdmin)
	g.HandleFunc("/metrics", Metrics).Methods("GET")
	g.HandleFunc("/chart", Chart).Methods("POST")
	g.HandleFunc("/drivers", Drivers).Methods("POST")
	g.HandleFunc("/overview", Overview).Methods("GET")
}
