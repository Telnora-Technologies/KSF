package usecase

// The Finance Assistant (the Faithful Steward's helper), part 1: who may use it, the privacy rules, and the small
// readers every Finance flow shares (accounts, categories, dates, names).
//
// THE RULES (owner, final):
//   - Only the people who hold the Finance role (at most two) may use any Finance flow. The Admin and every other
//     role get one plain refusal for money talk, and never see a Finance flow in a menu, a help list, a briefing or
//     a morning line.
//   - A person outside Finance gets no money answer at all (owner decision 2026-10-15: the old "my advance" answer,
//     fin-mine, was removed together with the My advances card).
//   - Nothing about money is written to the shared audit log (the one the Admin can read) or saved as a question
//     for the Admin. Finance keeps its own trail, inside the Finance module, naming the holder who acted.
//   - Money is whole kobo. Nothing is ever deleted: a mistake is a reversal with a reason.
//   - Every write waits for "Yes" (the Assistant's normal summary and one-time ticket), is checked again by the
//     Finance server, and is read back afterwards.

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

// financeRefusal is the one sentence everyone outside Finance is given for money talk.
const financeRefusal = "Money matters are only for the Finance role."

func isFinanceFlow(id string) bool { return strings.HasPrefix(id, "fin-") }

// financeMenuFlow: the few Finance entry points on a holder's menu. Everything else is reached by saying it.
func financeMenuFlow(id string) bool {
	switch id {
	case "fin-summary", "fin-balance", "fin-pay", "fin-income", "fin-advance", "fin-warnings":
		return true
	}
	return false
}

// financeWho: a Finance holder, and (on a real request) on the phone or browser registered for Finance.
func financeWho(_ *gorm.DB, a userModel.Users) bool {
	return finUsecase.IsFinance(a) && finUsecase.DeviceAllowed(a)
}

// notFinanceWho is for the refusal flow: it exists only for people outside Finance.
func notFinanceWho(_ *gorm.DB, a userModel.Users) bool { return !finUsecase.IsFinance(a) }

func anyoneWho(_ *gorm.DB, _ userModel.Users) bool { return true }

// auditFlow writes a line to the shared audit log, except for Finance flows: nothing about money, not even that a
// Finance action happened, goes where the Admin can read it. (Finance writes its own trail.)
func auditFlow(flowID string, actor userModel.Users, action, details string) {
	if isFinanceFlow(flowID) {
		return
	}
	userrepo.UpdateAuditLog(actor, action, details)
}

// finActor rebuilds the person from the answers' actor_id for the places that only get the answers (summaries,
// lists of choices). The Finance role is read from the database again, never taken on trust.
func finActor(db *gorm.DB, f fields) userModel.Users {
	id, _ := num(f["actor_id"])
	u := actorOf(f)
	if id == 0 {
		return u
	}
	db.Where("id = ?", id).Limit(1).Find(&u)
	u.ActingRole = userModel.Role(f["acting_role"])
	if u.ActingRole != "" && u.ActingRole != userModel.ROLE_FINANCE {
		return u // under any other hat the Finance role does not count
	}
	var n int64
	db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", id, string(userModel.ROLE_FINANCE)).Count(&n)
	if n > 0 {
		r := userModel.Roles{Name: userModel.ROLE_FINANCE}
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: id, Role: &r})
	}
	return u
}

// ---------------------------------------------------------------- reading the Finance books

type finAcct struct {
	ID      uint
	Name    string
	Type    string
	Balance int64
}

func finAccounts(act userModel.Users) []finAcct {
	list, err := finUsecase.ListAccounts(act, false)
	if err != nil {
		return nil
	}
	out := make([]finAcct, 0, len(list))
	for _, a := range list {
		if a.Active {
			out = append(out, finAcct{ID: a.ID, Name: a.Name, Type: a.Type, Balance: a.BalanceKobo})
		}
	}
	return out
}

type finCat struct {
	ID   uint
	Name string
}

func finCategories(act userModel.Users, kind string) []finCat {
	list, err := finUsecase.ListCategories(act, kind, false)
	if err != nil {
		return nil
	}
	out := make([]finCat, 0, len(list))
	for _, c := range list {
		if c.Active {
			out = append(out, finCat{ID: c.ID, Name: c.Name})
		}
	}
	return out
}

func finProjects(act userModel.Users) []finCat {
	list, err := finUsecase.ListProjects(act, false)
	if err != nil {
		return nil
	}
	out := make([]finCat, 0, len(list))
	for _, p := range list {
		if p.Active {
			out = append(out, finCat{ID: p.ID, Name: p.Name})
		}
	}
	return out
}

// choice values: a12 (account), c3 (category), p2 (project), w9 (warning), v7 (advance)
func choiceVal(prefix string, id uint) string { return prefix + strconv.FormatUint(uint64(id), 10) }

func choiceID(prefix, v string) (uint, bool) {
	if !strings.HasPrefix(v, prefix) {
		return 0, false
	}
	n, err := strconv.ParseUint(strings.TrimPrefix(v, prefix), 10, 32)
	if err != nil || n == 0 {
		return 0, false
	}
	return uint(n), true
}

func accountName(accts []finAcct, id uint) string {
	for _, a := range accts {
		if a.ID == id {
			return a.Name
		}
	}
	return "that account"
}

func catName(cats []finCat, id uint) string {
	for _, c := range cats {
		if c.ID == id {
			return c.Name
		}
	}
	return "that category"
}

// ---------------------------------------------------------------- matching words to accounts and categories

var accountStop = map[string]bool{"fund": true, "funds": true, "account": true, "the": true, "on": true, "hand": true, "cash": true, "bank": true, "petty": true, "money": true, "of": true, "a": true}

// resolveAccounts returns the accounts the words mean: one, several (ambiguous) or none.
func resolveAccounts(accts []finAcct, text string) []finAcct {
	n := normalise(text)
	toks := strings.Fields(n)
	padded := " " + n + " "
	hasTok := func(w string) bool {
		for _, t := range toks {
			if t == w || (len(w) >= 4 && fuzzyEq(t, w)) {
				return true
			}
		}
		return false
	}
	best := 0
	var out []finAcct
	for _, a := range accts {
		score := 0
		nameN := normalise(a.Name)
		if nameN != "" && strings.Contains(padded, " "+nameN+" ") {
			score = 4
		}
		if score == 0 {
			switch a.Type {
			case "cash":
				if (hasTok("cash") || hasTok("hand")) && !hasTok("petty") {
					score = 3
				}
			case "petty":
				if hasTok("petty") {
					score = 3
				}
			case "bank":
				if hasTok("bank") || hasTok("banks") {
					score = 3
				}
			}
		}
		if score == 0 && (a.Type == "fund" || a.Type == "bank" || a.Type == "cash") && (hasTok("fund") || hasTok("account")) {
			for _, nt := range strings.Fields(nameN) {
				if !accountStop[nt] && len(nt) >= 3 && hasTok(nt) {
					score = 2
				}
			}
		}
		if score == 0 && a.Type == "bank" {
			// a bank's own name: "gtb", "zenith"
			for _, nt := range strings.Fields(nameN) {
				if !accountStop[nt] && len(nt) >= 3 && hasTok(nt) {
					score = 3
				}
			}
		}
		if score > best {
			best, out = score, []finAcct{a}
		} else if score == best && score > 0 {
			out = append(out, a)
		}
	}
	return out
}

// the words people use for a spending category (a custom category the Steward adds is found by its own name)
var categoryWords = map[string][]string{
	"transport":               {"fuel", "petrol", "diesel", "transport", "transportation", "fare", "fares", "taxi", "bus", "logistics", "travel", "driver", "mileage", "ride", "keke"},
	"welfare":                 {"welfare", "assistance", "relief", "hospital", "medical", "burial", "support"},
	"equipment running costs": {"equipment", "generator", "repair", "repairs", "maintenance", "batteries", "battery", "servicing", "spare", "spares", "gen"},
	"communication":           {"airtime", "data", "phone", "credit", "communication", "internet", "sms", "recharge"},
	"training":                {"training", "workshop", "seminar", "course", "trainer", "lecture"},
	"events":                  {"event", "events", "outreach", "camp", "conference", "programme", "program", "retreat", "crusade", "meeting"},
	"administration":          {"stationery", "printing", "print", "office", "admin", "administration", "paper", "photocopy", "pens", "envelopes", "registration"},
	"church allocation":       {"church", "koinonia", "allocation", "release", "released", "global"},
	"contributions":           {"contribution", "contributions", "dues", "offering", "offerings", "tithe", "tithes", "member", "members"},
	"donations":               {"donation", "donations", "donated", "donor", "gift", "gifts", "sponsor", "sponsorship"},
}

// resolveCategories returns the categories the words mean (best matches only).
func resolveCategories(cats []finCat, text string) []finCat {
	out, _ := resolveCategoriesScored(cats, text)
	return out
}

// resolveCategoriesScored is resolveCategories with the strength of the match: 5 a name said in full, 4 a name with a typo, 3 a word that points to it.
func resolveCategoriesScored(cats []finCat, text string) ([]finCat, int) {
	toks := strings.Fields(normalise(text))
	if len(toks) == 0 {
		return nil, 0
	}
	padded := " " + strings.Join(toks, " ") + " "
	best := 0
	var out []finCat
	for _, c := range cats {
		nameN := normalise(c.Name)
		score := 0
		if nameN == "other" || nameN == "other income" {
			if strings.TrimSpace(strings.Join(toks, " ")) == nameN {
				score = 5
			}
		} else if nameN != "" && strings.Contains(padded, " "+nameN+" ") {
			score = 5
		} else if nameN != "" {
			// a typo in a one-word name: "transprt", "wellfare"
			nt := strings.Fields(nameN)
			if len(nt) == 1 {
				for _, t := range toks {
					if fuzzyEq(t, nt[0]) {
						score = 4
					}
				}
			}
		}
		if score == 0 {
			for key, words := range categoryWords {
				if !strings.Contains(nameN, key) && nameN != key {
					continue
				}
				for _, w := range words {
					for _, t := range toks {
						if t == w || (len(w) >= 6 && fuzzyEq(t, w)) {
							if score < 3 {
								score = 3
							}
						}
					}
				}
			}
		}
		if score > best {
			best, out = score, []finCat{c}
		} else if score == best && score > 0 {
			out = append(out, c)
		}
	}
	return out, best
}

// ---------------------------------------------------------------- dates

var weekdayList = []string{"sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"}

func finToday() time.Time {
	n := time.Now().In(timeutil.WAT)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, timeutil.WAT)
}

var (
	daysAgoRe   = regexp.MustCompile(`\b(\d{1,3}|a|one|two|three|four|five|six|seven) days? ago\b`)
	lastWeekdRe = regexp.MustCompile(`\b(?:last |on |this past |past )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b`)
)

// finDateIn finds the day a sentence says something happened. Weekdays and "last friday" mean the most recent one
// (today counts); "tomorrow" is returned as a future date so the caller can refuse it. ok is false when the
// sentence names no day.
func finDateIn(text string) (string, bool) {
	low := strings.ToLower(text)
	today := finToday()
	switch {
	case strings.Contains(low, "day before yesterday"):
		return today.AddDate(0, 0, -2).Format("2006-01-02"), true
	case regexp.MustCompile(`\byesterday\b`).MatchString(low):
		return today.AddDate(0, 0, -1).Format("2006-01-02"), true
	case regexp.MustCompile(`\btomorrow\b`).MatchString(low):
		return today.AddDate(0, 0, 1).Format("2006-01-02"), true
	case regexp.MustCompile(`\btoday\b`).MatchString(low):
		return today.Format("2006-01-02"), true
	}
	if m := daysAgoRe.FindStringSubmatch(low); m != nil {
		n := 1
		if v, err := strconv.Atoi(m[1]); err == nil {
			n = v
		} else if v, ok := tokenNumber(m[1]); ok {
			n = v
		}
		return today.AddDate(0, 0, -n).Format("2006-01-02"), true
	}
	if m := reISODate.FindString(low); m != "" {
		return m, true
	}
	if m := lastWeekdRe.FindStringSubmatch(low); m != nil {
		for i, w := range weekdayList {
			if w == m[1] {
				back := (int(today.Weekday()) - i + 7) % 7
				return today.AddDate(0, 0, -back).Format("2006-01-02"), true
			}
		}
	}
	// "12 october", "october 12": the most recent such day (this year, or last year if that would be ahead)
	x := extractFacts(text)
	if len(x.dates) > 0 {
		d, err := time.ParseInLocation("2006-01-02", x.dates[0].date, timeutil.WAT)
		if err == nil {
			if d.After(today) && (reDayMonth.MatchString(low) || reMonthDay.MatchString(low)) {
				d = d.AddDate(-1, 0, 0)
			}
			return d.Format("2006-01-02"), true
		}
	}
	return "", false
}

// prettyDay says a past day the way people do: "today", "yesterday", "Tuesday" (within the last week), else "12 Oct".
func prettyDay(date string) string {
	d, err := time.ParseInLocation("2006-01-02", date, timeutil.WAT)
	if err != nil {
		return date
	}
	diff := int(finToday().Sub(d).Hours() / 24)
	switch {
	case diff == 0:
		return "today"
	case diff == 1:
		return "yesterday"
	case diff > 1 && diff < 7:
		return d.Weekday().String()
	}
	return d.Format("2 Jan")
}

// checkFinDate is the check of every date question of the Finance flows: today or earlier, and not in a month that
// has been closed.
func checkFinDate(db *gorm.DB, v string, f fields) (string, error) {
	d, ok := finDateIn(v)
	if !ok {
		var err error
		if d, err = parseDate(v); err != nil {
			return "", err
		}
	}
	if d > finToday().Format("2006-01-02") {
		return "", fmt.Errorf("That day is still ahead. I can only record money for today or an earlier day.")
	}
	if m := closedMonthOf(finActor(db, f), d); m != "" {
		return "", fmt.Errorf("%s is closed, so nothing can be added to it. Use a day in the open month, or reverse an entry (a reversal is dated today).", monthWords2(m))
	}
	return d, nil
}

func closedMonthOf(act userModel.Users, date string) string {
	if len(date) < 7 {
		return ""
	}
	months, err := finUsecase.ListMonths(act)
	if err != nil {
		return ""
	}
	for _, m := range months {
		if m.Month == date[:7] && m.Status == "closed" {
			return m.Month
		}
	}
	return ""
}

// monthWords2 writes 2026-09 as "September 2026".
func monthWords2(m string) string {
	t, err := time.Parse("2006-01", m)
	if err != nil {
		return m
	}
	return t.Format("January 2006")
}

// ---------------------------------------------------------------- small text helpers

// niceName tidies a name typed in lower case ("musa fuel" becomes "Musa Fuel"); a name with capitals is left alone.
func niceName(s string) string {
	s = strings.Join(strings.Fields(strings.Trim(strings.TrimSpace(s), ".,;:!?\"'")), " ")
	if s == "" || s != strings.ToLower(s) {
		return s
	}
	parts := strings.Fields(s)
	for i, p := range parts {
		r := []rune(p)
		r[0] = []rune(strings.ToUpper(string(r[0])))[0]
		parts[i] = string(r)
	}
	return strings.Join(parts, " ")
}

func koboOfField(v string) int64 {
	v = strings.TrimSpace(v)
	if v == "" || v == "-" {
		return 0
	}
	k, err := finUsecase.ParseKobo(v)
	if err != nil {
		return 0
	}
	return int64(k)
}

func finAmount(kobo int64) finUsecase.Amount {
	return finUsecase.Amount{Kobo: finUsecase.Kobo(kobo), Set: true}
}

func sortedKeys(m map[string]int) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func entryCat(e finUsecase.EntryView) uint {
	if e.CategoryID == nil {
		return 0
	}
	return *e.CategoryID
}

func parseDateISO(s string) (time.Time, error) {
	return time.ParseInLocation("2006-01-02", s, timeutil.WAT)
}
