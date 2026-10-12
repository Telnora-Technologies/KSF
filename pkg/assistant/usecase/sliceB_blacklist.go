package usecase

// Slice B, the blacklist. The blacklist is the organisation's record book of OUTSIDERS barred from
// entry (people, vehicles, companies): the people in it are not app users. Nothing is ever deleted
// here: "remove" means switching the entry to inactive (RemoveFromBlacklist is not used), and the
// entry and its history stay. No photos or video from the Assistant.

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	blModel "github.com/ksf-service/pkg/blacklist/model"
	blUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

var sbTypeOptions = []model.Option{
	{Value: "person", Label: "A person"},
	{Value: "vehicle", Label: "A vehicle"},
	{Value: "company", Label: "A company"},
}

var sbThreatOptions = []model.Option{
	{Value: "Low", Label: "Low"},
	{Value: "Medium", Label: "Medium"},
	{Value: "High", Label: "High"},
	{Value: "Critical", Label: "Critical"},
}

// sbBlacklistBefore keeps the entry as it was just before a change, so the read-back can prove that
// nothing else about it moved. One slot per person and entry; this is in this server's memory only.
var sbBlacklistBefore = struct {
	sync.Mutex
	m map[string]blModel.BlacklistEntry
}{m: map[string]blModel.BlacklistEntry{}}

func sbBeforeKey(actorID uint, entryID uint) string { return idText(actorID) + ":" + idText(entryID) }

func sbReadEntry(db *gorm.DB, id string) (blModel.BlacklistEntry, bool) {
	n, ok := num(id)
	if !ok {
		return blModel.BlacklistEntry{}, false
	}
	var e blModel.BlacklistEntry
	if err := db.First(&e, n).Error; err != nil {
		return blModel.BlacklistEntry{}, false
	}
	return e, true
}

func sbEntryOptions(limit int) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		q := db.Model(&blModel.BlacklistEntry{})
		switch f["state"] {
		case "off":
			q = q.Where("is_active = ?", true)
		case "on":
			q = q.Where("is_active = ?", false)
		}
		var rows []blModel.BlacklistEntry
		q.Order("id DESC").Limit(limit).Find(&rows)
		out := make([]model.Option, 0, len(rows))
		for _, e := range rows {
			state := "active"
			if !e.IsActive {
				state = "inactive"
			}
			out = append(out, model.Option{Value: idText(e.ID), Label: fmt.Sprintf("%s (%s, threat %s, %s)", sbCut(e.Name, 40), e.BlacklistType, e.ThreatLevel, state)})
		}
		return out
	}
}

var (
	sbBlacklistQueryRes = []*regexp.Regexp{
		regexp.MustCompile(`(?i)\b(?:is|was|are)\s+(.+?)\s+(?:on\s+the\s+|on\s+our\s+|in\s+the\s+)?(?:blacklist|blacklisted|barred|banned)\b`),
		regexp.MustCompile(`(?i)\b(?:search|find|check|look\s*up|lookup|look\s+for)\s+(?:the\s+)?blacklist\s+(?:entry\s+)?(?:for|of|called|named)\s+(.+)$`),
		regexp.MustCompile(`(?i)\bblacklist\s+(?:entry\s+|search\s+|lookup\s+)?(?:for|of|called|named)\s+(.+)$`),
		regexp.MustCompile(`(?i)\b(?:search|find|check|look\s*up|lookup)\s+(.+?)\s+(?:in|on)\s+the\s+blacklist\b`),
	}
	sbNoise = regexp.MustCompile(`(?i)^(?:somebody|someone|anyone|anybody|he|she|they|it|this person|that person|there|the|a|an|on|on the|in the|in)$`)

	sbAddNameRes = []*regexp.Regexp{
		regexp.MustCompile(`(?i)\b(?:add|put)\s+(.+?)\s+(?:to|on)\s+(?:the\s+)?blacklist\b`),
		regexp.MustCompile(`(?i)\bblacklist\s+(?:a\s+|the\s+)?(?:person\s+|vehicle\s+|company\s+)?(?:called\s+|named\s+)?([A-Za-z0-9][A-Za-z0-9 .'-]{1,60}?)(?:\s+(?:because|for|as|since)\b.*)?$`),
	}
	sbAddReasonRe = regexp.MustCompile(`(?i)\b(?:because|since)\s+(.{3,300})$`)
)

// sbBlacklistPre reads the name or contact being asked about ("is John Okoro on the blacklist").
func sbBlacklistPre(db *gorm.DB, text string, f fields) []string {
	for _, re := range sbBlacklistQueryRes {
		if m := re.FindStringSubmatch(strings.TrimSpace(text)); m != nil {
			q := strings.Trim(strings.TrimSpace(m[1]), `?.!"' `)
			if q != "" && !sbNoise.MatchString(q) && len([]rune(q)) <= 60 {
				f["query"] = q
				return []string{"Looking for “" + q + "”."}
			}
		}
	}
	return nil
}

// sbBlacklistAddPre reads a name (and a "because ..." reason) out of the sentence.
func sbBlacklistAddPre(db *gorm.DB, text string, f fields) []string {
	var said []string
	for _, re := range sbAddNameRes {
		if m := re.FindStringSubmatch(strings.TrimSpace(text)); m != nil {
			n := strings.Trim(strings.TrimSpace(m[1]), `?.!"' `)
			if n != "" && !sbNoise.MatchString(n) && !strings.EqualFold(n, "him") && !strings.EqualFold(n, "her") && !strings.EqualFold(n, "them") && len([]rune(n)) <= 120 {
				f["bname"] = n
				said = append(said, "Name: "+n+".")
				break
			}
		}
	}
	if m := sbAddReasonRe.FindStringSubmatch(strings.TrimSpace(text)); m != nil {
		r := strings.Trim(strings.TrimSpace(m[1]), `"' `)
		if r != "" {
			f["reason"] = r
			said = append(said, "Reason: "+r+".")
		}
	}
	return said
}

func lookupSBBlacklist(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	q := db.Model(&blModel.BlacklistEntry{})
	term := f["query"]
	if term != "" && term != model.Skip {
		like := "%" + strings.NewReplacer("%", "", "_", "").Replace(strings.ToLower(term)) + "%"
		q = q.Where("LOWER(name) LIKE ? OR LOWER(contact) LIKE ?", like, like)
	}
	var total int64
	q.Session(&gorm.Session{}).Count(&total)
	var rows []blModel.BlacklistEntry
	q.Session(&gorm.Session{}).Order("is_active DESC, id DESC").Limit(10).Find(&rows)
	if len(rows) == 0 {
		if term != "" && term != model.Skip {
			return result{Messages: []string{"Nobody called “" + term + "” (and no such contact) is in the blacklist record book."}}, nil
		}
		return result{Messages: []string{"The blacklist record book is empty."}}, nil
	}
	head := fmt.Sprintf("%d entry(ies) in the blacklist record book, active ones first:", total)
	if term != "" && term != model.Skip {
		head = fmt.Sprintf("%d entry(ies) match “%s”, active ones first:", total, term)
	}
	msgs := []string{head}
	for _, e := range rows {
		state := "ACTIVE (barred)"
		if !e.IsActive {
			state = "inactive (no longer barred)"
		}
		line := fmt.Sprintf("• %s (%s), %s, threat %s", e.Name, e.BlacklistType, state, e.ThreatLevel)
		if e.Contact != "" {
			line += ", contact " + e.Contact
		}
		line += ". Reason: " + sbCut(e.Reason, 100)
		if e.IncidentDate != "" {
			line += ". Incident date: " + prettyDate(e.IncidentDate)
		}
		line += ". Added " + e.CreatedAt.In(timeutil.WAT).Format("2 Jan 2006") + "."
		msgs = append(msgs, line)
	}
	if total > int64(len(rows)) {
		msgs = append(msgs, fmt.Sprintf("…and %d more. Type a name to narrow it down.", total-int64(len(rows))))
	}
	msgs = append(msgs, "These are outsiders barred from the organisation, not app users.")
	return result{Messages: msgs}, nil
}

func sbBlacklistFlows() []flowDef {
	return []flowDef{
		{
			ID: "adm-blacklist-lookup", Title: "Look someone up in the blacklist", Sensitive: true,
			Keywords: []string{"blacklist lookup", "search the blacklist", "check the blacklist", "look up the blacklist", "blacklist search", "on the blacklist", "is blacklisted", "who is blacklisted", "who is on the blacklist", "show the blacklist", "see the blacklist", "blacklist entries", "blacklisted people", "who is barred", "who is banned", "is he blacklisted", "is she blacklisted"},
			Fields: []fieldDef{
				{Key: "query", Kind: model.KindText, Prompt: "Whose name or contact number? (or see the latest entries)", Optional: true, SkipLabel: "Show the latest entries", Default: model.Skip, Check: checkName(60, "name")},
			},
			Pre:    sbBlacklistPre,
			Lookup: lookupSBBlacklist,
		},
		{
			ID: "adm-blacklist-add", Title: "Add someone to the blacklist",
			Keywords: []string{"to the blacklist", "to blacklist", "blacklist someone", "blacklist a person", "blacklist a vehicle", "blacklist a company", "blacklist him", "blacklist her", "blacklist them", "new blacklist entry", "add a blacklist entry", "add blacklist entry", "ban someone", "bar someone", "bar a person from", "ban a person from"},
			Pre:      sbBlacklistAddPre,
			Fields: []fieldDef{
				{Key: "bname", Kind: model.KindText, Prompt: "What is the name? (a person, a company, or a vehicle's plate number)", Check: checkName(120, "name")},
				{Key: "btype", Kind: model.KindChoice, Prompt: "Is it a person, a vehicle or a company?", Default: "person", Options: sbFixed(sbTypeOptions...)},
				{Key: "contact", Kind: model.KindText, Prompt: "A phone number or other contact? (optional)", Optional: true, SkipLabel: "No contact", Check: checkName(60, "contact")},
				{Key: "reason", Kind: model.KindText, Prompt: "Why is this person barred?", Check: checkName(300, "reason"),
					Why: "Gate staff see the reason, and it is the first thing asked if someone later asks for the entry to be lifted."},
				{Key: "threat", Kind: model.KindChoice, Prompt: "How serious is the threat?", Optional: true, SkipLabel: "Low (standard)", Options: sbFixed(sbThreatOptions...)},
				{Key: "idate", Kind: model.KindDate, Prompt: "When did the incident happen? (optional)", Optional: true, SkipLabel: "Not sure", Options: func(*gorm.DB, fields) []model.Option { return dateOptions() },
					Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) }},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{
					"Add “" + f["bname"] + "” to the blacklist as " + sbTypeWord(f["btype"]) + ", threat " + sbThreat(f) + ".",
					"Reason: " + f["reason"],
				}
				if v := f["contact"]; v != "" && v != model.Skip {
					lines = append(lines, "Contact: "+v)
				}
				if v := f["idate"]; v != "" && v != model.Skip {
					lines = append(lines, "Incident date: "+prettyDate(v))
				}
				if sbActiveEntryExists(db, f) {
					lines = append(lines, "Warning: there is already an active entry with this name or contact. A second one would be a duplicate.")
				}
				lines = append(lines, "Access Control, Traffic, Crowd Control, QRF and Surveillance are told straight away. They can see the entry. No photos or video are attached from here.")
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				req := blModel.CreateBlacklistRequest{Name: f["bname"], BlacklistType: f["btype"], Reason: f["reason"], ThreatLevel: sbThreat(f)}
				if v := f["contact"]; v != "" && v != model.Skip {
					req.Contact = v
				}
				if v := f["idate"]; v != "" && v != model.Skip {
					req.IncidentDate = v
				}
				if err := req.Validate(); err != nil {
					return result{}, err
				}
				if _, err := blUsecase.AddToBlacklist(req, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. “" + f["bname"] + "” is on the blacklist."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var e blModel.BlacklistEntry
				if err := db.Where("LOWER(name) = ? AND creator_id = ?", strings.ToLower(f["bname"]), actor.ID).Order("id DESC").First(&e).Error; err != nil {
					return []string{"Problem: I cannot find the new entry in the records."}
				}
				want := blModel.CreateBlacklistRequest{}
				if v := f["idate"]; v != "" && v != model.Skip {
					want.IncidentDate = v
				}
				if v := f["contact"]; v != "" && v != model.Skip {
					want.Contact = v
				}
				if !e.IsActive || e.BlacklistType != f["btype"] || e.Reason != f["reason"] || e.Contact != want.Contact || e.IncidentDate != want.IncidentDate {
					return []string{"Problem: the saved entry differs from what you asked (" + e.BlacklistType + ", " + e.ThreatLevel + ", active: " + fmt.Sprint(e.IsActive) + ")."}
				}
				return []string{fmt.Sprintf("“%s” is saved as an active %s entry, threat %s.", e.Name, e.BlacklistType, e.ThreatLevel)}
			},
		},
		{
			ID: "adm-blacklist-deactivate", Title: "Lift or restore a blacklist entry",
			Keywords: []string{"from the blacklist", "from blacklist", "off the blacklist", "lift the blacklist", "lift the ban", "unblacklist", "deactivate the blacklist", "deactivate blacklist", "deactivate the blacklist entry", "reactivate the blacklist", "reactivate blacklist", "reactivate the blacklist entry", "remove blacklist entry", "blacklist entry inactive", "no longer blacklisted", "unban", "unbar"},
			Fields: []fieldDef{
				{Key: "state", Kind: model.KindChoice, Prompt: "Lift the ban, or make an old entry active again?", Options: sbFixed(
					model.Option{Value: "off", Label: "Lift it (make inactive)"},
					model.Option{Value: "on", Label: "Make it active again"},
				), Why: "Nothing is deleted. A lifted entry stays in the record book as inactive, with its history."},
				{Key: "entry", Kind: model.KindChoice, Prompt: "Which entry?", Options: sbEntryOptions(30), Match: sbEntryOptions(100)},
				{Key: "reason", Kind: model.KindText, Prompt: "Why? This is written into the entry's notes.", Check: checkName(300, "reason")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				e, _ := sbReadEntry(db, f["entry"])
				lines := []string{}
				if f["state"] == "off" {
					lines = append(lines, "Lift the ban on “"+e.Name+"” ("+e.BlacklistType+"): the entry becomes inactive.", "Gate staff are told this restriction no longer applies.")
				} else {
					lines = append(lines, "Make the entry for “"+e.Name+"” ("+e.BlacklistType+") active again: they are barred once more.", "Gate staff are told to watch for them.")
				}
				lines = append(lines, "Your reason is added to the entry's notes: "+f["reason"], "Nothing else about the entry changes, and nothing is deleted.")
				if (f["state"] == "off") == !e.IsActive && e.ID != 0 {
					lines = append(lines, "Warning: this entry is already "+sbActiveWord(e.IsActive)+", so nothing will change.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				e, ok := sbReadEntry(db, f["entry"])
				if !ok {
					return result{}, errors.New("I could not find that blacklist entry")
				}
				want := f["state"] == "on"
				if e.IsActive == want {
					return result{}, errors.New("that entry is already " + sbActiveWord(e.IsActive) + ", so there is nothing to change")
				}
				stamp := time.Now().In(timeutil.WAT).Format("2 Jan 2006")
				verb := "Lifted"
				if want {
					verb = "Made active again"
				}
				line := fmt.Sprintf("[%s] %s by Admin through the Assistant: %s", stamp, verb, f["reason"])
				notes := line
				if strings.TrimSpace(e.Notes) != "" {
					notes = e.Notes + "\n" + line
				}
				// Name, reason and type are sent unchanged because the same checks the edit screen runs
				// demand them; the update itself keeps every other field as it is.
				req := blModel.CreateBlacklistRequest{Name: e.Name, Reason: e.Reason, BlacklistType: e.BlacklistType, Notes: notes, IsActive: &want}
				if err := req.Validate(); err != nil {
					return result{}, errors.New("this entry is missing its name, reason or type (" + err.Error() + "), so the system will not save a change to it. Open it on the Blacklist page and fill that in first")
				}
				sbBlacklistBefore.Lock()
				sbBlacklistBefore.m[sbBeforeKey(actor.ID, e.ID)] = e
				sbBlacklistBefore.Unlock()
				if _, err := blUsecase.UpdateBlacklistEntry(e.ID, req, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. “" + e.Name + "” is now " + sbActiveWord(want) + " in the blacklist."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				now, ok := sbReadEntry(db, f["entry"])
				if !ok {
					return []string{"Problem: I cannot find that entry any more."}
				}
				want := f["state"] == "on"
				if now.IsActive != want {
					return []string{"Problem: the entry shows as " + sbActiveWord(now.IsActive) + ", not " + sbActiveWord(want) + "."}
				}
				sbBlacklistBefore.Lock()
				before, had := sbBlacklistBefore.m[sbBeforeKey(actor.ID, now.ID)]
				delete(sbBlacklistBefore.m, sbBeforeKey(actor.ID, now.ID))
				sbBlacklistBefore.Unlock()
				if had && (before.Name != now.Name || before.Reason != now.Reason || before.BlacklistType != now.BlacklistType ||
					before.ThreatLevel != now.ThreatLevel || before.Contact != now.Contact || before.IncidentDate != now.IncidentDate ||
					before.Identification != now.Identification || before.IncidentLocation != now.IncidentLocation) {
					return []string{"Problem: the entry is " + sbActiveWord(now.IsActive) + " but some of its other details changed too. Please check it on the Blacklist page."}
				}
				if !strings.Contains(now.Notes, f["reason"]) {
					return []string{"Problem: the entry is " + sbActiveWord(now.IsActive) + " but your reason is missing from its notes."}
				}
				return []string{"“" + now.Name + "” is " + sbActiveWord(now.IsActive) + ", every other detail is unchanged, and your reason is in its notes."}
			},
		},
	}
}

func sbActiveWord(active bool) string {
	if active {
		return "active"
	}
	return "inactive"
}

func sbTypeWord(t string) string {
	switch t {
	case "vehicle":
		return "a vehicle"
	case "company":
		return "a company"
	}
	return "a person"
}

func sbThreat(f fields) string {
	if v := f["threat"]; v != "" && v != model.Skip {
		return v
	}
	return "Low"
}

func sbActiveEntryExists(db *gorm.DB, f fields) bool {
	var n int64
	q := db.Model(&blModel.BlacklistEntry{}).Where("is_active = ?", true)
	if c := f["contact"]; c != "" && c != model.Skip {
		q = q.Where("LOWER(name) = ? OR contact = ?", strings.ToLower(f["bname"]), c)
	} else {
		q = q.Where("LOWER(name) = ?", strings.ToLower(f["bname"]))
	}
	q.Count(&n)
	return n > 0
}

func init() { sbAppend(sbBlacklistFlows()...) }
