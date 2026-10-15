package usecase

// Slice B, look-ups the Admin did not have: parking zones, the audit trail, lost and found.
// All three only read.

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	lfModel "github.com/ksf-service/pkg/lost_and_found/model"
	trafficUsecase "github.com/ksf-service/pkg/traffic_control/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func lookupSBZones(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	zones, err := trafficUsecase.GetAllParkingZones(actor)
	if err != nil {
		return result{}, err
	}
	if len(zones) == 0 {
		return result{Messages: []string{"There are no parking zones yet."}}, nil
	}
	parked, full, closed := 0, 0, 0
	lines := []string{}
	for _, z := range zones {
		line := fmt.Sprintf("• %s: %d parked", z.Name, z.Occupied)
		if z.Capacity > 0 {
			line += fmt.Sprintf(" of %d", z.Capacity)
		}
		parked += z.Occupied
		switch {
		case !z.IsOpen:
			line += ", CLOSED"
			closed++
		case z.IsFull:
			line += ", FULL (the officers said so)"
			full++
			if z.FullNote != "" {
				line += ": " + sbCut(z.FullNote, 100)
			}
		case z.Capacity > 0 && z.Occupied >= z.Capacity:
			line += ", at capacity"
			full++
		default:
			line += ", open"
			if z.Capacity > 0 {
				line += fmt.Sprintf(", %d spaces left", z.Capacity-z.Occupied)
			}
		}
		if len(z.RouteToZones) > 0 && z.IsFull {
			names := make([]string, 0, len(z.RouteToZones))
			for _, r := range z.RouteToZones {
				names = append(names, r.Name)
			}
			line += ". Cars are sent to: " + strings.Join(names, ", ")
		}
		lines = append(lines, line)
	}
	msgs := []string{fmt.Sprintf("%d parking zone(s), %d car(s) parked in all, %d full or at capacity, %d closed:", len(zones), parked, full, closed)}
	return result{Messages: append(msgs, lines...)}, nil
}

var sbAuditWordRe = `(?i)\b(?:containing|mentioning|action)\s+"?([A-Za-z0-9_ ]{3,30}?)"?\s*(?:today|this week|$)`

var sbAuditWordCompiled = regexp.MustCompile(sbAuditWordRe)

// sbAuditPre reads "...mentioning blacklist" or "...containing password" out of the sentence.
func sbAuditPre(db *gorm.DB, text string, f fields) []string {
	if m := sbAuditWordCompiled.FindStringSubmatch(strings.TrimSpace(text)); m != nil {
		w := strings.TrimSpace(m[1])
		if w != "" {
			f["word"] = w
			return []string{"Only entries mentioning “" + w + "”."}
		}
	}
	return nil
}

func lookupSBAudit(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	from, to, label := periodRange(f["period"])
	q := db.Table("audits").
		Joins("LEFT JOIN users ON users.id = audits.user_id").
		Where("audits.created_at >= ? AND audits.created_at < ? AND audits.action <> ?", from, to, "secretariat")
	who := ""
	if v := f["person"]; v != "" && v != model.Skip {
		pid, _ := num(v)
		q = q.Where("(audits.user_id = ? OR audits.target_user_id = ?)", pid, pid)
		who = " involving " + personName(db, v)
	}
	word := ""
	if v := f["word"]; v != "" && v != model.Skip {
		word = strings.ToLower(strings.TrimSpace(v))
		like := "%" + strings.NewReplacer("%", "", "_", "").Replace(word) + "%"
		q = q.Where("(LOWER(audits.action) LIKE ? OR LOWER(audits.details) LIKE ?)", like, like)
	}
	var total int64
	q.Session(&gorm.Session{}).Count(&total)
	var rows []struct {
		CreatedAt time.Time
		Action    string
		Details   string
		Firstname string
		Lastname  string
	}
	q.Session(&gorm.Session{}).
		Select("audits.created_at AS created_at, audits.action AS action, audits.details AS details, users.firstname AS firstname, users.lastname AS lastname").
		Order("audits.id DESC").Limit(15).Scan(&rows)
	desc := label + who
	if word != "" {
		desc += ", mentioning “" + word + "”"
	}
	if len(rows) == 0 {
		return result{Messages: []string{"Nothing is recorded in the audit trail " + desc + "."}}, nil
	}
	msgs := []string{fmt.Sprintf("%d audit entry(ies) %s; the newest %d (Nigerian time):", total, desc, len(rows))}
	for _, r := range rows {
		text := strings.TrimSpace(r.Details)
		if text == "" {
			text = r.Action
		}
		name := strings.TrimSpace(r.Firstname + " " + r.Lastname)
		if name == "" {
			name = "someone"
		}
		msgs = append(msgs, fmt.Sprintf("• %s, %s: %s", r.CreatedAt.In(timeutil.WAT).Format("Mon 2 Jan 3:04 pm"), name, sbCut(text, 140)))
	}
	if total > int64(len(rows)) {
		msgs = append(msgs, "There are more. Add a person or a word to narrow it down.")
	}
	return result{Messages: msgs}, nil
}

func lookupSBLostFound(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	base := func() *gorm.DB { return db.Model(&lfModel.LostFound{}) }
	var all, back int64
	base().Count(&all)
	base().Where("claimer_name IS NOT NULL AND TRIM(claimer_name) <> ?", "").Count(&back)
	q := base()
	switch f["items"] {
	case "waiting":
		q = q.Where("claimer_name IS NULL OR TRIM(claimer_name) = ?", "")
	case "collected":
		q = q.Where("claimer_name IS NOT NULL AND TRIM(claimer_name) <> ?", "")
	}
	var rows []struct {
		Type        string
		Description string
		Name        string
		ClaimerName string
		CreatedAt   time.Time
	}
	q.Select("type, description, name, claimer_name, created_at").Order("created_at DESC").Limit(10).Scan(&rows)
	if all == 0 {
		return result{Messages: []string{"Nothing has been logged in lost and found yet."}}, nil
	}
	head := fmt.Sprintf("Lost and found: %d item(s) logged, %d already collected, %d still waiting.", all, back, all-back)
	if len(rows) == 0 {
		return result{Messages: []string{head, "None match that."}}, nil
	}
	msgs := []string{head, "The newest first:"}
	for _, r := range rows {
		status := "still waiting"
		if strings.TrimSpace(r.ClaimerName) != "" {
			status = "collected by " + strings.TrimSpace(r.ClaimerName)
		}
		line := fmt.Sprintf("• %s: %s", strings.ToLower(strings.TrimSpace(r.Type)), sbCut(r.Description, 70))
		if n := strings.TrimSpace(r.Name); n != "" {
			line += " (at " + sbCut(n, 40) + ")"
		}
		msgs = append(msgs, fmt.Sprintf("%s, %s, %s", line, sbAgo(r.CreatedAt), status))
	}
	return result{Messages: msgs}, nil
}

func sbLookupFlows() []flowDef {
	return []flowDef{
		{
			ID: "adm-zone-status", Title: "Parking zones: how full are they?",
			Keywords: []string{"zone status", "parking zones", "parking status", "parking zone status", "how full are the zones", "how full is parking", "is the zone full", "which zones are full", "which zones have room", "parked cars", "how many cars are parked", "how many cars", "zones full", "is parking full"},
			Lookup:   lookupSBZones,
		},
		{
			ID: "adm-audit-trail", Title: "Search the audit trail", Sensitive: true,
			Keywords: []string{"audit trail", "audit trail for", "audit entries", "audit search", "search the audit", "audit log for", "audit log of", "audit log by", "audit log today", "audit log this week", "what did he do", "what did she do", "what has he done", "what has she done", "actions by", "everything done by"},
			Fields: []fieldDef{
				{Key: "person", Kind: model.KindPerson, Prompt: "Whose actions? Type a name to search (or look at everyone).", Optional: true, SkipLabel: "Everyone", Default: model.Skip},
				{Key: "word", Kind: model.KindText, Prompt: "Only entries mentioning a word? (for example blacklist or password)", Optional: true, SkipLabel: "Any word", Default: model.Skip, Check: checkName(40, "word")},
				{Key: "period", Kind: model.KindChoice, Prompt: "For which period?", Default: "today", Options: fixedOptions(
					model.Option{Value: "today", Label: "Today"},
					model.Option{Value: "week", Label: "The last 7 days"},
				)},
			},
			Pre:    sbAuditPre,
			Lookup: lookupSBAudit,
		},
		{
			ID: "adm-lost-found", Title: "Lost and found: what is waiting?",
			Keywords: []string{"lost and found", "lost property", "found items", "lost items", "found property", "lost and found items", "what has been found", "what was found", "unclaimed items", "uncollected items"},
			Fields: []fieldDef{
				{Key: "items", Kind: model.KindChoice, Prompt: "Which items?", Default: "all", Options: fixedOptions(
					model.Option{Value: "all", Label: "All of them"},
					model.Option{Value: "waiting", Label: "Still waiting to be collected"},
					model.Option{Value: "collected", Label: "Already collected"},
				)},
			},
			Lookup: lookupSBLostFound,
		},
	}
}

func init() {
	choiceSynonyms["items"] = map[string][]string{}
	choiceSynonyms["items"]["waiting"] = []string{"waiting", "unclaimed", "uncollected", "not collected", "not claimed", "still here"}
	choiceSynonyms["items"]["collected"] = []string{"collected", "claimed", "returned", "picked up"}
	sbAppend(sbLookupFlows()...)
}
