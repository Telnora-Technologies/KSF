package mailer

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRecipientsSplitsAList(t *testing.T) {
	require.Equal(t, []string{"a@x.org", "b@y.org"}, Recipients(" a@x.org, b@y.org ;"))
	require.Empty(t, Recipients(""))
	require.Empty(t, Recipients("not-an-address"))
}

func TestNotConfiguredDoesNothingAndSucceeds(t *testing.T) {
	t.Setenv("SMTP_HOST", "")
	t.Setenv("SMTP_FROM", "")
	t.Setenv("SMTP_USER", "")
	require.False(t, FromEnv().Configured())
	require.NoError(t, Default().Send([]string{"a@x.org"}, "Hello", "Body"))
}

func TestConfiguredNeedsHostAndFrom(t *testing.T) {
	t.Setenv("SMTP_HOST", "smtp.example.org")
	t.Setenv("SMTP_USER", "alerts@example.org")
	t.Setenv("SMTP_FROM", "")
	c := FromEnv()
	require.True(t, c.Configured(), "the user doubles as the from address")
	require.Equal(t, "587", c.Port)
}

func TestHeaderValuesCannotInjectLines(t *testing.T) {
	require.NotContains(t, clean("a\r\nb"), "\n")
	require.NotContains(t, clean("a\r\nb"), "\r")
}
