package api

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/gorilla/mux"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func userWith(names ...userModel.Role) userModel.Users {
	u := userModel.Users{}
	for _, n := range names {
		u.Roles = append(u.Roles, userModel.UserRoles{Role: &userModel.Roles{Name: n}})
	}
	return u
}

var idPattern = regexp.MustCompile(`\{[a-z_]+:\[0-9\]\+\}`)

// Owner decision 2026-10-15: M&E gets the plain 403 on every transport route.
func TestTransportRoutes_RefuseMonitoringEvaluation(t *testing.T) {
	root := mux.NewRouter()
	Router(root)

	type route struct{ method, path string }
	var routes []route
	require.NoError(t, root.Walk(func(rt *mux.Route, _ *mux.Router, _ []*mux.Route) error {
		tpl, err := rt.GetPathTemplate()
		if err != nil || !strings.HasPrefix(tpl, "/api/v1/transport") {
			return nil
		}
		methods, err := rt.GetMethods()
		if err != nil {
			return nil // a path prefix, not a real endpoint
		}
		for _, m := range methods {
			routes = append(routes, route{m, idPattern.ReplaceAllString(tpl, "1")})
		}
		return nil
	}))
	require.Greater(t, len(routes), 40, "expected to find the transport routes")

	// The REAL routes, with a fake sign-in step that attaches an M&E-only account. If the wall is taken out of the
	// router (baseRoute.Use(refuseMonitoringMiddleware)), the request falls through to the handlers and this fails.
	meOnly := userWith(userModel.ROLE_MONITORING)
	served := mux.NewRouter()
	registerRoutes(served, func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			next.ServeHTTP(w, req.WithLoggedInUserForTest(r, meOnly))
		})
	})
	for _, rt := range routes {
		w := httptest.NewRecorder()
		served.ServeHTTP(w, httptest.NewRequest(rt.method, rt.path, nil))
		assert.Equal(t, http.StatusForbidden, w.Code, "%s %s as M&E", rt.method, rt.path)
		assert.Contains(t, w.Body.String(), "Unauthorized - Transport staff access required", "%s %s as M&E", rt.method, rt.path)
	}
}

// The wall itself, for each kind of account.
func TestRefuseMonitoringMiddleware_EachKindOfAccount(t *testing.T) {
	reached := false
	wall := refuseMonitoringMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reached = true
		w.WriteHeader(http.StatusOK)
	}))
	for name, tc := range map[string]struct {
		user userModel.Users
		want int
	}{
		"M&E":         {userWith(userModel.ROLE_MONITORING), http.StatusForbidden},
		"Admin":       {userWith(userModel.ROLE_ADMIN), http.StatusOK},
		"Lead":        {userWith(userModel.ROLE_TRANSPORT_LEAD), http.StatusOK},
		"Dispatcher":  {userWith(userModel.ROLE_TRANSPORT_DISPATCHER), http.StatusOK},
		"Coordinator": {userWith(userModel.ROLE_TRANSPORT_COORDINATOR), http.StatusOK},
		"Conductor":   {userWith(userModel.ROLE_TRANSPORT_CONDUCTOR), http.StatusOK},
		"M&E + Lead":  {userWith(userModel.ROLE_MONITORING, userModel.ROLE_TRANSPORT_LEAD), http.StatusOK},
		"M&E + Admin": {userWith(userModel.ROLE_MONITORING, userModel.ROLE_ADMIN), http.StatusOK},
	} {
		reached = false
		r := req.WithLoggedInUserForTest(httptest.NewRequest("GET", "/api/v1/transport/x", nil), tc.user)
		w := httptest.NewRecorder()
		wall.ServeHTTP(w, r)
		assert.Equal(t, tc.want, w.Code, name)
		assert.Equal(t, tc.want == http.StatusOK, reached, name)
	}
}

func TestTransportViewer_RefusesMonitoringEvaluation(t *testing.T) {
	h := AuthMiddlewareTransportViewer(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	for name, tc := range map[string]struct {
		user userModel.Users
		want int
	}{
		"M&E":         {userWith(userModel.ROLE_MONITORING), http.StatusForbidden},
		"Admin":       {userWith(userModel.ROLE_ADMIN), http.StatusOK},
		"Lead":        {userWith(userModel.ROLE_TRANSPORT_LEAD), http.StatusOK},
		"Dispatcher":  {userWith(userModel.ROLE_TRANSPORT_DISPATCHER), http.StatusOK},
		"Coordinator": {userWith(userModel.ROLE_TRANSPORT_COORDINATOR), http.StatusOK},
	} {
		w := httptest.NewRecorder()
		h(w, req.WithLoggedInUserForTest(httptest.NewRequest("GET", "/x", nil), tc.user))
		assert.Equal(t, tc.want, w.Code, name)
	}
}
