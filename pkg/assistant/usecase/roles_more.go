package usecase

// More look-ups: who is on the premises (Access Control, Gideon, M&E), and two for the Admin: what
// people asked the Guide and the Assistant that they could not answer, and which check-ins were
// turned away (with who needs a phone reset). Read-only.

import (
	"fmt"
	"strings"
	"time"

	guideUsecase "github.com/ksf-service/pkg/guide/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows,
		flowDef{
			ID: "vip-on-site", Title: "VIPs on the premises", Who: canSeeVips,
			Keywords: []string{"vips on site", "vip on site", "who is on the premises", "vips inside", "vip visits", "vip visits today", "how many vips", "vips today", "visitors on site"},
			Lookup:   lookupVipOnSite,
		},
		flowDef{
			ID: "what-people-asked", Title: "What did people ask that I could not answer?",
			Keywords: []string{"what did people ask", "questions people asked", "unanswered questions", "what are people asking", "guide questions", "what do people want"},
			Lookup:   lookupWhatPeopleAsked,
		},
		flowDef{
			ID: "refused-checkins", Title: "Which check-ins were turned away?",
			Keywords: []string{"refused check ins", "turned away", "who was refused", "check in problems", "who needs a phone reset", "refused attempts", "blocked check ins"},
			Lookup:   lookupRefusedCheckIns,
		},
	)
}

// canSeeVips: Access Control (account role or posted on a running operation), a Gideon, and M&E.
func canSeeVips(db *gorm.DB, actor userModel.Users) bool {
	if isAdmin(actor) {
		return false
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ACCESS_CONTROL) || userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING) {
		return true
	}
	return hasPlace(db, actor, func(p myPlace) bool { return p.Gideon || p.Role == "access_control" })
}

func lookupVipOnSite(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	if !db.Migrator().HasTable("vip_visits") {
		return result{Messages: []string{"No VIP visits have been recorded."}}, nil
	}
	var rows []struct {
		FirstName   string
		LastName    string
		Title       string
		Flagged     bool
		CheckInTime time.Time
	}
	db.Table("vip_visits").
		Select("vip_members.first_name AS first_name, vip_members.last_name AS last_name, vip_members.title AS title, vip_members.flagged AS flagged, vip_visits.check_in_time AS check_in_time").
		Joins("JOIN vip_members ON vip_members.id = vip_visits.vip_member_id").
		Where("vip_visits.check_out_time IS NULL AND vip_visits.check_in_time >= ?", time.Now().Add(-24*time.Hour)).
		Order("vip_visits.check_in_time DESC").Limit(30).Scan(&rows)
	var today int64
	n := time.Now().In(timeutil.WAT)
	db.Table("vip_visits").Where("check_in_time >= ?", time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, timeutil.WAT)).Count(&today)
	if len(rows) == 0 {
		return result{Messages: []string{"No VIP is on the premises right now.", fmt.Sprintf("%d VIP visit(s) started today.", today)}}, nil
	}
	msgs := []string{fmt.Sprintf("%d VIP(s) on the premises now (%d visit(s) started today):", len(rows), today)}
	for _, r := range rows {
		line := fmt.Sprintf("• %s %s", r.FirstName, r.LastName)
		if r.Title != "" {
			line += " (" + r.Title + ")"
		}
		line += ", in since " + clock(r.CheckInTime)
		if r.Flagged {
			line += " — FLAGGED, see the VIP record"
		}
		msgs = append(msgs, line)
	}
	return result{Messages: msgs}, nil
}

func lookupWhatPeopleAsked(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	qs, err := guideUsecase.ListQuestions(30)
	if err != nil {
		return result{}, err
	}
	cutoff := time.Now().AddDate(0, 0, -14)
	var msgs []string
	for _, q := range qs {
		if q.CreatedAt.Before(cutoff) {
			continue
		}
		who := strings.TrimSpace(q.Firstname + " " + q.Lastname)
		msgs = append(msgs, fmt.Sprintf("• %s: “%s”", who, strings.TrimSpace(q.Text)))
		if len(msgs) >= 12 {
			break
		}
	}
	if len(msgs) == 0 {
		return result{Messages: []string{"Nobody has asked the Guide something it could not answer in the last 14 days."}}, nil
	}
	return result{Messages: append([]string{fmt.Sprintf("%d question(s) the Guide could not answer, newest first:", len(msgs))}, msgs...)}, nil
}

func lookupRefusedCheckIns(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	if !db.Migrator().HasTable("check_attempts") {
		return result{Messages: []string{"No check-ins have been turned away."}}, nil
	}
	var rows []struct {
		Firstname string
		Lastname  string
		Reason    string
		N         int
	}
	db.Table("check_attempts").
		Select("users.firstname AS firstname, users.lastname AS lastname, check_attempts.reason AS reason, COUNT(*) AS n").
		Joins("JOIN users ON users.id = check_attempts.user_id").
		Where("check_attempts.created_at >= ? AND check_attempts.reason <> ?", time.Now().AddDate(0, 0, -3), "not_verified").
		Group("users.firstname, users.lastname, check_attempts.reason").Order("n DESC").Limit(15).Scan(&rows)
	if len(rows) == 0 {
		return result{Messages: []string{"No check-ins were turned away in the last 3 days."}}, nil
	}
	msgs := []string{"Check-ins turned away in the last 3 days:"}
	for _, r := range rows {
		label := refusedReasonText[r.Reason]
		if label == "" {
			label = r.Reason
		}
		line := fmt.Sprintf("• %s %s: %d time(s), %s", r.Firstname, r.Lastname, r.N, label)
		if r.Reason == "wrong_phone" {
			line += " (a phone reset on the website's Daily Analytics fixes it)"
		}
		msgs = append(msgs, line)
	}
	return result{Messages: msgs}, nil
}

var refusedReasonText = map[string]string{
	"outside_venue": "outside the venue", "weak_signal": "weak GPS signal", "mock_location": "fake location",
	"wrong_phone": "not their registered phone", "not_verified": "an older fingerprint rule (no longer used)",
}
