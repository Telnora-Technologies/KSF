package usecase

// The Finance Assistant, part 3: the "smart entry" behaviour, all explainable and rule-based (no AI).
//   - suggestions from the books: the usual category and account for a payee ("the last 3 payments to Musa were
//     Transport"), or from the purpose words ("fuel" is Transport);
//   - the checks before the Yes: a possible duplicate ("You paid Musa N15,000 on Tuesday. Same again?"), an unusual
//     amount (the Steward's own warning rule and limits), an account that would go below zero or a budget that would
//     be passed (with the numbers), a closed month;
//   - clarifying questions when two payees or accounts fit the words.
// Every line says why, with the numbers.

import (
	"fmt"
	"sort"
	"strings"

	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// payeeEntries lists the earlier payments to a payee, newest first (reversed ones are left out).
func payeeEntries(act userModel.Users, payee string, limit int) []finUsecase.EntryView {
	payee = strings.TrimSpace(payee)
	if payee == "" {
		return nil
	}
	page, err := finUsecase.ListLedger(act, finUsecase.LedgerFilter{Kind: "expense", Q: payee, Limit: 200})
	if err != nil {
		return nil
	}
	var out []finUsecase.EntryView
	for _, e := range page.Items {
		if e.Reversed || !strings.EqualFold(strings.TrimSpace(e.Counterparty), payee) {
			continue
		}
		out = append(out, e)
		if limit > 0 && len(out) >= limit {
			break
		}
	}
	return out
}

// knownPayees lists the distinct payees (as first written) that contain the words, newest first.
func knownPayees(act userModel.Users, frag string) []string {
	frag = strings.TrimSpace(frag)
	if frag == "" {
		return nil
	}
	page, err := finUsecase.ListLedger(act, finUsecase.LedgerFilter{Kind: "expense", Q: frag, Limit: 200})
	if err != nil {
		return nil
	}
	seen := map[string]bool{}
	var out []string
	for _, e := range page.Items {
		name := strings.TrimSpace(e.Counterparty)
		key := strings.ToLower(name)
		if name == "" || seen[key] || key == "unaccounted" {
			continue
		}
		seen[key] = true
		out = append(out, name)
	}
	return out
}

// checkPayee reads the name of the person or shop paid. A name that exactly matches an earlier payee takes its
// spelling; one word that fits exactly one earlier payee takes that payee; one word that fits several asks which.
func checkPayee(db *gorm.DB, v string, f fields) (string, error) {
	name := niceName(v)
	if len([]rune(name)) < 2 {
		return "", fmt.Errorf("Please type who was paid (at least 2 letters).")
	}
	if len([]rune(name)) > 120 {
		return "", fmt.Errorf("That name is too long: keep it under 120 characters.")
	}
	known := knownPayees(finActor(db, f), name)
	var contains []string
	for _, k := range known {
		if strings.EqualFold(k, name) {
			return k, nil
		}
		if len(strings.Fields(name)) == 1 && containsWholeWord(k, name) {
			contains = append(contains, k)
		}
	}
	switch {
	case len(contains) == 1:
		return contains[0], nil
	case len(contains) > 1:
		if len(contains) > 4 {
			contains = contains[:4]
		}
		return "", fmt.Errorf("I know more than one payee like that: %s. Type the full name of the one you mean (or a different name for a new payee).", strings.Join(contains, ", "))
	}
	return name, nil
}

func containsWholeWord(s, w string) bool {
	for _, t := range strings.Fields(normalise(s)) {
		if t == normalise(w) {
			return true
		}
	}
	return false
}

// historyHint is what the earlier payments to a payee suggest.
type historyHint struct {
	CatID, AcctID     uint
	CatName, AcctName string
	N                 int
	Allsame           bool
}

func payeeHint(act userModel.Users, payee string) (historyHint, bool) {
	list := payeeEntries(act, payee, 3)
	if len(list) == 0 {
		return historyHint{}, false
	}
	h := historyHint{N: len(list), Allsame: true}
	counts := map[uint]int{}
	for i, e := range list {
		if e.CategoryID != nil {
			counts[*e.CategoryID]++
			if i == 0 {
				h.CatID, h.CatName = *e.CategoryID, e.CategoryName
			} else if *e.CategoryID != entryCat(list[0]) {
				h.Allsame = false
			}
		}
	}
	best := 0
	for id, n := range counts {
		if n > best {
			best, h.CatID = n, id
			for _, e := range list {
				if e.CategoryID != nil && *e.CategoryID == id {
					h.CatName = e.CategoryName
					break
				}
			}
		}
	}
	h.AcctID, h.AcctName = list[0].AccountID, list[0].AccountName
	return h, true
}

// ---------------------------------------------------------------- checks before the Yes

func receiptLine(act userModel.Users, date string, kobo int64) string {
	set, err := finUsecase.GetSettings(act)
	if err != nil {
		return ""
	}
	days := set["receipt_days_small"]
	if kobo >= set["receipt_large_threshold_kobo"] {
		days = set["receipt_days_large"]
	}
	if date == "" || date == "today" || date == "-" {
		date = finToday().Format("2006-01-02")
	}
	d, err := parseDate(date)
	if err != nil {
		return ""
	}
	t := finDayAdd(d, int(days))
	return fmt.Sprintf("Remember the receipt: the photo is due by %s (%d days after a payment of this size).", prettyDate(t), days)
}

func finDayAdd(date string, days int) string {
	t, err := parseDateISO(date)
	if err != nil {
		return date
	}
	return t.AddDate(0, 0, days).Format("2006-01-02")
}

// warnPay is the list of remarks shown under a payment's summary.
func warnPay(db *gorm.DB, f fields) []string {
	act := finActor(db, f)
	var w []string
	kobo := koboOfField(f["amount"])
	payee := f["payee"]
	catID, _ := choiceID("c", f["category"])
	acctID, _ := choiceID("a", f["account"])
	projID, _ := choiceID("p", f["project"])
	if kobo > 0 && payee != "" {
		if pc, err := finUsecase.PrecheckPayment(act, payee, kobo, catID); err == nil {
			if pc.DuplicateEntry != 0 {
				w = append(w, fmt.Sprintf("You paid %s %s %s (entry #%d). Same again? If this is a mistake, say Cancel.", payee, formatNaira(pc.DuplicateAmount), prettyDay(pc.DuplicateOn), pc.DuplicateEntry))
			}
			if pc.UnusualScope != "" {
				w = append(w, fmt.Sprintf("%s is far above the usual for %s (about %s from %d earlier ones; anything above %s looks unusual).",
					formatNaira(kobo), pc.UnusualWho, formatNaira(pc.UnusualMedian), pc.UnusualSamples, formatNaira(pc.UnusualLimit)))
			}
		}
	}
	if kobo > 0 && catID != 0 && acctID != 0 {
		if ca, err := finUsecase.CheckCanAfford(act, finUsecase.CanAffordIn{Amount: finAmount(kobo), CategoryID: catID, AccountID: acctID, ProjectID: projID}); err == nil {
			for _, n := range ca.Notes {
				if strings.Contains(n, "below zero") || strings.Contains(n, "over its") || strings.Contains(n, "over its budget") || strings.Contains(n, "only for") ||
					strings.Contains(n, "allocation") || strings.Contains(n, "Other accounts hold") || strings.Contains(n, "switched off") {
					w = append(w, n)
				}
			}
		}
	}
	return w
}

// ---------------------------------------------------------------- the words of the history in a sentence

func joinAnd(parts []string) string { return joinWords(parts) }

func sortStrings(s []string) []string { sort.Strings(s); return s }
