// Package mailer sends a plain-text email. It exists for one purpose: private alerts to the owner outside the app
// (the protected Finance seat). It uses only the standard library (net/smtp) and is switched off, with one log
// line, when it is not configured. It never blocks the caller: Send is meant to be called from a goroutine.
package mailer

import (
	"fmt"
	"log"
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
	msg := "From: " + clean(s.c.From) + "\r\n" +
		"To: " + strings.Join(rcpt, ", ") + "\r\n" +
		"Subject: " + clean(subject) + "\r\n" +
		"Date: " + time.Now().UTC().Format(time.RFC1123Z) + "\r\n" +
		"MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" +
		strings.ReplaceAll(strings.ReplaceAll(body, "\r\n", "\n"), "\n", "\r\n") + "\r\n"
	var auth smtp.Auth
	if s.c.User != "" {
		auth = smtp.PlainAuth("", s.c.User, s.c.Password, s.c.Host)
	}
	if err := smtp.SendMail(s.c.Host+":"+s.c.Port, auth, clean(s.c.From), rcpt, []byte(msg)); err != nil {
		return fmt.Errorf("mailer: could not send the email: %w", err)
	}
	return nil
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
