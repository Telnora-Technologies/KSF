package middleware

import (
	"net/url"
	"os"
	"strings"

	"github.com/rs/cors"
	"github.com/unrolled/secure"
)

// allowedWebOrigins are the only websites (besides local development, see
// originAllowed) that a browser may call this API from. The phone app is not a
// browser and is not affected by CORS. Extra sites can be added without a code
// change with the CORS_ALLOWED_ORIGINS setting (comma separated, full origins
// such as https://admin.example.org).
var allowedWebOrigins = []string{
	"https://koinoniaspecialforces.site",
	"https://www.koinoniaspecialforces.site",
	"https://koinoniaspecialforces.vercel.app",
	"https://ksf-command.vercel.app",
	"https://koinonia-ksf.vercel.app",
}

// isProduction reports whether the server runs as the live service.
func isProduction() bool {
	return os.Getenv("ENVIRONMENT") == "production"
}

// isLocalOrigin is true for a page served from this computer (localhost,
// 127.0.0.1) on any port, e.g. the web admin during development.
func isLocalOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	host := u.Hostname()
	return host == "localhost" || host == "127.0.0.1"
}

// originAllowed decides whether a website may call the API from a browser.
// "*" is never accepted: only the organisation's own sites, any origin listed in
// CORS_ALLOWED_ORIGINS, and — outside production only — pages on this computer.
func originAllowed(origin string) bool {
	origin = strings.TrimRight(strings.TrimSpace(origin), "/")
	if origin == "" || origin == "*" {
		return false
	}
	for _, o := range allowedWebOrigins {
		if strings.EqualFold(origin, o) {
			return true
		}
	}
	for _, o := range strings.Split(os.Getenv("CORS_ALLOWED_ORIGINS"), ",") {
		o = strings.TrimRight(strings.TrimSpace(o), "/")
		if o != "" && o != "*" && strings.EqualFold(origin, o) {
			return true
		}
	}
	return !isProduction() && isLocalOrigin(origin)
}

// Cors middleware enables cors. Credentials (cookies) are not allowed: the app
// signs requests with an Authorization header, so cookies are never needed, and
// combining them with an open origin list is exactly what this replaces.
func Cors() *cors.Cors {
	c := cors.New(cors.Options{
		AllowOriginFunc: originAllowed,
		AllowedHeaders: []string{
			"Content-Type",
			"Authorization",
				// The role the person is acting as (see utils/http ActingRoleMiddleware). A browser asks the server
				// about every custom header first; without this line the website's calls would all be refused.
				"X-Acting-Role",
				// The Finance phone id (the protected Finance seat). The website sends it on every Finance call, so the
				// browser must be allowed to ask for it: deploy the server BEFORE the website.
				"X-Device-Id",
		},
		// Lets a browser app read the fresh sign-in pass the server sends back.
		ExposedHeaders: []string{SessionHeader},
		AllowedMethods: []string{
			"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH",
		},
	})
	return c
}

// secure the application
// G7: FrameDeny was explicitly off (this API serves no HTML frames anyone
// legitimate would ever need to embed), STSSeconds was never set - so
// STSIncludeSubdomains/STSPreload were modifiers on a Strict-Transport-
// Security header that the library never actually sent - and there was no
// Content-Security-Policy at all. This backend only ever serves JSON (the
// phone/web clients render everything themselves), so a maximally strict
// CSP costs nothing real.
func Secure() *secure.Secure {
	options := secure.Options{
		BrowserXssFilter:      true,
		ContentTypeNosniff:    true,
		FrameDeny:             true,
		SSLForceHost:          false,
		STSSeconds:            31536000, // 1 year
		STSIncludeSubdomains:  true,
		STSPreload:            true,
		ContentSecurityPolicy: "default-src 'none'",
		ReferrerPolicy:        "no-referrer",
	}

	if os.Getenv("ENVIRONMENT") != "production" {
		options.IsDevelopment = true
	}

	secureMiddleware := secure.New(options)

	return secureMiddleware
}
