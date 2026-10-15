package api

import (
	"net/http"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func TestChecksAndDigestEndpointsAreAdminOnly(t *testing.T) {
	db := apiDB(t)
	member := apiUser(t, db, "Dan", userModel.ROLE_ACCESS_CONTROL)
	for _, c := range []struct{ method, path, body string }{
		{"GET", "/api/v1/findings/checks", ""},
		{"PUT", "/api/v1/findings/checks/op_stuck", `{"enabled":false}`},
		{"POST", "/api/v1/findings/checks/op_stuck/reset", ""},
		{"GET", "/api/v1/findings/morning", ""},
		{"GET", "/api/v1/findings/digest", ""},
		{"PUT", "/api/v1/findings/digest", `{"enabled":false}`},
		{"POST", "/api/v1/findings/digest/test", ""},
	} {
		code, env := call(t, member, c.method, c.path, c.body)
		require.Equal(t, http.StatusForbidden, code, c.method+" "+c.path)
		require.False(t, env.Success)
	}
}

func TestChecksEndpoints(t *testing.T) {
	db := apiDB(t)
	admin := apiUser(t, db, "Ada", userModel.ROLE_ADMIN)

	// "/checks" is the list of checks, not a finding whose id is "checks"
	code, env := call(t, admin, "GET", "/api/v1/findings/checks", "")
	require.Equal(t, http.StatusOK, code)
	require.True(t, env.Success)
	require.EqualValues(t, 12, env.Data["count"])
	checks := env.Data["checks"].([]interface{})
	require.Len(t, checks, 12)
	var inc map[string]interface{}
	for _, c := range checks {
		m := c.(map[string]interface{})
		for _, k := range []string{"kind", "title", "description", "params", "enabled", "values", "customised", "open_count"} {
			require.Contains(t, m, k)
		}
		require.Equal(t, true, m["enabled"])
		require.Equal(t, false, m["customised"])
		if m["kind"] == "incident_unassigned" {
			inc = m
		}
	}
	require.Equal(t, "Incident nobody has taken", inc["title"])
	ps := inc["params"].([]interface{})
	require.Len(t, ps, 3)
	p0 := ps[0].(map[string]interface{})
	require.Equal(t, "minutes_warning", p0["key"])
	require.Equal(t, "minutes", p0["unit"])
	require.EqualValues(t, 15, p0["default"])
	require.EqualValues(t, 1, p0["min"])
	require.EqualValues(t, 1440, p0["max"])
	require.NotEmpty(t, p0["label"])
	require.EqualValues(t, 15, inc["values"].(map[string]interface{})["minutes_warning"])

	// change a limit
	code, env = call(t, admin, "PUT", "/api/v1/findings/checks/incident_unassigned", `{"params":{"minutes_warning":20}}`)
	require.Equal(t, http.StatusOK, code)
	require.EqualValues(t, 20, env.Data["values"].(map[string]interface{})["minutes_warning"])
	require.EqualValues(t, 60, env.Data["values"].(map[string]interface{})["minutes_critical"])
	require.Equal(t, true, env.Data["customised"])
	require.Equal(t, true, env.Data["enabled"])

	// turn off
	code, env = call(t, admin, "PUT", "/api/v1/findings/checks/op_stuck", `{"enabled":false}`)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, false, env.Data["enabled"])

	// refused changes are 400 with a sentence
	for body, want := range map[string]string{
		`{"params":{"minutes_warning":0}}`:                        "must be between",
		`{"params":{"minutes_warning":90,"minutes_critical":30}}`: "urgent limit cannot be lower",
		`{"params":{"nope":1}}`:                                   "has no setting called",
		`{}`:                                                      "Nothing to change",
		`not json`:                                                "Invalid request body",
	} {
		code, env = call(t, admin, "PUT", "/api/v1/findings/checks/incident_unassigned", body)
		require.Equal(t, http.StatusBadRequest, code, body)
		require.False(t, env.Success)
		require.Contains(t, env.Message, want)
	}
	code, env = call(t, admin, "PUT", "/api/v1/findings/checks/no_such", `{"enabled":false}`)
	require.Equal(t, http.StatusBadRequest, code)
	require.Contains(t, env.Message, "I do not know")

	// reset
	code, env = call(t, admin, "POST", "/api/v1/findings/checks/incident_unassigned/reset", "")
	require.Equal(t, http.StatusOK, code)
	require.EqualValues(t, 15, env.Data["values"].(map[string]interface{})["minutes_warning"])
	require.Equal(t, false, env.Data["customised"])
	code, env = call(t, admin, "POST", "/api/v1/findings/checks/op_stuck/reset", "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, true, env.Data["enabled"])
	code, _ = call(t, admin, "POST", "/api/v1/findings/checks/nope/reset", "")
	require.Equal(t, http.StatusBadRequest, code)

	// the id routes still work
	code, env = call(t, admin, "GET", "/api/v1/findings/77", "")
	require.Equal(t, http.StatusBadRequest, code)
	require.Contains(t, env.Message, "not found")
}

func TestMorningAndDigestEndpoints(t *testing.T) {
	db := apiDB(t)
	admin := apiUser(t, db, "Ada", userModel.ROLE_ADMIN)

	code, env := call(t, admin, "GET", "/api/v1/findings/morning", "")
	require.Equal(t, http.StatusOK, code)
	require.True(t, env.Success)
	for _, k := range []string{"date", "greeting_time_of_day", "problems", "starting_today", "overdue", "yesterday", "lines"} {
		require.Contains(t, env.Data, k)
	}
	require.Contains(t, env.Data["lines"], "Nothing needs you today.")
	require.Equal(t, []interface{}{}, env.Data["starting_today"])

	code, env = call(t, admin, "GET", "/api/v1/findings/digest", "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, true, env.Data["enabled"])
	require.EqualValues(t, 7, env.Data["hour"])
	require.Equal(t, false, env.Data["sent_today"])

	code, env = call(t, admin, "PUT", "/api/v1/findings/digest", `{"enabled":false,"hour":9}`)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, false, env.Data["enabled"])
	require.EqualValues(t, 9, env.Data["hour"])

	for _, body := range []string{`{"hour":3}`, `{"hour":13}`, `{}`, `junk`} {
		code, env = call(t, admin, "PUT", "/api/v1/findings/digest", body)
		require.Equal(t, http.StatusBadRequest, code, body)
		require.False(t, env.Success)
	}
	code, env = call(t, admin, "GET", "/api/v1/findings/digest", "")
	require.Equal(t, false, env.Data["enabled"])
	require.EqualValues(t, 9, env.Data["hour"])
}
