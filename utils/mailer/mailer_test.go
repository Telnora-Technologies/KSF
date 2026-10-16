package mailer

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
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

// fakeSMTP is a tiny mail server on this computer: it answers like a real one and says "no" where told to.
func fakeSMTP(t *testing.T, authCode, rcptCode string) (host, port string, got *string) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(func() { ln.Close() })
	var data string
	got = &data
	go func() {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		r := bufio.NewReader(c)
		fmt.Fprint(c, "220 fake ready\r\n")
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			u := strings.ToUpper(strings.TrimSpace(line))
			switch {
			case strings.HasPrefix(u, "EHLO"):
				fmt.Fprint(c, "250-fake\r\n250 AUTH PLAIN\r\n")
			case strings.HasPrefix(u, "AUTH"):
				fmt.Fprint(c, authCode+" auth reply with secret-words\r\n")
			case strings.HasPrefix(u, "MAIL"):
				fmt.Fprint(c, "250 ok\r\n")
			case strings.HasPrefix(u, "RCPT"):
				fmt.Fprint(c, rcptCode+" rcpt reply\r\n")
			case u == "DATA":
				fmt.Fprint(c, "354 go\r\n")
				var b strings.Builder
				for {
					l, _ := r.ReadString('\n')
					if l == ".\r\n" {
						break
					}
					b.WriteString(l)
				}
				data = b.String()
				fmt.Fprint(c, "250 queued\r\n")
			case strings.HasPrefix(u, "QUIT"):
				fmt.Fprint(c, "221 bye\r\n")
				return
			default:
				fmt.Fprint(c, "250 ok\r\n")
			}
		}
	}()
	h, p, _ := net.SplitHostPort(ln.Addr().String())
	return h, p, &data
}

func setSMTP(t *testing.T, host, port string) {
	t.Setenv("SMTP_HOST", host)
	t.Setenv("SMTP_PORT", port)
	t.Setenv("SMTP_USER", "me@example.org")
	t.Setenv("SMTP_PASSWORD", "top-secret-pw")
	t.Setenv("SMTP_FROM", "me@example.org")
}

func TestSendNow_SuccessBadLoginRejectedAndConnectFailure(t *testing.T) {
	ctx := context.Background()
	h, p, got := fakeSMTP(t, "235", "250")
	setSMTP(t, h, p)
	require.NoError(t, DefaultNow().SendNow(ctx, []string{"a@x.org"}, "Subject here", "Hello\nthere"))
	require.Contains(t, *got, "Hello\r\nthere")

	h, p, _ = fakeSMTP(t, "535", "250")
	setSMTP(t, h, p)
	err := DefaultNow().SendNow(ctx, []string{"a@x.org"}, "s", "b")
	require.Equal(t, KindBadLogin, KindOf(err))
	for _, bad := range []string{"secret-words", "top-secret-pw", "me@example.org", h} {
		require.NotContains(t, err.Error(), bad)
	}

	h, p, _ = fakeSMTP(t, "235", "550")
	setSMTP(t, h, p)
	require.Equal(t, KindRejected, KindOf(DefaultNow().SendNow(ctx, []string{"a@x.org"}, "s", "b")))

	ln, _ := net.Listen("tcp", "127.0.0.1:0")
	_, p, _ = net.SplitHostPort(ln.Addr().String())
	ln.Close()
	setSMTP(t, "127.0.0.1", p)
	require.Equal(t, KindCannotConnect, KindOf(DefaultNow().SendNow(ctx, []string{"a@x.org"}, "s", "b")))
}

func TestSendNow_NotConfiguredAndMask(t *testing.T) {
	t.Setenv("SMTP_HOST", "")
	t.Setenv("SMTP_FROM", "")
	t.Setenv("SMTP_USER", "")
	require.Equal(t, KindNotConfigured, KindOf(DefaultNow().SendNow(context.Background(), []string{"a@x.org"}, "s", "b")))
	require.Equal(t, "k***@gmail.com", MaskAddress("kemi@gmail.com"))
	require.Equal(t, "***", MaskAddress("nonsense"))
	require.Equal(t, KindFailed, KindOf(errors.New("x")))
}
