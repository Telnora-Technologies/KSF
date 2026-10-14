package usecase

// Small read-only helper for the Finance Assistant (pkg/assistant/usecase/finance_*.go). It applies the SAME
// rules as the Steward's private warnings (duplicate payment, unusual amount, with the Steward's own limits and
// switches) to a payment that has not been saved yet, so the Assistant can say "You paid Musa N15,000 on
// Tuesday. Same again?" before the Yes. It writes nothing.

import (
	"github.com/ksf-service/pkg/finance/model"
	"strings"

	userModel "github.com/ksf-service/pkg/users/model"
)

// PaymentPrecheck is what the two rules found for a payment about to be recorded. Empty fields mean "nothing found".
type PaymentPrecheck struct {
	// a very similar earlier payment to the same payee
	DuplicateEntry   uint
	DuplicateOn      string // YYYY-MM-DD
	DuplicateAmount  int64  // kobo
	DuplicateGapDays int

	// the amount is far above the usual
	UnusualScope   string // "payee" or "category"
	UnusualWho     string // "payments to Musa Fuel" / "payments in Transport"
	UnusualMedian  int64
	UnusualLimit   int64
	UnusualSamples int
}

// PrecheckPayment looks at the earlier payments only. A switched-off check says nothing.
func PrecheckPayment(actor userModel.Users, payee string, amountKobo int64, categoryID uint) (PaymentPrecheck, error) {
	var out PaymentPrecheck
	if err := requireFinance(actor); err != nil {
		return out, err
	}
	payee = strings.TrimSpace(payee)
	if payee == "" || amountKobo <= 0 {
		return out, nil
	}
	db := dbh()
	t := now()
	todayStr := t.In(wat).Format("2006-01-02")
	offset := func(days int) string { return t.In(wat).AddDate(0, 0, days).Format("2006-01-02") }

	if d := findDef("duplicate_payment"); d != nil {
		if enabled, p := loadCheckSetting(db, d); enabled {
			maxGap, pct := int(p["days"]), p["percent"]
			for _, e := range liveExpenseRows(db, offset(-60), todayStr) {
				if !strings.EqualFold(strings.TrimSpace(e.Counterparty), payee) {
					continue
				}
				hi := maxInt64(e.AmountKobo, amountKobo)
				if hi == 0 || absInt64(e.AmountKobo-amountKobo)*100 > pct*hi {
					continue
				}
				gap := absInt(daysBetween(e.OccurredOn, todayStr))
				if gap > maxGap {
					continue
				}
				// the most recent one wins
				if out.DuplicateEntry == 0 || e.OccurredOn >= out.DuplicateOn {
					out.DuplicateEntry, out.DuplicateOn, out.DuplicateAmount, out.DuplicateGapDays = e.ID, e.OccurredOn, e.AmountKobo, gap
				}
			}
		}
	}

	if d := findDef("unusual_amount"); d != nil {
		if enabled, p := loadCheckSetting(db, d); enabled {
			minS, mult := int(p["min_samples"]), p["multiple"]
			all := liveExpenseRows(db, offset(-365), todayStr)
			var payeeS, catS []int64
			for _, o := range all {
				if strings.EqualFold(strings.TrimSpace(o.Counterparty), "unaccounted") {
					continue
				}
				if strings.EqualFold(strings.TrimSpace(o.Counterparty), payee) {
					payeeS = append(payeeS, o.AmountKobo)
				}
				if categoryID != 0 && o.CategoryID != nil && *o.CategoryID == categoryID {
					catS = append(catS, o.AmountKobo)
				}
			}
			names := categoryNames(db)
			type cand struct {
				scope, who string
				s          []int64
			}
			cs := []cand{{"payee", "payments to " + payee, payeeS}}
			if categoryID != 0 {
				cs = append(cs, cand{"category", "payments in " + names[categoryID], catS})
			}
			for _, cd := range cs {
				if len(cd.s) < minS {
					continue
				}
				m, _, l := unusualLimit(cd.s, mult)
				if amountKobo > l {
					out.UnusualScope, out.UnusualWho, out.UnusualMedian, out.UnusualLimit, out.UnusualSamples = cd.scope, cd.who, m, l, len(cd.s)
					break
				}
			}
		}
	}
	return out, nil
}

// OpenWarningByID finds one warning (any status) for "why did you flag that".
func OpenWarningByID(actor userModel.Users, id uint) (WarningView, bool, error) {
	list, err := ListWarnings(actor, "all")
	if err != nil {
		return WarningView{}, false, err
	}
	for _, w := range list {
		if w.ID == id {
			return w, true, nil
		}
	}
	return WarningView{}, false, nil
}

// EntryByID finds one ledger line, so the Assistant can say what a "reverse #123" would reverse.
func EntryByID(actor userModel.Users, id uint) (EntryView, bool, error) {
	if err := requireFinance(actor); err != nil {
		return EntryView{}, false, err
	}
	db := dbh()
	var rows []model.LedgerEntry
	db.Where("id = ?", id).Limit(1).Find(&rows)
	if len(rows) == 0 {
		return EntryView{}, false, nil
	}
	return viewsFor(db, rows)[0], true, nil
}
