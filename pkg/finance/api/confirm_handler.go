package api

// HTTP for "payee confirms by link".
//
//   - The Steward's routes (make a link, see its state, take it back) live under /api/v1/finance and sit behind the
//     same Finance-holders-only door as the other document routes.
//   - The PUBLIC routes (/api/v1/public/finance-confirm/{token}) need no sign-in, because the payee has no account.
//     They are NOT behind the Finance door (outsiders have no Finance phone) and they are rate limited. The secret
//     in the address is never written to a log (see middleware.ScrubPath) and never echoed back.

import (
	"errors"
	"net/http"
	"time"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/finance/usecase"
	req "github.com/ksf-service/utils/http"
	"github.com/ksf-service/utils/ratelimit"
)

const tooManyMessage = "Too many tries. Please wait a few minutes and try again."

var (
	// 20 requests a minute from one address (look-ups and answers together).
	publicIPLimit = ratelimit.New(20, time.Minute)
	// 5 answers (POST) per link in ten minutes, however many addresses they come from.
	publicTokenLimit = ratelimit.New(5, 10*time.Minute)
)

// ResetPublicLimitsForTest forgets all public hits.
func ResetPublicLimitsForTest() { publicIPLimit.Reset(); publicTokenLimit.Reset() }

// ---- the Steward

func MakeConfirmLink(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MakeConfirmLink(req.GetLoggedInUser(r), muxVar(r, "kind"), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	noStore(w)
	created(w, v, "Link made")
}

func GetConfirmLink(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ConfirmLinkStatus(req.GetLoggedInUser(r), muxVar(r, "kind"), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Link status retrieved")
}

func WithdrawConfirmLink(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.WithdrawConfirmLink(req.GetLoggedInUser(r), muxVar(r, "kind"), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Link taken back")
}

func noStore(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "private, no-store")
}

// ---- the payee (no sign-in)

func publicFail(w http.ResponseWriter, err error) {
	var ue usecase.UserError
	switch {
	case errors.Is(err, usecase.ErrConfirmInvalid):
		req.SendSuccessResponse(w, false, nil, usecase.ConfirmInvalidMessage, http.StatusNotFound)
	case errors.Is(err, usecase.ErrConfirmAnswered):
		req.SendSuccessResponse(w, false, nil, usecase.ConfirmAnsweredMessage, http.StatusConflict)
	case errors.As(err, &ue):
		req.SendSuccessResponse(w, false, nil, ue.Msg, http.StatusBadRequest)
	default:
		// Nothing about the cause is shown to an outsider, and the address (with the secret) is not logged.
		req.SendSuccessResponse(w, false, nil, "Something went wrong, please try again.", http.StatusInternalServerError)
	}
}

// publicGate applies the per-address limit and keeps the answer out of every cache.
func publicGate(w http.ResponseWriter, r *http.Request) bool {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	if !publicIPLimit.Allow("ip:" + ratelimit.ClientIP(r)) {
		w.Header().Set("Retry-After", "60")
		req.SendSuccessResponse(w, false, nil, tooManyMessage, http.StatusTooManyRequests)
		return false
	}
	return true
}

func PublicConfirmShow(w http.ResponseWriter, r *http.Request) {
	if !publicGate(w, r) {
		return
	}
	v, err := usecase.PublicConfirmFor(muxVar(r, "token"))
	if err != nil {
		publicFail(w, err)
		return
	}
	ok(w, v, "OK")
}

func PublicConfirmAnswer(w http.ResponseWriter, r *http.Request) {
	if !publicGate(w, r) {
		return
	}
	token := muxVar(r, "token")
	if !publicTokenLimit.Allow("tok:" + usecase.HashToken(token)) {
		w.Header().Set("Retry-After", "600")
		req.SendSuccessResponse(w, false, nil, tooManyMessage, http.StatusTooManyRequests)
		return
	}
	var b usecase.ConfirmAnswer
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RespondToConfirmLink(token, b, usecase.ConfirmMeta{IP: ratelimit.ClientIP(r), UserAgent: r.UserAgent()})
	if err != nil {
		publicFail(w, err)
		return
	}
	created(w, v, "Answer recorded")
}

// PublicRouter registers the no-sign-in routes. They are deliberately outside the Finance subrouter.
func PublicRouter(router *mux.Router) {
	router.HandleFunc("/api/v1/public/finance-confirm/{token}", PublicConfirmShow).Methods("GET")
	router.HandleFunc("/api/v1/public/finance-confirm/{token}", PublicConfirmAnswer).Methods("POST")
}
