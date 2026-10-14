package api

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/opsrecord/usecase"
	req "github.com/ksf-service/utils/http"
)

// fail answers with a plain sentence and the right status.
func fail(w http.ResponseWriter, err error) {
	var in *usecase.InputError
	switch {
	case errors.Is(err, usecase.ErrForbidden):
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
	case errors.Is(err, usecase.ErrNotFound):
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
	case errors.As(err, &in):
		req.SendSuccessResponse(w, false, nil, in.Msg, http.StatusBadRequest)
	default:
		log.Println("opsrecord:", err)
		req.SendSuccessResponse(w, false, nil, "Something went wrong while building the record. Please try again.", http.StatusInternalServerError)
	}
}

// opID reads the operation number from the address. A number that is not an operation is "not found".
func opID(r *http.Request) (uint, bool) {
	n, err := strconv.ParseUint(mux.Vars(r)["op_id"], 10, 32)
	return uint(n), err == nil && n != 0
}

func Summary(w http.ResponseWriter, r *http.Request) {
	id, ok := opID(r)
	if !ok {
		fail(w, usecase.ErrNotFound)
		return
	}
	out, err := usecase.Summary(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, out, "Operation record summary", http.StatusOK)
}

func Category(w http.ResponseWriter, r *http.Request) {
	id, ok := opID(r)
	if !ok {
		fail(w, usecase.ErrNotFound)
		return
	}
	q, err := usecase.ParseQuery(r.URL.Query())
	if err != nil {
		fail(w, err)
		return
	}
	out, err := usecase.List(req.GetLoggedInUser(r), id, mux.Vars(r)["category"], q)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, out, "Operation record", http.StatusOK)
}

func GPS(w http.ResponseWriter, r *http.Request) {
	id, ok := opID(r)
	if !ok {
		fail(w, usecase.ErrNotFound)
		return
	}
	q, err := usecase.ParseQuery(r.URL.Query())
	if err != nil {
		fail(w, err)
		return
	}
	out, err := usecase.GPS(req.GetLoggedInUser(r), id, q)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, out, "Operation record: where people were", http.StatusOK)
}

func Export(w http.ResponseWriter, r *http.Request) {
	id, ok := opID(r)
	if !ok {
		fail(w, usecase.ErrNotFound)
		return
	}
	q, err := usecase.ParseQuery(r.URL.Query())
	if err != nil {
		fail(w, err)
		return
	}
	v := r.URL.Query()
	file, err := usecase.Export(req.GetLoggedInUser(r), id, v.Get("category"), v.Get("format"), q)
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", file.ContentType)
	w.Header().Set("Content-Disposition", `attachment; filename="`+file.Name+`"`)
	w.Header().Set("Content-Length", strconv.Itoa(len(file.Data)))
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(file.Data)
}

// registerRoutes puts the routes on a router. The specific addresses come first so "gps", "summary" and "export" are
// never mistaken for a category.
func registerRoutes(g *mux.Router) {
	g.HandleFunc("/{op_id}/summary", Summary).Methods("GET")
	g.HandleFunc("/{op_id}/gps", GPS).Methods("GET")
	g.HandleFunc("/{op_id}/export", Export).Methods("GET")
	g.HandleFunc("/{op_id}/{category}", Category).Methods("GET")
}

// Router: Admin only (checked again inside every use case).
func Router(router *mux.Router) {
	g := router.PathPrefix("/api/v1/admin/operation-record").Subrouter()
	g.Use(req.AuthMiddlewareAdmin)
	registerRoutes(g)
}
