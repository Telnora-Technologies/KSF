package usecase

// The protected Finance seat: "Send a test email". The owner's alert emails go out silently in the background, so
// a holder could not tell whether the Gmail settings on the server work. This sends ONE plain test message at once
// and says in plain words what happened. The message holds no amounts, no document names and no other data. The
// mail password, the mail host and the mail server's own wording are never returned and never logged.

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/mailer"
	"github.com/ksf-service/utils/ratelimit"
)

// The stable result codes of the test email.
const (
	TestEmailSent          = "sent"
	TestEmailNotConfigured = "not_configured"
	TestEmailBadLogin      = "bad_login"
	TestEmailCannotConnect = "cannot_connect"
	TestEmailRejected      = "rejected"
	TestEmailTooOften      = "too_often"
	TestEmailFailed        = "failed"
)

const (
	testEmailSubject = "KSF Finance: test message"
	testEmailTimeout = 15 * time.Second
	testEmailMax     = 3 // tests per holder
)

var (
	testEmailWindow  = time.Hour
	testEmailLimiter = ratelimit.New(testEmailMax, testEmailWindow)
	// testEmailSender sends the test at once. Tests replace it with a fake.
	testEmailSender mailer.NowSender
)

func nowSender() mailer.NowSender {
	if testEmailSender != nil {
		return testEmailSender
	}
	return mailer.DefaultNow()
}

// SetTestEmailSenderForTest swaps the synchronous sender and clears the limiter. It returns the undo function.
func SetTestEmailSenderForTest(s mailer.NowSender) func() {
	prev := testEmailSender
	testEmailSender = s
	testEmailLimiter.Reset()
	return func() { testEmailSender = prev; testEmailLimiter.Reset() }
}

// TestEmailView is what the screen gets back. Result is one of the stable codes above.
type TestEmailView struct {
	Result    string   `json:"result"`
	Message   string   `json:"message"`
	Addresses []string `json:"addresses"` // hidden in part, for example k***@gmail.com
}

// StatusCode is the HTTP status that goes with a result.
func (v TestEmailView) StatusCode() int {
	switch v.Result {
	case TestEmailSent:
		return http.StatusOK
	case TestEmailTooOften:
		return http.StatusTooManyRequests
	case TestEmailNotConfigured:
		return http.StatusServiceUnavailable
	case TestEmailBadLogin, TestEmailCannotConnect, TestEmailRejected:
		return http.StatusBadGateway
	}
	return http.StatusInternalServerError
}

func addrWord(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

// SendTestEmail sends the test message to every address in FINANCE_ALERT_EMAIL. Holders only. It writes one line in
// Finance's own trail and tells nobody else.
func SendTestEmail(actor userModel.Users) (TestEmailView, error) {
	if err := requireFinance(actor); err != nil {
		return TestEmailView{}, err
	}
	to := alertEmails()
	masked := make([]string, 0, len(to))
	for _, a := range to {
		masked = append(masked, mailer.MaskAddress(a))
	}
	finish := func(code, msg string) (TestEmailView, error) {
		audit(nil, actor, "test_email", fmt.Sprintf("Test email: %s (%d %s).", code, len(to), addrWord(len(to), "address", "addresses")))
		return TestEmailView{Result: code, Message: msg, Addresses: masked}, nil
	}
	if !testEmailLimiter.Allow(fmt.Sprintf("u%d", actor.ID)) {
		// A refused try is not a test, so it is not written in the trail.
		return TestEmailView{Result: TestEmailTooOften, Message: "You already sent a test a moment ago. Try again in a few minutes.", Addresses: []string{}}, nil
	}
	if len(to) == 0 {
		return finish(TestEmailNotConfigured, "Email is not set up on the server yet.")
	}
	name := strings.TrimSpace(actor.Firstname)
	if name == "" {
		name = personName(actor)
	}
	body := fmt.Sprintf("This is a test from the KSF Finance seat screen. If you can read this, Finance alerts by email work. Sent for %s at %s. Nothing has changed and no money is involved.",
		name, now().In(wat).Format("2 Jan 2006, 15:04")+" WAT")
	ctx, cancel := context.WithTimeout(context.Background(), testEmailTimeout)
	defer cancel()
	err := nowSender().SendNow(ctx, to, testEmailSubject, body)
	if err == nil {
		return finish(TestEmailSent, fmt.Sprintf("Test email sent to %d %s. Check the inbox and the spam folder.", len(to), addrWord(len(to), "address", "addresses")))
	}
	kind := mailer.KindOf(err)
	log.Println("finance seat test email did not go out:", kind) // the kind only: never the server's text
	switch kind {
	case mailer.KindNotConfigured:
		return finish(TestEmailNotConfigured, "Email is not set up on the server yet.")
	case mailer.KindBadLogin:
		return finish(TestEmailBadLogin, "The mail server refused the sign-in. Check the Gmail address and the app password on the server.")
	case mailer.KindCannotConnect:
		return finish(TestEmailCannotConnect, "The server could not reach the mail server.")
	case mailer.KindRejected:
		return finish(TestEmailRejected, "The mail server did not accept the message.")
	}
	return finish(TestEmailFailed, "The test email could not be sent. Please try again later.")
}
