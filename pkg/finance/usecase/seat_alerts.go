package usecase

// The protected Finance seat, part 1: private alerts. Every seat event writes a line in Finance's own trail
// (fin_audit) AND tells every holder in the app. The important ones are also emailed to the owner's private
// address (env FINANCE_ALERT_EMAIL), outside the app, so the Admin cannot hide them. Nothing here is ever visible
// to the Admin, and no text carries a money amount: only who, what and when.

import (
	"fmt"
	"log"
	"os"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/mailer"
	"github.com/ksf-service/utils/safego"
	"gorm.io/gorm"
)

// emailSender sends the owner alerts. Tests replace it with a fake and set emailSync so the send is not
// left running in the background.
var (
	emailSender mailer.Sender = mailer.Default()
	emailSync                 = false
)

// SetEmailSenderForTest swaps the email sender (and makes sending immediate). It returns a function that puts the
// real one back.
func SetEmailSenderForTest(s mailer.Sender) func() {
	prev, prevSync := emailSender, emailSync
	emailSender, emailSync = s, true
	return func() { emailSender, emailSync = prev, prevSync }
}

// AlertEmailList is the private owner address list (FINANCE_ALERT_EMAIL, comma separated).
func alertEmails() []string { return mailer.Recipients(os.Getenv("FINANCE_ALERT_EMAIL")) }

// emailAlert emails the owner. It never blocks the request and never fails it. Without FINANCE_ALERT_EMAIL (or
// without a mail server) it only writes one line in the server log.
func emailAlert(subject, text string) {
	to := alertEmails()
	if len(to) == 0 {
		log.Println("finance seat alert not emailed (FINANCE_ALERT_EMAIL is not set):", subject)
		return
	}
	body := text + "\n\nWhen: " + now().In(wat).Format("2 Jan 2006, 15:04") + " (Nigerian time)\n\n" +
		"This alert never contains money amounts. It is private to the Finance seat and the owner. Do not reply."
	send := func() {
		if err := emailSender.Send(to, "KSF Finance seat: "+subject, body); err != nil {
			log.Println("finance seat alert email failed:", err)
		}
	}
	if emailSync {
		send()
		return
	}
	safego.Run("finance seat email", send)
}

// alertSpec describes one alert.
type alertSpec struct {
	Action  string // the word in the Finance trail, at most 40 letters
	Text    string // one plain sentence, no money
	Subject string // email subject; empty = do not email
	Skip    uint   // a holder who is not told (for example the person it is about)
	Also    []uint // people who are told even if they no longer hold the seat
}

// auditAs writes a line in Finance's own trail for somebody who may not be a Finance holder (the Admin, for
// example). tx may be nil.
func auditAs(tx *gorm.DB, id uint, name, action, details string) {
	if tx == nil {
		tx = dbh()
	}
	tx.Create(&model.Audit{UserID: id, UserName: trim(name, 120), Action: trim(action, 40), Details: details})
}

// announce tells the holders in the app and, when asked, emails the owner. Call it AFTER the change has been
// saved.
func announce(db *gorm.DB, holdersBefore []holderRow, a alertSpec) {
	told := map[uint]bool{}
	for _, h := range holdersBefore {
		if h.ID != a.Skip && !told[h.ID] {
			told[h.ID] = true
			notifyUser(h.ID, "Finance seat", a.Text, "finance_seat", 0)
		}
	}
	for _, id := range a.Also {
		if id != 0 && id != a.Skip && !told[id] {
			told[id] = true
			notifyUser(id, "Finance seat", a.Text, "finance_seat", 0)
		}
	}
	if a.Subject != "" {
		emailAlert(a.Subject, a.Text)
	}
}

// seatAlert is audit + announce for events that change nothing in the database (a refused attempt, a reset).
func seatAlert(db *gorm.DB, actorID uint, actorName string, a alertSpec) {
	auditAs(db, actorID, actorName, a.Action, a.Text)
	announce(db, financeHolders(db), a)
}

// HandleSeatEvent is what the users module calls (through the hook) when something touches a protected seat.
func HandleSeatEvent(kind string, actor userModel.Users, target userModel.Users, detail string) {
	db := dbh()
	who, whom := personName(actor), personName(target)
	if actor.ID == 0 {
		who = "Someone"
	}
	switch kind {
	case userModel.SeatEventRefusedRemove:
		seatAlert(db, actor.ID, who, alertSpec{Action: "seat_refused_remove", Subject: "an attempt to take a seat was stopped",
			Text: fmt.Sprintf("%s tried to take the Finance role from %s. It was refused: only the holders can change the seat.", who, whom)})
	case userModel.SeatEventRefusedGrant:
		seatAlert(db, actor.ID, who, alertSpec{Action: "seat_refused_grant", Subject: "an attempt to seat someone was stopped",
			Text: fmt.Sprintf("%s tried to give the Finance role to %s without the holders' approval. It was refused.", who, whom)})
	case userModel.SeatEventRefusedBoth:
		seatAlert(db, actor.ID, who, alertSpec{Action: "seat_refused_both", Subject: "an attempt to join Admin and Finance was stopped",
			Text: fmt.Sprintf("%s tried to make %s both Admin and Finance. It was refused: one person cannot hold both.", who, whom)})
	case userModel.SeatEventRefusedDisable:
		seatAlert(db, actor.ID, who, alertSpec{Action: "seat_refused_disable", Subject: "an attempt to switch off a holder was stopped",
			Text: fmt.Sprintf("%s tried to suspend or switch off %s, who holds the Finance seat. It was refused.", who, whom)})
	case userModel.SeatEventRefusedDelete:
		seatAlert(db, actor.ID, who, alertSpec{Action: "seat_refused_delete", Subject: "an attempt to delete a holder was stopped",
			Text: fmt.Sprintf("%s tried to delete the account of %s, who holds the Finance seat. It was refused.", who, whom)})
	case userModel.SeatEventPasswordReset:
		seatAlert(db, actor.ID, who, alertSpec{Action: "seat_password_reset", Subject: "a holder's password was reset",
			Text: fmt.Sprintf("%s reset the password of %s, who holds the Finance seat. Finance only opens on %s's registered Finance phone; any other phone needs the seat code.", who, whom, whom)})
	case userModel.SeatEventPasswordChange:
		seatAlert(db, target.ID, whom, alertSpec{Action: "seat_password_changed", Skip: target.ID,
			Text: fmt.Sprintf("%s changed their password.", whom)})
	case userModel.SeatEventBootstrap:
		seatAlert(db, actor.ID, who, alertSpec{Action: "seat_first_holder", Subject: "the first holder was seated", Also: []uint{target.ID},
			Text: fmt.Sprintf("%s seated %s as the first Finance holder. %s must now choose a seat code.", who, whom, whom)})
	default:
		log.Println("finance seat: unknown event", kind)
	}
}
