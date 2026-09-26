package middleware

import "net/http"

// maxRequestBodyBytes caps a single incoming request body. Set comfortably
// above the largest legitimate single upload this API accepts today (a
// base64-encoded photo/video/audio file, capped at 34MB as text - see
// utils/misc.maxBase64Chars - plus the small amount of JSON wrapping it),
// while still bounding how much any one request can make the server read
// and hold in memory.
const maxRequestBodyBytes = 40 << 20 // 40MB

// LimitRequestBody runs on every ordinary (non-websocket) request. G7: there
// was no limit at all before this - a single request, malicious or just
// unusually large, could make the server read and buffer an unbounded
// amount of data. A request over the limit fails with a clear error the
// moment a handler tries to read past it, instead of succeeding silently.
func LimitRequestBody(w http.ResponseWriter, r *http.Request, next http.HandlerFunc) {
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)
	next(w, r)
}
