package usecase

// "Send me a test morning summary": the Admin asks for the morning notification to be sent to THEMSELVES now, to see what
// the real one looks like. It uses the same summary and the same notification as the real one, it reaches only the Admin who
// asked, and it does not use up the day's real send.

import (
	"strings"

	findings "github.com/ksf-service/pkg/findings/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows,
		flowDef{
			ID: "adm-digest-test", Title: "Send me a test of the morning summary now",
			Keywords: []string{"send me the morning summary now", "test the morning notification", "send me a test summary", "try the morning summary"},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Send you, and only you, a test of the morning summary notification now.",
					"It looks exactly like the real one. The real one still goes out as usual: this does not use it up."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				r, err := findings.SendDigestTest(actor)
				if err != nil {
					return result{}, err
				}
				msgs := []string{"Done. I sent you a test of the morning summary. Look at your notifications."}
				if len(r.Lines) > 0 {
					msgs = append(msgs, "It says: "+strings.Join(r.Lines, " "))
				}
				return result{Messages: msgs}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var n int64
				db.Table("notifications").Where("user_id = ? AND type = ?", actor.ID, string(findings.NotifMorningSummary)).Count(&n)
				if n == 0 {
					return []string{"Problem: I cannot see the test notification in your notifications."}
				}
				return []string{"the test notification is in your notifications."}
			},
		},
	)
}
