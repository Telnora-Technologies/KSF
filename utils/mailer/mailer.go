// Package mailer sends a plain-text email. It exists for one purpose: private alerts to the owner outside the app
// (the protected Finance seat). It uses only the standard library (net/smtp) and is switched off, with one log
// line, when it is not configured. It never blocks the caller: Send is meant to be called from a goroutine.
package mailer

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log"
	"net"
	"net/smtp"
	"os"
	"strings"
	"time"
)

// Sender sends one email. Tests replace it with a fake.
type Sender interface {
	Send(to []string, subject, body string) error
}

// Config is read from the environment: SMTP_HOST, SMTP_PORT (default 587), SMTP_USER, SMTP_PASSWORD, SMTP_FROM.
type Config struct {
	Host, Port, User, Password, From string
}

// FromEnv reads the settings. Configured says whether there is enough to send (host and from address).
func FromEnv() Config {
	c := Config{
		Host:     strings.TrimSpace(os.Getenv("SMTP_HOST")),
		Port:     strings.TrimSpace(os.Getenv("SMTP_PORT")),
		User:     strings.TrimSpace(os.Getenv("SMTP_USER")),
		Password: os.Getenv("SMTP_PASSWORD"),
		From:     strings.TrimSpace(os.Getenv("SMTP_FROM")),
	}
	if c.Port == "" {
		c.Port = "587"
	}
	if c.From == "" {
		c.From = c.User
	}
	return c
}

// Configured says whether email can be sent at all.
func (c Config) Configured() bool { return c.Host != "" && c.From != "" }

type smtpSender struct{ c Config }

// New returns the real sender for a configuration.
func New(c Config) Sender { return smtpSender{c: c} }

// Default reads the environment each time, so a server restarted with new settings needs no code change.
func Default() Sender { return New(FromEnv()) }

// clean removes line breaks so a value can never add a header of its own.
func clean(s string) string {
	return strings.NewReplacer("\r", " ", "\n", " ").Replace(strings.TrimSpace(s))
}

func (s smtpSender) Send(to []string, subject, body string) error {
	if !s.c.Configured() {
		log.Println("mailer: email is not configured (SMTP_HOST / SMTP_FROM); the alert was not emailed")
		return nil
	}
	var rcpt []string
	for _, t := range to {
		if t = clean(t); t != "" {
			rcpt = append(rcpt, t)
		}
	}
	if len(rcpt) == 0 {
		return nil
	}
	msg := s.buildMessage(rcpt, subject, body)
	var auth smtp.Auth
	if s.c.User != "" {
		auth = smtp.PlainAuth("", s.c.User, s.c.Password, s.c.Host)
	}
	if err := smtp.SendMail(s.c.Host+":"+s.c.Port, auth, clean(s.c.From), rcpt, []byte(msg)); err != nil {
		return fmt.Errorf("mailer: could not send the email: %w", err)
	}
	return nil
}

// ---------------------------------------------------------------- the synchronous send (the "test email")

// Kind says, in a few stable words, why a synchronous send failed. It never carries the server's own text.
type Kind string

const (
	KindNotConfigured Kind = "not_configured"
	KindBadLogin      Kind = "bad_login"
	KindCannotConnect Kind = "cannot_connect"
	KindRejected      Kind = "rejected"
	KindFailed        Kind = "failed"
)

// SendError is the typed error of SendNow. Its text is fixed per kind: the mail server's wording, the host, the user
// and the password are never put in it, so it is safe to log.
type SendError struct{ Kind Kind }

func (e *SendError) Error() string {
	return "mailer: could not send the email (" + string(e.Kind) + ")"
}

// KindOf returns the kind of a SendNow error (KindFailed for anything else).
func KindOf(err error) Kind {
	var se *SendError
	if errors.As(err, &se) {
		return se.Kind
	}
	return KindFailed
}

// NowSender sends one email and WAITS for the answer. Tests replace it with a fake.
type NowSender interface {
	SendNow(ctx context.Context, to []string, subject, body string) error
}

// DefaultNow reads the environment each time.
func DefaultNow() NowSender { return smtpSender{c: FromEnv()} }

func (s smtpSender) buildMessage(rcpt []string, subject, body string) string {
	return "From: " + clean(s.c.From) + "\r\n" +
		"To: " + strings.Join(rcpt, ", ") + "\r\n" +
		"Subject: " + clean(subject) + "\r\n" +
		"Date: " + time.Now().UTC().Format(time.RFC1123Z) + "\r\n" +
		"MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" +
		strings.ReplaceAll(strings.ReplaceAll(body, "\r\n", "\n"), "\n", "\r\n") + "\r\n"
}

// SendNow sends synchronously, step by step, so a failure can be named: connecting, signing in, or the message
// being refused. The deadline of ctx (or 15 seconds when it has none) covers the whole conversation. Port 465 uses
// an encrypted connection from the start; other ports use STARTTLS when the server offers it. Every error is a
// *SendError with a fixed kind; nothing from the server is kept.
func (s smtpSender) SendNow(ctx context.Context, to []string, subject, body string) error {
	if !s.c.Configured() {
		return &SendError{KindNotConfigured}
	}
	var rcpt []string
	for _, t := range to {
		if t = clean(t); t != "" {
			rcpt = append(rcpt, t)
		}
	}
	if len(rcpt) == 0 {
		return &SendError{KindNotConfigured}
	}
	if _, ok := ctx.Deadline(); !ok {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, 15*time.Second)
		defer cancel()
	}
	d := net.Dialer{}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(s.c.Host, s.c.Port))
	if err != nil {
		return &SendError{KindCannotConnect}
	}
	if dl, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(dl)
	}
	tlsCfg := &tls.Config{ServerName: s.c.Host, MinVersion: tls.VersionTLS12}
	if s.c.Port == "465" {
		conn = tls.Client(conn, tlsCfg)
	}
	c, err := smtp.NewClient(conn, s.c.Host)
	if err != nil {
		_ = conn.Close()
		return &SendError{KindCannotConnect}
	}
	defer c.Close()
	if err := c.Hello("localhost"); err != nil {
		return &SendError{KindCannotConnect}
	}
	if ok, _ := c.Extension("STARTTLS"); ok && s.c.Port != "465" {
		if err := c.StartTLS(tlsCfg); err != nil {
			return &SendError{KindCannotConnect}
		}
	}
	if s.c.User != "" {
		if err := c.Auth(smtp.PlainAuth("", s.c.User, s.c.Password, s.c.Host)); err != nil {
			if isTimeout(err) {
				return &SendError{KindCannotConnect}
			}
			return &SendError{KindBadLogin}
		}
	}
	if err := c.Mail(clean(s.c.From)); err != nil {
		return &SendError{KindRejected}
	}
	for _, r := range rcpt {
		if err := c.Rcpt(r); err != nil {
			return &SendError{KindRejected}
		}
	}
	w, err := c.Data()
	if err != nil {
		return &SendError{KindRejected}
	}
	if _, err := w.Write([]byte(s.buildMessage(rcpt, subject, body))); err != nil {
		return &SendError{KindFailed}
	}
	if err := w.Close(); err != nil {
		return &SendError{KindRejected}
	}
	_ = c.Quit()
	return nil
}

func isTimeout(err error) bool {
	var ne net.Error
	return errors.As(err, &ne) && ne.Timeout()
}

// MaskAddress hides most of an address for display: "kemi@gmail.com" becomes "k***@gmail.com".
func MaskAddress(a string) string {
	a = strings.TrimSpace(a)
	i := strings.LastIndex(a, "@")
	if i <= 0 {
		return "***"
	}
	return string([]rune(a)[:1]) + "***" + a[i:]
}

// Recipients splits a comma (or semicolon) list such as FINANCE_ALERT_EMAIL.
func Recipients(list string) []string {
	var out []string
	for _, p := range strings.FieldsFunc(list, func(r rune) bool { return r == ',' || r == ';' || r == ' ' }) {
		if p = strings.TrimSpace(p); strings.Contains(p, "@") {
			out = append(out, p)
		}
	}
	return out
}
