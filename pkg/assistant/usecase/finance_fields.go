package usecase

// The Finance Assistant, part 4: the building blocks of the Finance flows' questions (amount, account, category,
// day, note) and the helpers that fill them from a sentence.

import (
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	"gorm.io/gorm"
)

func init() {
	for k, v := range map[string]string{
		"payee": "Paid to", "amount": "Amount", "category": "Category", "account": "Account", "project": "Project", "source": "From",
		"from_account": "From account", "to_account": "To account", "spent": "Spent", "returned": "Handed back", "reason": "Reason", "entry": "Entry",
		"counted": "Counted", "target": "For", "purpose": "Purpose", "inperson": "Collected in person", "advance": "Advance", "received": "Money has arrived",
		"what": "Add", "label": "Called", "acctype": "Kind of account", "opening": "Opening balance", "month": "Month", "warning": "Warning",
	} {
		fieldTitles[k] = v
	}
}

var zeroWordRe = regexp.MustCompile(`^(0|none|nothing|nil|zero|no money|nothing at all|not a kobo|nill)$`)

// finAmountField asks for an amount in the words people use ("15k", "N15,000", "fifteen thousand"). The reading is
// kept as "₦15,000"; when it was a guess the question "Did you mean ...?" is kept in chk_<key> for the summary.
func finAmountField(key, prompt string, allowZero bool) fieldDef {
	return fieldDef{
		Key: key, Kind: model.KindText, Prompt: prompt,
		Why: "I need the exact amount. I read it as whole kobo, so nothing is lost to rounding.",
		Check: func(db *gorm.DB, v string, f fields) (string, error) {
			v = strings.TrimSpace(v)
			if allowZero && zeroWordRe.MatchString(normalise(v)) {
				delete(f, "chk_"+key)
				return "₦0", nil
			}
			m := readAmountAnswer(v)
			if m.Problem != "" {
				return "", errors.New(m.Problem)
			}
			if m.Sure {
				delete(f, "chk_"+key)
			} else {
				f["chk_"+key] = m.Ask
			}
			return formatNaira(m.Kobo), nil
		},
	}
}

// amountCheckLines are the summary lines about an amount that was only a guess.
func amountCheckLines(f fields, keys ...string) []string {
	var out []string
	for _, k := range keys {
		if ask := f["chk_"+k]; ask != "" {
			out = append(out, "Check the amount. "+ask+" If not, tell me the right one (for example “change the amount to 15k”).")
		}
	}
	return out
}

func accountOptions(db *gorm.DB, f fields) []model.Option {
	var out []model.Option
	for _, a := range finAccounts(finActor(db, f)) {
		out = append(out, model.Option{Value: choiceVal("a", a.ID), Label: a.Name})
	}
	return out
}

func noMatch(*gorm.DB, fields) []model.Option { return nil }

func finAccountField(key, prompt string, auto func(db *gorm.DB, f fields) (string, bool)) fieldDef {
	return fieldDef{
		Key: key, Kind: model.KindChoice, Prompt: prompt, Options: accountOptions, Match: noMatch, Auto: auto,
		Why: "Every naira sits in one account (cash, bank, petty cash or a named fund), so I need to know which.",
		Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
			if m := resolveAccounts(finAccounts(finActor(db, f)), typed); len(m) == 1 {
				return choiceVal("a", m[0].ID), true
			}
			return "", false
		},
	}
}

func finCategoryField(key, prompt, kind string, auto func(db *gorm.DB, f fields) (string, bool)) fieldDef {
	return fieldDef{
		Key: key, Kind: model.KindChoice, Prompt: prompt, Match: noMatch, Auto: auto,
		Why: "The category is how the books, the budgets and the report for the church group the money.",
		Options: func(db *gorm.DB, f fields) []model.Option {
			var out []model.Option
			for _, c := range finCategories(finActor(db, f), kind) {
				out = append(out, model.Option{Value: choiceVal("c", c.ID), Label: c.Name})
			}
			return out
		},
		Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
			if m := resolveCategories(finCategories(finActor(db, f), kind), typed); len(m) == 1 {
				return choiceVal("c", m[0].ID), true
			}
			return "", false
		},
	}
}

func finProjectField() fieldDef {
	return fieldDef{
		Key: "project", Kind: model.KindChoice, Prompt: "Is this for a project or event?", Optional: true, Silent: true, Match: noMatch,
		Options: func(db *gorm.DB, f fields) []model.Option {
			var out []model.Option
			for _, p := range finProjects(finActor(db, f)) {
				out = append(out, model.Option{Value: choiceVal("p", p.ID), Label: p.Name})
			}
			return out
		},
	}
}

func dayOptionsFinance(*gorm.DB, fields) []model.Option {
	return []model.Option{{Value: "today", Label: "Today"}, {Value: "yesterday", Label: "Yesterday"}}
}

func finDayField(prompt string) fieldDef {
	return fieldDef{Key: "date", Kind: model.KindDate, Prompt: prompt, Optional: true, Options: dayOptionsFinance, Check: checkFinDate,
		// said in a sentence without a day: today (unless the day that was said was refused: then ask again)
		Auto: func(db *gorm.DB, f fields) (string, bool) { return "today", f["said"] == "1" && f["date_bad"] == "" },
		Why:  "The day decides which month the entry belongs to. A closed month cannot be added to, and a day ahead is refused."}
}

func finNoteField(key, prompt string) fieldDef {
	return fieldDef{Key: key, Kind: model.KindText, Prompt: prompt, Optional: true, SkipLabel: "No note", Default: model.Skip, Check: checkName(200, "note")}
}

func finTextField(key, prompt string, max int, what string) fieldDef {
	return fieldDef{Key: key, Kind: model.KindText, Prompt: prompt, Check: checkName(max, what)}
}

// fieldDay turns the stored day ("today", "yesterday", 2026-10-12, empty) into 2026-10-12.
func fieldDay(v string) string {
	v = strings.TrimSpace(v)
	switch v {
	case "", model.Skip, "today":
		return finToday().Format("2006-01-02")
	case "yesterday":
		return finToday().AddDate(0, 0, -1).Format("2006-01-02")
	}
	return v
}

func noteOf(f fields) string {
	n := f["note"]
	if n == model.Skip {
		return ""
	}
	return trimTo(n, 255)
}

func trimTo(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// finSet fills one question from a sentence through the question's own check. It never leaves a wrong value:
// the check refuses what it cannot take, and the reason comes back as a line to show.
func finSet(db *gorm.DB, fl *flowDef, f fields, key, val string, isChoice, force bool) (bool, string) {
	fd, ok := fieldByKey(fl, key)
	if !ok || !applies(fd, f) {
		return false, ""
	}
	if _, set := f[key]; set && !force {
		return false, ""
	}
	saved, had := f[key]
	delete(f, key)
	var good bool
	var msg string
	if isChoice {
		good, msg, _ = apply(db, fd, f, "", val)
	} else {
		good, msg, _ = apply(db, fd, f, val, "")
	}
	if !good && had {
		f[key] = saved
	}
	return good, msg
}

// finSetAmount fills an amount question from a reading, remembering when it was only a guess.
func finSetAmount(db *gorm.DB, fl *flowDef, f fields, key string, m moneyRead) []string {
	if m.Problem != "" {
		return []string{m.Problem}
	}
	good, msg := finSet(db, fl, f, key, formatNaira(m.Kobo), false, true)
	if !good {
		if msg != "" {
			return []string{msg}
		}
		return nil
	}
	if !m.Sure {
		f["chk_"+key] = m.Ask
	}
	return nil
}

// accountFromWords picks the account the words name; ambiguity is reported as a line to show.
func accountFromWords(db *gorm.DB, fl *flowDef, f fields, key, words string, force bool) []string {
	if strings.TrimSpace(words) == "" {
		return nil
	}
	accts := finAccounts(finActor(db, f))
	m := resolveAccounts(accts, words)
	switch {
	case len(m) == 1:
		finSet(db, fl, f, key, choiceVal("a", m[0].ID), true, force)
	case len(m) > 1:
		var names []string
		for _, a := range m {
			names = append(names, a.Name)
		}
		f["noauto_"+key] = "1" // they named an account but it could be either: ask, do not guess
		return []string{"More than one account fits: " + strings.Join(names, ", ") + ". Tap the right one."}
	}
	return nil
}

func categoryFromWords(db *gorm.DB, fl *flowDef, f fields, key, words, kind string, force bool) {
	if strings.TrimSpace(words) == "" {
		return
	}
	cats := finCategories(finActor(db, f), kind)
	if m := resolveCategories(cats, words); len(m) == 1 {
		finSet(db, fl, f, key, choiceVal("c", m[0].ID), true, force)
	}
}

// usualCashAccount: "Cash on hand", else the first cash account, else the only account there is.
func usualCashAccount(accts []finAcct) (finAcct, bool) {
	for _, a := range accts {
		if strings.EqualFold(a.Name, "Cash on hand") {
			return a, true
		}
	}
	for _, a := range accts {
		if a.Type == "cash" {
			return a, true
		}
	}
	if len(accts) == 1 {
		return accts[0], true
	}
	return finAcct{}, false
}

// leftoverWords are the words of a sentence that are neither the amount nor a verb: used as the purpose hint.
func hintWords(text string) string {
	t := dateWordsRe.ReplaceAllString(text, " ")
	if m, ok := findMoney(t, false); ok {
		t = stripSpan(t, m)
	}
	return strings.Join(strings.Fields(t), " ")
}

func errf(format string, a ...interface{}) error { return fmt.Errorf(format, a...) }

var _ = finUsecase.IsFinance

// A note about WHY a quiet choice was made ("I used Cash on hand, the usual") is kept next to the value it
// explains, so it is shown only while that value is still the one in use.
func bindNote(f fields, field, text string) { f["note_"+field] = f[field] + "|" + text }

func notesFor(f fields, fieldKeys ...string) []string {
	var out []string
	for _, k := range fieldKeys {
		v := f["note_"+k]
		if i := strings.Index(v, "|"); i > 0 && v[:i] == f[k] && f[k] != "" {
			out = append(out, v[i+1:])
		}
	}
	return out
}
