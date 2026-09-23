package middleware

import (
	"log"
	"net/http"
	"strings"
	"time"

	crypt "github.com/ksf-service/utils/encryption"
	"github.com/ksf-service/utils/session"
	"github.com/ksf-service/utils/token"
)

// SessionHeader carries a fresh sign-in pass back to the app. The app swaps it in and
// carries on, so a session never ends in the middle of someone's work.
const SessionHeader = "X-Session-Token"

// RenewSession runs on every request. When the pass the app sent is still valid, at
// least session.RenewAfter old and inside the session limit, it issues a fresh pass and
// returns it in SessionHeader. It never blocks or fails a request: any problem simply
// means no renewal this time.
func RenewSession(w http.ResponseWriter, r *http.Request, next http.HandlerFunc) {
	if fresh := renewedPass(r.Header.Get("Authorization"), r.URL.Path, time.Now()); fresh != "" {
		w.Header().Set(SessionHeader, fresh)
	}
	next(w, r)
}

// renewedPass returns a fresh pass for the presented one, or "" when none is due.
func renewedPass(authHeader, path string, now time.Time) string {
	// Signing in makes its own pass, and signing out must not create a new one.
	if path == "/api/v1/auth/login" || path == "/api/v1/auth/logout" {
		return ""
	}
	const bearer = "Bearer "
	if len(authHeader) <= len(bearer) || !strings.EqualFold(authHeader[:len(bearer)], bearer) {
		return ""
	}
	old := strings.TrimSpace(authHeader[len(bearer):])
	if old == "" {
		return ""
	}
	// Only a pass that is still live (not signed out, not ended by an Admin) can renew.
	if active, err := token.VerifyToken(old); err != nil || !active {
		return ""
	}
	claims, err := crypt.DecodeJwt(old)
	if err != nil {
		return ""
	}
	userID, err := token.GetUserIDFromToken(old)
	if err != nil {
		return ""
	}
	issuedAt, originalAt, expiresAt := crypt.SessionTimes(claims, session.Lifetime)
	decision := session.Decide(now, issuedAt, originalAt, expiresAt, session.MaxSession())
	if !decision.Renew {
		return ""
	}
	fresh := crypt.JwtSession(claims["user"], now, originalAt, decision.NewExpiry)
	if err := token.StoreTokenFor(fresh, userID, decision.NewExpiry.Sub(now)); err != nil {
		log.Println("session renewal: could not store the fresh pass:", err)
		return ""
	}
	// The old pass keeps working briefly for requests already on their way.
	if err := token.ShortenTokenLife(old, session.OldPassGrace); err != nil {
		log.Println("session renewal: could not shorten the old pass:", err)
	}
	return fresh
}
