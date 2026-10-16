package usecase

import (
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	"gorm.io/gorm"
)

func spanDays(a, b time.Time) int { return int(b.Sub(a).Hours()/24 + 0.5) }

// accountBalanceSum is the total of the balances of the active accounts of the given types.
func accountBalanceSum(db *gorm.DB, types ...string) (int64, []model.Account) {
	var accts []model.Account
	db.Where("type IN ? AND active = ?", types, true).Find(&accts)
	var total int64
	for _, a := range accts {
		total += balanceOf(db, a.ID)
	}
	return total, accts
}

// ---------------------------------------------------------------- budget_burn

// burnForecast works out when a budget runs out at the pace of the period so far. daysPassed is how many days
// of the period are over (today included), daysTotal how long the period is. ok is false when the budget will
// last (or nothing was spent yet).
func burnForecast(budget, spent int64, daysPassed, daysTotal int) (exhaustDay int, early int, ok bool) {
	if spent <= 0 || spent >= budget || daysPassed <= 0 {
		return 0, 0, false
	}
	exhaustDay = int(budget * int64(daysPassed) / spent)
	if exhaustDay < daysPassed {
		exhaustDay = daysPassed
	}
	if exhaustDay >= daysTotal {
		return exhaustDay, 0, false
	}
	return exhaustDay, daysTotal - exhaustDay, true
}

func checkBudgetBurn(c *checkCtx) []hit {
	var out []hit
	var budgets []model.Budget
	c.db.Where("scope = ?", model.ScopeCategory).Find(&budgets)
	cats := categoryNames(c.db)
	curMonth := c.today[:7]
	curYear := c.today[:4]
	for _, b := range budgets {
		if b.CategoryID == nil || (b.Period != curMonth && b.Period != curYear) {
			continue
		}
		start, total, ok := periodDays(b.Period, c.t)
		if !ok {
			continue
		}
		todayT, _ := time.Parse("2006-01-02", c.today)
		passed := spanDays(start, todayT) + 1
		minDays := int(c.p["min_days"])
		word := "month"
		if len(b.Period) == 4 {
			minDays, word = 30, "year"
		}
		if passed < minDays {
			continue
		}
		spent := budgetSpent(c.db, b)
		day, early, hot := burnForecast(b.AmountKobo, spent, passed, total)
		if !hot {
			continue
		}
		runOut := start.AddDate(0, 0, day-1).Format("2006-01-02")
		name := cats[*b.CategoryID]
		sev := model.SevWarning
		if day-passed <= 3 {
			sev = model.SevSerious
		}
		out = append(out, hit{Subject: fmt.Sprintf("cat:%d:%s", *b.CategoryID, b.Period), Severity: sev,
			Title: name + " budget may run out early",
			Why: fmt.Sprintf("At this pace the %s budget runs out around %s, %d %s before the %s ends. You have spent %s of %s in %d %s (about %s a day).",
				name, fmtDay(runOut), early, plural(early, "day", "days"), word, Kobo(spent).Format(), Kobo(b.AmountKobo).Format(), passed, plural(passed, "day", "days"), Kobo(spent/int64(passed)).Format()),
			Data: map[string]interface{}{"category_id": *b.CategoryID, "period": b.Period, "budget_kobo": b.AmountKobo, "spent_kobo": spent,
				"days_passed": passed, "days_total": total, "runs_out_on": runOut, "days_early": early}})
	}
	return out
}

// ---------------------------------------------------------------- cash_runway

func checkCashRunway(c *checkCtx) []hit {
	balance, _ := accountBalanceSum(c.db, model.AccountCash, model.AccountBank, model.AccountPetty)
	from := c.dayOffset(-29)
	var exp int64
	for _, f := range flows(c.db, "l.occurred_on >= ? AND l.occurred_on <= ?", from, c.today) {
		if f.K == model.LineExpense {
			exp += f.Total
		}
	}
	var adv, back sumRow
	c.db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0) AS s").Where("kind = ? AND occurred_on >= ? AND occurred_on <= ?", model.LineAdvance, from, c.today).Scan(&adv)
	c.db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0) AS s").Where("kind = ? AND occurred_on >= ? AND occurred_on <= ?", model.LineAdvanceReturn, from, c.today).Scan(&back)
	outflow := exp + maxInt64(0, adv.S-back.S)
	if outflow <= 0 {
		return nil
	}
	avg := outflow / 30
	if avg <= 0 {
		return nil
	}
	days := balance / avg
	if balance < 0 {
		days = 0
	}
	if days >= c.p["warn_days"] {
		return nil
	}
	sev := model.SevWarning
	if days < c.p["serious_days"] {
		sev = model.SevSerious
	}
	return []hit{{Subject: "all", Severity: sev, Title: fmt.Sprintf("Cash, bank and petty cash last about %d %s", days, plural(int(days), "day", "days")),
		Why: fmt.Sprintf("At the last 30 days' average of %s a day, the %s in cash, bank and petty cash lasts about %d %s (spent %s in the last 30 days).",
			Kobo(avg).Format(), Kobo(balance).Format(), days, plural(int(days), "day", "days"), Kobo(outflow).Format()),
		Data: map[string]interface{}{"balance_kobo": balance, "outflow_30_days_kobo": outflow, "daily_average_kobo": avg, "days_left": days}}}
}

// ---------------------------------------------------------------- duplicate_payment

func checkDuplicatePayment(c *checkCtx) []hit {
	rows := liveExpenseRows(c.db, c.dayOffset(-60), c.today)
	maxGap, pct := int(c.p["days"]), c.p["percent"]
	byPayee := map[string][]model.LedgerEntry{}
	for _, e := range rows {
		p := strings.ToLower(strings.TrimSpace(e.Counterparty))
		if p == "" || p == "unaccounted" {
			continue
		}
		byPayee[p] = append(byPayee[p], e)
	}
	var out []hit
	for _, list := range byPayee {
		for i := 0; i < len(list); i++ {
			for j := i + 1; j < len(list); j++ {
				a, b := list[i], list[j]
				hi := maxInt64(a.AmountKobo, b.AmountKobo)
				if absInt64(a.AmountKobo-b.AmountKobo)*100 > pct*hi {
					continue
				}
				gap := absInt(daysBetween(a.OccurredOn, b.OccurredOn))
				if gap > maxGap {
					continue
				}
				out = append(out, hit{Subject: fmt.Sprintf("dup:%d:%d", a.ID, b.ID), Severity: model.SevWarning,
					Title: "Possible duplicate payment to " + a.Counterparty,
					Why: fmt.Sprintf("You paid %s %s on %s (entry %d) and %s on %s (entry %d), %d %s apart. Payments to the same person for nearly the same amount that close together are sometimes entered twice.",
						a.Counterparty, Kobo(a.AmountKobo).Format(), fmtDay(a.OccurredOn), a.ID, Kobo(b.AmountKobo).Format(), fmtDay(b.OccurredOn), b.ID, gap, plural(gap, "day", "days")),
					Data: map[string]interface{}{"entry_a": a.ID, "entry_b": b.ID, "amount_a_kobo": a.AmountKobo, "amount_b_kobo": b.AmountKobo, "days_apart": gap}})
			}
		}
	}
	return out
}

// ---------------------------------------------------------------- unusual_amount

// unusualLimit is the highest amount that still looks normal for the earlier amounts: median plus multiple times
// the median absolute deviation (the deviation never counts as less than a tenth of the median, so a payee who
// always gets exactly the same amount does not make every small change look huge).
func unusualLimit(samples []int64, multiple int64) (med, mad, limit int64) {
	med = median(samples)
	mad = madOf(samples, med)
	if floor := med / 10; mad < floor {
		mad = floor
	}
	if mad < 1 {
		mad = 1
	}
	return med, mad, med + multiple*mad
}

func checkUnusualAmount(c *checkCtx) []hit {
	all := liveExpenseRows(c.db, c.dayOffset(-365), c.today)
	cats := categoryNames(c.db)
	minS, mult := int(c.p["min_samples"]), c.p["multiple"]
	cutoff := c.dayOffset(-int(c.p["lookback_days"]))
	var out []hit
	for idx, e := range all {
		if e.OccurredOn < cutoff || strings.EqualFold(strings.TrimSpace(e.Counterparty), "unaccounted") {
			continue
		}
		var payeeS, catS []int64
		for _, o := range all[:idx] {
			if strings.EqualFold(strings.TrimSpace(o.Counterparty), strings.TrimSpace(e.Counterparty)) {
				payeeS = append(payeeS, o.AmountKobo)
			}
			if e.CategoryID != nil && o.CategoryID != nil && *o.CategoryID == *e.CategoryID {
				catS = append(catS, o.AmountKobo)
			}
		}
		type cand struct {
			scope, who string
			s          []int64
		}
		cs := []cand{{"payee", "payments to " + e.Counterparty, payeeS}}
		if e.CategoryID != nil {
			cs = append(cs, cand{"category", "payments in " + cats[*e.CategoryID], catS})
		}
		scope, who, samples := "", "", []int64(nil)
		var med, mad, limit int64
		for _, cd := range cs {
			if len(cd.s) < minS {
				continue
			}
			m, d, l := unusualLimit(cd.s, mult)
			if e.AmountKobo > l {
				scope, who, samples, med, mad, limit = cd.scope, cd.who, cd.s, m, d, l
				break
			}
		}
		if scope == "" {
			continue
		}
		out = append(out, hit{Subject: fmt.Sprintf("line:%d", e.ID), Severity: model.SevWarning,
			Title: "Unusually large payment to " + e.Counterparty,
			Why: fmt.Sprintf("You paid %s to %s on %s (entry %d). The usual for %s is about %s (the median of %d earlier ones); anything above %s is far outside the normal range.",
				Kobo(e.AmountKobo).Format(), e.Counterparty, fmtDay(e.OccurredOn), e.ID, who, Kobo(med).Format(), len(samples), Kobo(limit).Format()),
			Data: map[string]interface{}{"entry": e.ID, "scope": scope, "amount_kobo": e.AmountKobo, "median_kobo": med, "mad_kobo": mad, "limit_kobo": limit, "samples": len(samples)}})
	}
	return out
}

// ---------------------------------------------------------------- receipt_missing

func checkReceiptMissing(c *checkCtx) []hit {
	var out []hit
	for _, e := range missingReceiptRows(c.db) {
		due := receiptDueOn(c.db, e)
		if due == "" || due >= c.today {
			continue
		}
		late := daysBetween(due, c.today)
		sev := model.SevWarning
		if int64(late) > c.p["serious_after_days"] {
			sev = model.SevSerious
		}
		out = append(out, hit{Subject: fmt.Sprintf("line:%d", e.ID), Severity: sev, Title: "Receipt missing for " + e.Counterparty,
			Why: fmt.Sprintf("The payment of %s to %s on %s (entry %d) still has no receipt photo. It was due on %s, %d %s ago.",
				Kobo(e.AmountKobo).Format(), e.Counterparty, fmtDay(e.OccurredOn), e.ID, fmtDay(due), late, plural(late, "day", "days")),
			Data: map[string]interface{}{"entry": e.ID, "amount_kobo": e.AmountKobo, "due_on": due, "days_late": late}})
	}
	return out
}

// ---------------------------------------------------------------- advance_overdue / retirement_mismatch

func checkAdvanceOverdue(c *checkCtx) []hit {
	var list []model.Advance
	c.db.Where("status IN ? AND due_on < ?", []string{model.AdvWaitingConfirm, model.AdvOpen}, c.today).Find(&list)
	var out []hit
	for _, a := range list {
		late := daysBetween(a.DueOn, c.today)
		sev := model.SevWarning
		if int64(late) > c.p["serious_after_days"] {
			sev = model.SevSerious
		}
		why := fmt.Sprintf("%s received %s on %s for \"%s\". It was due on %s, %d %s ago, and it has not been retired.",
			a.PersonName, Kobo(a.AmountKobo).Format(), fmtDay(a.GivenOn), a.Purpose, fmtDay(a.DueOn), late, plural(late, "day", "days"))
		out = append(out, hit{Subject: fmt.Sprintf("adv:%d", a.ID), Severity: sev, Title: a.PersonName + " is late retiring an advance", Why: why,
			Data: map[string]interface{}{"advance": a.ID, "person_id": a.PersonID, "amount_kobo": a.AmountKobo, "due_on": a.DueOn, "days_late": late}})
	}
	return out
}

func checkRetirementMismatch(c *checkCtx) []hit {
	var list []model.Retirement
	c.db.Where("status = ? AND diff_kobo <> 0", model.RetPending).Find(&list)
	var out []hit
	for _, r := range list {
		var a model.Advance
		if c.db.First(&a, r.AdvanceID).Error != nil {
			continue
		}
		tail := "more than was given"
		if r.DiffKobo > 0 {
			tail = "unaccounted for"
		}
		out = append(out, hit{Subject: fmt.Sprintf("ret:%d", r.ID), Severity: model.SevWarning, Title: a.PersonName + "'s advance report does not add up",
			Why: fmt.Sprintf("%s received %s, reports spending %s and handing back %s. That leaves %s %s.",
				a.PersonName, Kobo(a.AmountKobo).Format(), Kobo(r.SpentKobo).Format(), Kobo(r.ReturnedKobo).Format(), Kobo(absInt64(r.DiffKobo)).Format(), tail),
			Data: map[string]interface{}{"advance": a.ID, "retirement": r.ID, "advance_kobo": a.AmountKobo, "spent_kobo": r.SpentKobo, "returned_kobo": r.ReturnedKobo, "diff_kobo": r.DiffKobo}})
	}
	return out
}

// ---------------------------------------------------------------- restricted_misuse

type restrictedPool struct {
	AccountID uint
	RC, RP    *uint
	Total     int64
}

// reservedInAccount is the money in an account still kept aside for a purpose, leaving out pools that match the
// given category or project (spending on that purpose is what the money is for).
func reservedInAccount(db *gorm.DB, accountID uint, catID, projID *uint) (int64, []string) {
	var pools []restrictedPool
	db.Raw(`SELECT l.account_id AS account_id, l.restricted_category_id AS rc, l.restricted_project_id AS rp, SUM(l.amount_kobo) AS total
		FROM fin_ledger l WHERE l.account_id = ? AND l.kind = 'income' AND (l.restricted_category_id IS NOT NULL OR l.restricted_project_id IS NOT NULL)
		AND NOT EXISTS (SELECT 1 FROM fin_ledger x WHERE x.reverses_id = l.id)
		GROUP BY l.account_id, l.restricted_category_id, l.restricted_project_id`, accountID).Scan(&pools)
	var reserved int64
	var names []string
	for _, p := range pools {
		if (p.RC != nil && catID != nil && *p.RC == *catID) || (p.RP != nil && projID != nil && *p.RP == *projID) {
			continue
		}
		left := p.Total - spentOnTag(db, p.RC, p.RP)
		if left <= 0 {
			continue
		}
		reserved += left
		var nm string
		if p.RC != nil {
			var cat model.Category
			db.First(&cat, *p.RC)
			nm = cat.Name
		} else if p.RP != nil {
			var pr model.Project
			db.First(&pr, *p.RP)
			nm = pr.Name
		}
		names = append(names, nm)
	}
	return reserved, names
}

func checkRestrictedMisuse(c *checkCtx) []hit {
	var ids []uint
	c.db.Raw(`SELECT DISTINCT account_id FROM fin_ledger WHERE kind = 'income' AND (restricted_category_id IS NOT NULL OR restricted_project_id IS NOT NULL)`).Scan(&ids)
	var out []hit
	for _, id := range ids {
		reserved, names := reservedInAccount(c.db, id, nil, nil)
		bal := balanceOf(c.db, id)
		if reserved <= 0 || bal >= reserved {
			continue
		}
		var a model.Account
		c.db.First(&a, id)
		out = append(out, hit{Subject: fmt.Sprintf("acct:%d", id), Severity: model.SevSerious, Title: "Money given for a special purpose has been spent elsewhere",
			Why: fmt.Sprintf("%s holds %s, but %s of it was given only for %s. %s of that money has been spent on other things.",
				a.Name, Kobo(bal).Format(), Kobo(reserved).Format(), strings.Join(names, ", "), Kobo(reserved-bal).Format()),
			Data: map[string]interface{}{"account": id, "balance_kobo": bal, "reserved_kobo": reserved, "short_kobo": reserved - bal}})
	}
	return out
}

// ---------------------------------------------------------------- category_over_budget

func checkOverBudget(c *checkCtx) []hit {
	var budgets []model.Budget
	c.db.Order("id").Find(&budgets)
	cats := categoryNames(c.db)
	var out []hit
	for _, b := range budgets {
		name, word := "", ""
		switch {
		case b.Scope == model.ScopeProject && b.ProjectID != nil:
			var p model.Project
			c.db.First(&p, *b.ProjectID)
			name, word = p.Name, "the project"
		case b.Scope == model.ScopeCategory && b.CategoryID != nil:
			name, word = cats[*b.CategoryID], b.Period
			// only the current month, the current year, and past months not yet closed
			if len(b.Period) == 7 && b.Period < c.today[:7] && monthClosed(c.db, b.Period) {
				continue
			}
			if len(b.Period) == 7 && b.Period > c.today[:7] {
				continue
			}
			if len(b.Period) == 4 && b.Period != c.today[:4] {
				continue
			}
		default:
			continue
		}
		spent := budgetSpent(c.db, b)
		if spent <= b.AmountKobo {
			continue
		}
		pct := 0
		if b.AmountKobo > 0 {
			pct = int(spent * 100 / b.AmountKobo)
		}
		sev := model.SevWarning
		if int64(pct) >= c.p["serious_percent"] {
			sev = model.SevSerious
		}
		out = append(out, hit{Subject: fmt.Sprintf("bud:%d", b.ID), Severity: sev, Title: name + " is over budget",
			Why: fmt.Sprintf("You have spent %s against the %s budget of %s for %s: %s over (%d%% of the budget).",
				Kobo(spent).Format(), name, Kobo(b.AmountKobo).Format(), word, Kobo(spent-b.AmountKobo).Format(), pct),
			Data: map[string]interface{}{"budget": b.ID, "spent_kobo": spent, "budget_kobo": b.AmountKobo, "over_kobo": spent - b.AmountKobo, "percent": pct}})
	}
	return out
}

// ---------------------------------------------------------------- odd_timing

func checkOddTiming(c *checkCtx) []hit {
	from, to := int(c.p["from_hour"]), int(c.p["to_hour"])
	since := c.t.AddDate(0, 0, -int(c.p["lookback_days"]))
	var lines []model.LedgerEntry
	c.db.Where("created_at >= ? AND created_at <= ? AND kind <> ?", since, c.t, model.LineOpening).Order("id").Find(&lines)
	var out []hit
	for _, e := range lines {
		ct := e.CreatedAt.In(wat)
		h := ct.Hour()
		if !(h >= from || h < to) {
			continue
		}
		out = append(out, hit{Subject: fmt.Sprintf("late:%d", e.ID), Severity: model.SevInfo, Title: "Entry made late at night",
			Why: fmt.Sprintf("Entry %d (%s %s, %s) was recorded at %s on %s Nigerian time, between %02d:00 and %02d:00, by %s.",
				e.ID, e.Kind, Kobo(e.AmountKobo).Format(), e.Counterparty, ct.Format("15:04"), ct.Format("2006-01-02"), from, to, e.CreatedByName),
			Data: map[string]interface{}{"entry": e.ID, "time": ct.Format("2006-01-02 15:04"), "by": e.CreatedByName}})
	}
	var attempts []model.Audit
	c.db.Where("action = ? AND created_at >= ? AND created_at <= ?", "closed_month_attempt", since, c.t).Order("id").Find(&attempts)
	for _, a := range attempts {
		ct := a.CreatedAt.In(wat)
		out = append(out, hit{Subject: fmt.Sprintf("attempt:%d", a.ID), Severity: model.SevWarning, Title: "Someone tried to back-date into a closed month",
			Why:  fmt.Sprintf("On %s at %s %s %s. It was refused and nothing was recorded.", ct.Format("2006-01-02"), ct.Format("15:04"), a.UserName, a.Details),
			Data: map[string]interface{}{"audit": a.ID, "by": a.UserName}})
	}
	return out
}

// ---------------------------------------------------------------- reversal_cluster

func checkReversalCluster(c *checkCtx) []hit {
	since := c.t.AddDate(0, 0, -int(c.p["days"]))
	var rows []struct {
		UserID   uint
		UserName string
		N        int
	}
	c.db.Model(&model.Audit{}).Select("user_id, MAX(user_name) AS user_name, COUNT(*) AS n").Where("action = ? AND created_at >= ? AND created_at <= ?", "reversal", since, c.t).Group("user_id").Scan(&rows)
	var out []hit
	for _, r := range rows {
		if int64(r.N) < c.p["min_count"] {
			continue
		}
		out = append(out, hit{Subject: fmt.Sprintf("user:%d", r.UserID), Severity: model.SevWarning, Title: r.UserName + " made several reversals",
			Why:  fmt.Sprintf("%s made %d reversals in the last %d days. One or two corrections are normal; several close together are worth a look.", r.UserName, r.N, c.p["days"]),
			Data: map[string]interface{}{"user": r.UserID, "reversals": r.N, "days": c.p["days"]}})
	}
	return out
}

// ---------------------------------------------------------------- month_end_prep

// monthsNeedingClose lists the months the Steward should be getting ready to close: months that ended but were
// not closed (and have entries), and the current month from fromDay on.
func monthsNeedingClose(db *gorm.DB, t time.Time, fromDay int64) []string {
	cur := t.In(wat).Format("2006-01")
	var months []string
	db.Model(&model.LedgerEntry{}).Distinct().Where("month < ?", cur).Order("month").Pluck("month", &months)
	var out []string
	for _, m := range months {
		if !monthClosed(db, m) {
			out = append(out, m)
		}
	}
	if int64(t.In(wat).Day()) >= fromDay {
		out = append(out, cur)
	}
	return out
}

func checkMonthEnd(c *checkCtx) []hit {
	var out []hit
	for _, m := range monthsNeedingClose(c.db, c.t, c.p["from_day"]) {
		cl := buildChecklist(c.db, m)
		if cl.OpenItems == 0 {
			continue
		}
		sev, lead := model.SevInfo, fmt.Sprintf("%s is nearly over.", monthLabel(m))
		if cl.Ended {
			sev, lead = model.SevWarning, fmt.Sprintf("%s has ended but is not closed.", monthLabel(m))
		}
		out = append(out, hit{Subject: "month:" + m, Severity: sev,
			Title: fmt.Sprintf("%d %s to fix before closing %s", cl.OpenItems, plural(cl.OpenItems, "thing", "things"), monthLabel(m)),
			Why:   lead + " " + strings.Join(checklistWarnings(cl), " "),
			Data:  map[string]interface{}{"month": m, "open_items": cl.OpenItems}})
	}
	return out
}

// ---------------------------------------------------------------- allocation_pace

func checkAllocationPace(c *checkCtx) []hit {
	var allocs []model.Allocation
	c.db.Where("received = ?", true).Find(&allocs)
	cur := c.today[:7]
	var out []hit
	for _, a := range allocs {
		bf, bt, ok := periodMonths(a.Period)
		if !ok || cur < bf || cur > bt || a.AmountKobo <= 0 {
			continue
		}
		start := bf + "-01"
		end := lastDayOfMonth(bt)
		span := daysBetween(start, end) + 1
		passedDays := daysBetween(start, c.today) + 1
		passedPct := passedDays * 100 / span
		used := spentInMonths(c.db, bf, bt)
		usedPct := int(used * 100 / a.AmountKobo)
		if int64(usedPct-passedPct) <= c.p["margin"] {
			continue
		}
		sev := model.SevWarning
		if int64(usedPct-passedPct) > 2*c.p["margin"] {
			sev = model.SevSerious
		}
		out = append(out, hit{Subject: fmt.Sprintf("alloc:%d", a.ID), Severity: sev, Title: "The church allocation is being used faster than the period passes",
			Why: fmt.Sprintf("You have used %d%% of the %s allocation (%s of %s), but only %d%% of the period has passed.",
				usedPct, a.Period, Kobo(used).Format(), Kobo(a.AmountKobo).Format(), passedPct),
			Data: map[string]interface{}{"allocation": a.ID, "used_percent": usedPct, "period_percent": passedPct, "used_kobo": used, "amount_kobo": a.AmountKobo}})
	}
	return out
}

// ---------------------------------------------------------------- large_payment / account_low (off by default)

func checkLargePayment(c *checkCtx) []hit {
	var out []hit
	for _, e := range liveExpenseRows(c.db, c.dayOffset(-int(c.p["lookback_days"])), c.today) {
		if e.AmountKobo < c.p["threshold_kobo"] {
			continue
		}
		out = append(out, hit{Subject: fmt.Sprintf("line:%d", e.ID), Severity: model.SevInfo, Title: "Large payment to " + e.Counterparty,
			Why:  fmt.Sprintf("You paid %s to %s on %s (entry %d). You asked to be told about any payment of %s or more.", Kobo(e.AmountKobo).Format(), e.Counterparty, fmtDay(e.OccurredOn), e.ID, Kobo(c.p["threshold_kobo"]).Format()),
			Data: map[string]interface{}{"entry": e.ID, "amount_kobo": e.AmountKobo, "threshold_kobo": c.p["threshold_kobo"]}})
	}
	return out
}

func checkAccountLow(c *checkCtx) []hit {
	var accts []model.Account
	c.db.Where("active = ?", true).Find(&accts)
	var out []hit
	for _, a := range accts {
		bal := balanceOf(c.db, a.ID)
		if bal >= c.p["floor_kobo"] {
			continue
		}
		out = append(out, hit{Subject: fmt.Sprintf("acct:%d", a.ID), Severity: model.SevWarning, Title: a.Name + " is low",
			Why:  fmt.Sprintf("%s holds %s, which is below the floor of %s you set.", a.Name, Kobo(bal).Format(), Kobo(c.p["floor_kobo"]).Format()),
			Data: map[string]interface{}{"account": a.ID, "balance_kobo": bal, "floor_kobo": c.p["floor_kobo"]}})
	}
	return out
}

// ---------------------------------------------------------------- confirm_not_answered

// checkConfirmNotAnswered: a confirm link was made for a voucher or advance slip, a few days passed and the payee
// has not answered (the link is still waiting or ran out). An answer, a dispute, or a newer link that has not had its
// days yet, clears it. A link the Steward took back is not flagged.
func checkConfirmNotAnswered(c *checkCtx) []hit {
	wait := int(c.p["wait_days"])
	cut := c.t.UTC().AddDate(0, 0, -wait)
	var links []model.ConfirmLink
	c.db.Raw(`SELECT l.* FROM fin_confirm_links l
		WHERE l.created_at <= ? AND l.id = (SELECT MAX(x.id) FROM fin_confirm_links x WHERE x.doc_kind = l.doc_kind AND x.subject_id = l.subject_id)
		ORDER BY l.id`, cut).Scan(&links)
	var out []hit
	for _, l := range links {
		if l.Status != model.ConfirmOpen && l.Status != model.ConfirmExpired {
			continue
		}
		// An earlier link that was confirmed already settles the document.
		if a := answeredLink(c.db, l.DocKind, l.SubjectID); a != nil && a.Status == model.ConfirmConfirmed {
			continue
		}
		f, err := loadFacts(c.db, l.DocKind, l.SubjectID, false)
		if err != nil || f.Reversed {
			continue
		}
		var is model.DocumentIssue
		if c.db.First(&is, l.IssueID).Error != nil {
			continue
		}
		kindWord := "Voucher"
		if l.DocKind == model.DocAdvance {
			kindWord = "Advance slip"
		}
		days := int(c.t.UTC().Sub(l.CreatedAt).Hours() / 24)
		why := fmt.Sprintf("The confirm link for %s %s (%s) was made %d %s ago and %s has not answered it.",
			kindWord, is.Number, Kobo(f.AmountKobo).Format(), days, plural(days, "day", "days"), f.PartyName)
		out = append(out, hit{Subject: fmt.Sprintf("cfm:%s:%d", l.DocKind, l.SubjectID), Severity: model.SevInfo,
			Title: fmt.Sprintf("%s %s to %s was not confirmed after %d days", kindWord, is.Number, f.PartyName, wait), Why: why,
			Data: map[string]interface{}{"doc_kind": l.DocKind, "subject_id": l.SubjectID, "number": is.Number, "days": days}})
	}
	return out
}
