package usecase

// Slice B of the Admin's Assistant: incidents, communication, the blacklist, rule triggers and a few
// extra look-ups. Everything here is Admin only (Who is left empty and every Execute checks again), reuses
// the same backend functions the normal screens use, and never deletes anything except what the
// normal "recall a broadcast" button deletes (a message nobody has read). Flow ids all start with "adm-".

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

// sbAdminOnly is the second lock on every Slice B action: the engine already refuses a non-Admin, this
// refuses again right where the work is done.
func sbAdminOnly(actor userModel.Users) error {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return errors.New("only an Admin can do this")
	}
	return nil
}

// sbAgo says how long ago something happened, in plain words.
func sbAgo(t time.Time) string {
	d := time.Since(t)
	switch {
	case d < time.Minute:
		return "just now"
	case d < time.Hour:
		return fmt.Sprintf("%d min ago", int(d.Minutes()))
	case d < 48*time.Hour:
		return fmt.Sprintf("%d h ago", int(d.Hours()))
	}
	return fmt.Sprintf("%d days ago", int(d.Hours()/24))
}

// sbCut shortens text to n characters for a line of chat.
func sbCut(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if rs := []rune(s); len(rs) > n {
		return string(rs[:n]) + "…"
	}
	return s
}

// sbUserName names any account by id (active or not), or "nobody" when there is none.
func sbUserName(db *gorm.DB, id uint) string {
	if id == 0 {
		return "nobody"
	}
	var rows []personRow
	db.Table("users").Select("id AS id, firstname AS firstname, lastname AS lastname, user_name AS user_name").Where("id = ?", id).Limit(1).Scan(&rows)
	if len(rows) == 0 {
		return "someone (account no. " + idText(id) + ")"
	}
	if name := strings.TrimSpace(rows[0].Firstname + " " + rows[0].Lastname); name != "" {
		return name
	}
	return rows[0].UserName
}

var sbIDRe = regexp.MustCompile(`(?i)(?:incident\s*(?:no\.?|number|num)?\s*#?\s*|#)(\d{1,9})\b`)

// sbIDIn reads "incident 12", "incident #12" or "#12" out of a sentence.
func sbIDIn(text string) (uint, bool) {
	m := sbIDRe.FindStringSubmatch(text)
	if m == nil {
		return 0, false
	}
	n, err := strconv.ParseUint(m[1], 10, 32)
	if err != nil || n == 0 {
		return 0, false
	}
	return uint(n), true
}

// sbAppend adds flows to the list (called from each file's init).
func sbAppend(defs ...flowDef) { flows = append(flows, defs...) }

func sbYesNoWord(b bool) string {
	if b {
		return "on"
	}
	return "off"
}

func init() {
	choiceSynonyms["severity"] = map[string][]string{
		"critical": {"critical", "urgent", "emergency"},
		"high":     {"high", "serious", "severe"},
		"moderate": {"moderate", "medium"},
		"minor":    {"minor", "low"},
		"any":      {"any", "all", "every"},
	}
	choiceSynonyms["team"] = map[string][]string{
		"qrf":            {"qrf", "quick response", "quick response force"},
		"access_control": {"access control", "access"},
		"crowd_control":  {"crowd control", "crowd"},
		"surveillance":   {"surveillance", "cctv"},
		"traffic":        {"traffic", "traffic unit", "traffic team"},
	}
	choiceSynonyms["resolution"] = map[string][]string{
		"Resolved":    {"resolved", "solved", "fixed", "sorted"},
		"Transferred": {"transferred", "handed over", "handed off"},
		"False Alarm": {"false alarm", "false", "nothing happened", "mistake"},
	}
}

// sbFixed makes a fixed list of buttons.
func sbFixed(opts ...model.Option) func(*gorm.DB, fields) []model.Option {
	return fixedOptions(opts...)
}
