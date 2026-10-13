package usecase

// "Send me a test": the Admin can ask for the morning summary to be sent to THEMSELVES at any hour, to see what the
// real one looks like. It uses the same summary and the same notification type as the real one, but it does not touch
// finding_digest_log (so it never uses up the day's real send) and it only ever reaches the Admin who asked.

import (
	"errors"
	"strings"
	"sync"
	"time"

	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

const digestTestGap = time.Minute

var (
	digestTestMu   sync.Mutex
	digestTestLast = map[uint]time.Time{}
)

// DigestTestResult is what the Admin is told after a test send.
type DigestTestResult struct {
	Sent  bool     `json:"sent"`
	Lines []string `json:"lines"`
}

// SendDigestTest builds the morning summary now and sends it as a notification to the calling Admin only. Admin
// only (checked here), once a minute per Admin, written to the audit trail.
func SendDigestTest(actor userModel.Users) (DigestTestResult, error) {
	if err := requireAdmin(actor); err != nil {
		return DigestTestResult{}, err
	}
	now := time.Now()
	digestTestMu.Lock()
	if last, ok := digestTestLast[actor.ID]; ok && now.Sub(last) < digestTestGap {
		digestTestMu.Unlock()
		return DigestTestResult{}, errors.New("wait a minute before asking again")
	}
	digestTestLast[actor.ID] = now
	digestTestMu.Unlock()

	forget := func() { // nothing was sent: let the Admin try again straight away
		digestTestMu.Lock()
		delete(digestTestLast, actor.ID)
		digestTestMu.Unlock()
	}
	db := dbh()
	sum, err := buildMorning(db, now)
	if err != nil {
		forget()
		return DigestTestResult{}, errors.New("could not build the morning summary")
	}
	title := trim("Good morning: "+headline(sum), 200)
	body := trim(strings.Join(sum.Lines, " "), 500)
	if _, err := notificationsUsecase.CreateNotification(actor.ID, NotifMorningSummary, title, body, "morning_summary", nil); err != nil {
		forget()
		return DigestTestResult{}, errors.New("could not send the test notification")
	}
	audit(actor, "sent themselves a test of the morning summary")
	return DigestTestResult{Sent: true, Lines: sum.Lines}, nil
}
