package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestOriginAllowedRules(t *testing.T) {
	t.Setenv("ENVIRONMENT", "production")
	t.Setenv("CORS_ALLOWED_ORIGINS", "https://admin.example.org/, https://other.example.org")

	for _, ok := range []string{
		"https://koinoniaspecialforces.site",
		"https://www.koinoniaspecialforces.site",
		"https://KOINONIASPECIALFORCES.site",
		"https://admin.example.org", // from the setting (trailing slash tolerated)
		"https://other.example.org",
	} {
		if !originAllowed(ok) {
			t.Errorf("%q should be allowed", ok)
		}
	}
	for _, bad := range []string{
		"", "*", "null",
		"https://evil.example.com",
		"https://koinoniaspecialforces.site.evil.com",
		"http://koinoniaspecialforces.site", // wrong scheme
		"http://localhost:3000",             // local pages are not allowed in production
		"http://127.0.0.1:8081",
	} {
		if originAllowed(bad) {
			t.Errorf("%q must NOT be allowed in production", bad)
		}
	}
}

func TestLocalPagesAllowedOnlyOutsideProduction(t *testing.T) {
	t.Setenv("ENVIRONMENT", "development")
	t.Setenv("CORS_ALLOWED_ORIGINS", "")
	for _, ok := range []string{"http://localhost:3000", "http://localhost:8081", "http://127.0.0.1:5173"} {
		if !originAllowed(ok) {
			t.Errorf("%q should be allowed in development", ok)
		}
	}
	for _, bad := range []string{"https://evil.example.com", "http://localhost.evil.com", "http://evil.com/localhost"} {
		if originAllowed(bad) {
			t.Errorf("%q must not be allowed", bad)
		}
	}
}

// A wildcard in the setting must not open the door.
func TestWildcardInSettingIsIgnored(t *testing.T) {
	t.Setenv("ENVIRONMENT", "production")
	t.Setenv("CORS_ALLOWED_ORIGINS", "*")
	if originAllowed("https://evil.example.com") || originAllowed("*") {
		t.Error("a wildcard in CORS_ALLOWED_ORIGINS opened the API to every site")
	}
}

func TestCorsResponses(t *testing.T) {
	t.Setenv("ENVIRONMENT", "production")
	t.Setenv("CORS_ALLOWED_ORIGINS", "")
	handler := Cors().Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) }))

	call := func(origin string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodOptions, "/api/v1/anything", nil)
		r.Header.Set("Origin", origin)
		r.Header.Set("Access-Control-Request-Method", "GET")
		r.Header.Set("Access-Control-Request-Headers", "authorization")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}

	good := call("https://koinoniaspecialforces.site")
	if got := good.Header().Get("Access-Control-Allow-Origin"); got != "https://koinoniaspecialforces.site" {
		t.Errorf("allowed site: Allow-Origin = %q", got)
	}
	if good.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Error("credentials must not be allowed")
	}

	bad := call("https://evil.example.com")
	if got := bad.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Errorf("a stranger's site was given permission: %q", got)
	}
	if bad.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Error("credentials must not be allowed")
	}
}
