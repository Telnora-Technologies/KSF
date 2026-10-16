package api

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/inventory/usecase"
	req "github.com/ksf-service/utils/http"
)

// Fix count, retire / bring back and purchases (2026-10-16). Guardian / Admin tier, like the other item routes.

func SetCount(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Count  *int   `json:"count"`
		Reason string `json:"reason"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	if b.Count == nil {
		fail(w, errors.New("type the real number in the store"))
		return
	}
	res, err := usecase.SetCount(req.GetLoggedInUser(r), id, *b.Count, b.Reason)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func RetireItem(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Reason       string `json:"reason"`
		ConfirmStock bool   `json:"confirm_stock"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	res, err := usecase.RetireItem(req.GetLoggedInUser(r), id, b.Reason, b.ConfirmStock)
	if err != nil {
		var need *usecase.ConfirmStockError
		if errors.As(err, &need) { // the store still has some: ask again with confirm_stock true
			req.SendSuccessResponse(w, false, map[string]bool{"needs_confirm": true}, need.Msg, http.StatusConflict)
			return
		}
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func RestoreItem(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	if !good {
		return
	}
	res, err := usecase.RestoreItem(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func ListRetired(w http.ResponseWriter, r *http.Request) {
	list, err := usecase.ListRetired(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, list, "Retired items retrieved")
}

func Purchases(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	if !good {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	list, err := usecase.Purchases(req.GetLoggedInUser(r), id, limit)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, list, "Purchases retrieved")
}
