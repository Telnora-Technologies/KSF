package usecase

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	"github.com/ksf-service/utils/mailer"
	"github.com/stretchr/testify/require"
)

type nowCall struct {
	to            []string
	subject, body string
}

// fakeNow stands in for the mail server. err is what it answers.
type fakeNow struct {
	mu    sync.Mutex
	calls []nowCall
	err   error
}

func (f *fakeNow) SendNow(_ context.Context, to []string, subject, body string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, nowCall{to, subject, body})
	return f.err
}

func testEmailWorld(t *testing.T, f *fakeNow) seatWorldT {
	w := newSeatT(t)
	w.seatTwo(t)
	w.a, w.b = holder(t, w.db, "alice"), holder(t, w.db, "bob")
	require.NoError(t, w.db.AutoMigrate(&notificationsModel.Notification{}))
	w.mail.sent = nil // forget the seat-code alerts made while setting up
	t.Cleanup(SetTestEmailSenderForTest(f))
	return w
}

func TestTestEmail_SentToBothAddressesWithOnlyThePlainText(t *testing.T) {
	f := &fakeNow{}
	w := testEmailWorld(t, f)
	v, err := SendTestEmail(w.a)
	require.NoError(t, err)
	require.Equal(t, TestEmailSent, v.Result)
	require.Equal(t, "Test email sent to 2 addresses. Check the inbox and the spam folder.", v.Message)
	require.Equal(t, 200, v.StatusCode())
	require.Equal(t, []string{"o***@example.org", "o***@example.org"}, v.Addresses)
	require.Len(t, f.calls, 1)
	require.Equal(t, []string{"owner1@example.org", "owner2@example.org"}, f.calls[0].to)
	require.Equal(t, "KSF Finance: test message", f.calls[0].subject)
	require.True(t, strings.HasPrefix(f.calls[0].body, "This is a test from the KSF Finance seat screen. If you can read this, Finance alerts by email work. Sent for alice at "))
	require.True(t, strings.HasSuffix(f.calls[0].body, " WAT. Nothing has changed and no money is involved."))
	require.NotRegexp(t, `[0-9]{3,}[.,]?[0-9]*\s*(naira|NGN|₦)`, f.calls[0].body)
	require.Empty(t, w.mail.sent)
}

func TestTestEmail_NotConfigured(t *testing.T) {
	f := &fakeNow{err: &mailer.SendError{Kind: mailer.KindNotConfigured}}
	w := testEmailWorld(t, f)
	v, err := SendTestEmail(w.a)
	require.NoError(t, err)
	require.Equal(t, TestEmailNotConfigured, v.Result)
	require.Equal(t, "Email is not set up on the server yet.", v.Message)
	require.Equal(t, 503, v.StatusCode())

	// No alert address at all: nothing is sent.
	t.Setenv("FINANCE_ALERT_EMAIL", "")
	f.calls = nil
	v, _ = SendTestEmail(w.b)
	require.Equal(t, TestEmailNotConfigured, v.Result)
	require.Empty(t, f.calls)
}

func TestTestEmail_ErrorsAreMappedAndNeverLeakSecrets(t *testing.T) {
	secretText := "535 5.7.8 Username and Password not accepted smtp.gmail.com hunter2-app-password"
	cases := []struct {
		err    error
		result string
		msg    string
		status int
	}{
		{&mailer.SendError{Kind: mailer.KindBadLogin}, TestEmailBadLogin, "The mail server refused the sign-in. Check the Gmail address and the app password on the server.", 502},
		{&mailer.SendError{Kind: mailer.KindCannotConnect}, TestEmailCannotConnect, "The server could not reach the mail server.", 502},
		{&mailer.SendError{Kind: mailer.KindRejected}, TestEmailRejected, "The mail server did not accept the message.", 502},
		{errors.New(secretText), TestEmailFailed, "The test email could not be sent. Please try again later.", 500},
	}
	for _, c := range cases {
		f := &fakeNow{err: c.err}
		w := testEmailWorld(t, f)
		v, err := SendTestEmail(w.a)
		require.NoError(t, err)
		require.Equal(t, c.result, v.Result)
		require.Equal(t, c.msg, v.Message)
		require.Equal(t, c.status, v.StatusCode())
		all := v.Message + strings.Join(v.Addresses, " ")
		for _, bad := range []string{"hunter2", "gmail.com", "535", "password not accepted", "owner1@"} {
			require.NotContains(t, strings.ToLower(all), strings.ToLower(bad))
		}
	}
}

func TestTestEmail_RealMailerErrorsCarryOnlyAFixedKind(t *testing.T) {
	t.Setenv("SMTP_HOST", "127.0.0.1")
	t.Setenv("SMTP_PORT", "1") // nothing listens here
	t.Setenv("SMTP_USER", "me@gmail.com")
	t.Setenv("SMTP_PASSWORD", "hunter2-app-password")
	t.Setenv("SMTP_FROM", "me@gmail.com")
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	err := mailer.DefaultNow().SendNow(ctx, []string{"a@example.org"}, "s", "b")
	require.Error(t, err)
	require.Equal(t, mailer.KindCannotConnect, mailer.KindOf(err))
	require.NotContains(t, err.Error(), "hunter2")
	require.NotContains(t, err.Error(), "127.0.0.1")
	require.NotContains(t, err.Error(), "gmail")
}

func TestTestEmail_FourthInAnHourIsRefusedAndOthersAreNotAffected(t *testing.T) {
	f := &fakeNow{}
	w := testEmailWorld(t, f)
	for i := 0; i < 3; i++ {
		v, _ := SendTestEmail(w.a)
		require.Equal(t, TestEmailSent, v.Result)
	}
	v, err := SendTestEmail(w.a)
	require.NoError(t, err)
	require.Equal(t, TestEmailTooOften, v.Result)
	require.Equal(t, "You already sent a test a moment ago. Try again in a few minutes.", v.Message)
	require.Equal(t, 429, v.StatusCode())
	require.Len(t, f.calls, 3, "the refused try sends nothing")
	// The other holder has their own allowance.
	v, _ = SendTestEmail(w.b)
	require.Equal(t, TestEmailSent, v.Result)
	require.Len(t, f.calls, 4)
}

func TestTestEmail_OnlyHoldersAndNoOneElseIsToldAndAuditLine(t *testing.T) {
	f := &fakeNow{}
	w := testEmailWorld(t, f)
	_, err := SendTestEmail(w.admin)
	require.ErrorIs(t, err, ErrNotFinance)
	_, err = SendTestEmail(w.c)
	require.ErrorIs(t, err, ErrNotFinance)
	require.Empty(t, f.calls)
	require.False(t, auditHas(w.db, "test_email"))

	_, err = SendTestEmail(w.a)
	require.NoError(t, err)
	var lines []model.Audit
	w.db.Where("action = ?", "test_email").Find(&lines)
	require.Len(t, lines, 1)
	require.Equal(t, w.a.ID, lines[0].UserID)
	require.Equal(t, "Test email: sent (2 addresses).", lines[0].Details)
	require.NotContains(t, lines[0].Details, "example.org")

	var n int64
	w.db.Model(&notificationsModel.Notification{}).Count(&n)
	require.EqualValues(t, 0, n, "no holder is notified in the app")
	require.Empty(t, w.mail.sent, "no seat alert email either")
}
