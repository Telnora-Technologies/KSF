package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/analytics/model"
	"github.com/ksf-service/pkg/analytics/usecase"
	req "github.com/ksf-service/utils/http"
)

// Overview answers GET /api/v1/analytics/overview?period=today|yesterday|7d|30d|custom
// &from=YYYY-MM-DD&to=YYYY-MM-DD&operation_id=&role=
func Overview(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	in := model.Request{Period: q.Get("period"), From: q.Get("from"), To: q.Get("to"), Role: q.Get("role")}
	if v := q.Get("operation_id"); v != "" {
		id, err := strconv.ParseUint(v, 10, 32)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid operation", http.StatusBadRequest)
			return
		}
		in.OperationID = uint(id)
	}
	out, err := usecase.Overview(req.GetLoggedInUser(r), in)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, out, "OK", http.StatusOK)
}

// Router registers Command Analytics. Admin only: the route and the usecase both check it.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/analytics").Subrouter()
	base.Use(req.AuthMiddlewareAdmin)
	base.HandleFunc("/overview", Overview).Methods("GET")
}
