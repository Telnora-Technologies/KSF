package middleware

import (
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/urfave/negroni"
)

// publicPrefix is where addresses that need no sign-in live. The last part of such an address can be a private
// link secret, so it must never reach a log or a trace.
const publicPrefix = "/api/v1/public/"

// ScrubPath returns the address to write in logs and traces. Under /api/v1/public/<name>/ everything after the
// name is replaced by [hidden]; every other address is returned as it is.
func ScrubPath(path string) string {
	if !strings.HasPrefix(path, publicPrefix) {
		return path
	}
	rest := strings.TrimPrefix(path, publicPrefix)
	name := rest
	if i := strings.Index(rest, "/"); i >= 0 {
		name = rest[:i]
		return publicPrefix + name + "/[hidden]"
	}
	return publicPrefix + name
}

// AccessLogger writes one line per request, like negroni's own logger, but with the address scrubbed (see
// ScrubPath). It replaces negroni.Classic's logger, which wrote the full address.
type AccessLogger struct {
	out interface{ Println(v ...interface{}) }
}

// NewAccessLogger logs to standard output, the way negroni did.
func NewAccessLogger() *AccessLogger {
	return &AccessLogger{out: log.New(os.Stdout, "[negroni] ", 0)}
}

func (l *AccessLogger) ServeHTTP(rw http.ResponseWriter, r *http.Request, next http.HandlerFunc) {
	start := time.Now()
	next(rw, r)
	status := 0
	if res, ok := rw.(negroni.ResponseWriter); ok {
		status = res.Status()
	}
	l.out.Println(l.line(start, status, time.Since(start), r.Host, r.Method, r.URL.Path))
}

func (l *AccessLogger) line(start time.Time, status int, took time.Duration, host, method, path string) string {
	return start.Format(time.RFC3339) + " | " + itoa(status) + " | \t " + took.String() + " | " + host + " | " + method + " " + ScrubPath(path)
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [12]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}
