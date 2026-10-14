package usecase

// The Finance Assistant, part 8: the look-ups. They change nothing, so they need no Yes. They answer in plain
// words with the naira sign, and say where a number comes from.

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func financeLookupFlows() []flowDef {
	return []flowDef{
		summaryLookup(), balanceLookup(), spentLookup(), budgetLeftLookup(), heldLookup(), overdueLookup(), receiptsLookup(), paymentsToLookup(),
		monthLookup(), allocationUsedLookup(), warningsLookup(), whyLookup(), affordLookup(), forecastLookup(), beforeCloseLookup(), churchReportLookup(), helpLookup(),
	}
}

// ---------------------------------------------------------------- shared pieces

func allOption(label string) model.Option { return model.Option{Value: "all", Label: label} }

// lookupCategoryField is a category question that also accepts "all".
func lookupCategoryField(prompt string) fieldDef {
	fd := finCategoryField("category", prompt, "expense", nil)
	opts := fd.Options
	fd.Options = func(db *gorm.DB, f fields) []model.Option {
		return append([]model.Option{allOption("All categories")}, opts(db, f)...)
	}
	fd.Optional, fd.Default, fd.SkipLabel = false, "all", ""
	return fd
}

func lookupAccountField(prompt string) fieldDef {
	fd := finAccountField("account", prompt, nil)
	opts := fd.Options
	fd.Options = func(db *gorm.DB, f fields) []model.Option {
		return append([]model.Option{allOption("All accounts")}, opts(db, f)...)
	}
	fd.Default = "all"
	return fd
}

func lookupPeriodField(prompt, def string) fieldDef {
	return fieldDef{Key: "period", Kind: model.KindText, Prompt: prompt, Default: def,
		Check: func(db *gorm.DB, v string, f fields) (string, error) {
			if p := readPeriod(v); p.OK {
				return v, nil
			}
			return "", fmt.Errorf("I did not catch the period. Say “this month”, “last month”, October, “this year” or Q4.")
		}}
}

func pickCategory(act userModel.Users, f fields) (id uint, name string, all bool) {
	if v := f["category"]; v == "" || v == "all" || v == model.Skip {
		return 0, "", true
	}
	id, _ = choiceID("c", f["category"])
	return id, catName(finCategories(act, "expense"), id), false
}

func pickAccount(act userModel.Users, f fields) (id uint, name string, all bool) {
	if v := f["account"]; v == "" || v == "all" || v == model.Skip {
		return 0, "", true
	}
	id, _ = choiceID("a", f["account"])
	return id, accountName(finAccounts(act), id), false
}

func periodOf(f fields, def string) periodRead {
	if p := readPeriod(f["period"]); p.OK {
		return p
	}
	return readPeriod(def)
}

func fillLookupPeriod(f fields, text string) {
	if p := readPeriod(text); p.OK {
		f["period"] = text
	}
}

func finBullets(lines []string, max int) []string {
	if len(lines) > max {
		more := len(lines) - max
		lines = append(lines[:max:max], fmt.Sprintf("…and %d more.", more))
	}
	return lines
}

// ---------------------------------------------------------------- what needs me today

func summaryLookup() flowDef {
	return flowDef{
		ID: "fin-summary", Title: "What needs me today?", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			s, err := finUsecase.GetSummary(actor)
			if err != nil {
				return result{}, err
			}
			line, n := stewardLine(s)
			if n == 0 {
				return result{Messages: []string{"Nothing needs you today. No warnings, no receipts to chase, no advances overdue."}}, nil
			}
			msgs := []string{line}
			var follow []model.Option
			if s.Warnings.Total > 0 {
				follow = append(follow, model.Option{Value: "warn", Label: "Show my warnings", Flow: "fin-warnings"})
			}
			if s.ReceiptsMissing > 0 {
				follow = append(follow, model.Option{Value: "rec", Label: "Which receipts are missing?", Flow: "fin-receipts"})
			}
			if s.AdvancesOverdue > 0 {
				follow = append(follow, model.Option{Value: "over", Label: "What is overdue?", Flow: "fin-overdue"})
			}
			return result{Messages: msgs, Follow: follow}, nil
		},
	}
}

// ---------------------------------------------------------------- balances

func balanceLookup() flowDef {
	fl := flowDef{
		ID: "fin-balance", Title: "How much do we have?", Who: financeWho,
		Fields: []fieldDef{lookupAccountField("Which account? Tap one, or all.")},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			fl := findFlow("fin-balance")
			return accountFromWords(db, fl, f, "account", text, false)
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			accts := finAccounts(actor)
			if len(accts) == 0 {
				return result{Messages: []string{"There is no account yet. Say, for example: add an account called Cash on hand."}}, nil
			}
			if id, name, all := pickAccount(actor, f); !all {
				for _, a := range accts {
					if a.ID == id {
						return result{Messages: []string{fmt.Sprintf("%s has %s.", name, formatNaira(a.Balance))}}, nil
					}
				}
			}
			var total int64
			msgs := []string{}
			for _, a := range accts {
				total += a.Balance
				msgs = append(msgs, fmt.Sprintf("• %s: %s", a.Name, formatNaira(a.Balance)))
			}
			d, err := finUsecase.GetDashboard(actor)
			head := fmt.Sprintf("In total we have %s.", formatNaira(total))
			if err == nil {
				head += fmt.Sprintf(" This month %s came in and %s went out.", d.MonthIn, d.MonthOut)
			}
			return result{Messages: append([]string{head}, msgs...)}, nil
		},
	}
	return fl
}

// ---------------------------------------------------------------- how much have we spent

func spentLookup() flowDef {
	fl := flowDef{
		ID: "fin-spent", Title: "How much have we spent?", Who: financeWho,
		Fields: []fieldDef{
			lookupCategoryField("On which category? Tap one, or all."),
			lookupPeriodField("For which period? Say “this month”, October, or “this year”.", "this month"),
			{Key: "which", Kind: model.KindChoice, Prompt: "Spending or money in?", Silent: true, Default: "spent", Match: noMatch,
				Options: func(*gorm.DB, fields) []model.Option {
					return []model.Option{{Value: "spent", Label: "Spending"}, {Value: "income", Label: "Money in"}}
				}},
		},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			fl := findFlow("fin-spent")
			categoryFromWords(db, fl, f, "category", text, "expense", false)
			fillLookupPeriod(f, text)
			if regexp.MustCompile(`(?i)\b(came in|come in|coming in|received|income|raised|collected|money in|brought in|donations?|contributions?)\b`).MatchString(text) {
				f["which"] = "income"
			}
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			p := periodOf(f, "this month")
			var inc, exp []finUsecase.CategoryTotal
			var incK, expK int64
			if p.Kind == "month" {
				st, err := finUsecase.MonthlyStatement(actor, p.Month)
				if err != nil {
					return result{}, err
				}
				inc, exp, incK, expK = st.Income, st.Expenses, st.IncomeKobo, st.ExpensesKobo
			} else {
				bc, err := finUsecase.SpendByCategory(actor, p.From, p.To)
				if err != nil {
					return result{}, err
				}
				inc, exp, incK, expK = bc.Income, bc.Expenses, bc.IncomeKobo, bc.ExpensesKobo
			}
			when := p.Label
			if p.Kind == "month" || p.Kind == "year" || p.Kind == "quarter" {
				when = "in " + p.Label
			}
			if f["which"] == "income" {
				if len(inc) == 0 {
					return result{Messages: []string{"No money came in " + when + "."}}, nil
				}
				msgs := []string{fmt.Sprintf("%s came in %s.", formatNaira(incK), when)}
				for _, c := range inc {
					msgs = append(msgs, fmt.Sprintf("• %s: %s", c.Name, c.Total))
				}
				return result{Messages: msgs}, nil
			}
			cid, name, all := pickCategory(actor, f)
			if !all {
				for _, c := range exp {
					if c.CategoryID == cid {
						return result{Messages: []string{fmt.Sprintf("We spent %s on %s %s.", c.Total, name, when)}}, nil
					}
				}
				return result{Messages: []string{fmt.Sprintf("We spent nothing on %s %s.", name, when)}}, nil
			}
			if len(exp) == 0 {
				return result{Messages: []string{"We spent nothing " + when + "."}}, nil
			}
			sort.SliceStable(exp, func(a, b int) bool { return exp[a].TotalKobo > exp[b].TotalKobo })
			msgs := []string{fmt.Sprintf("We spent %s %s (income was %s).", formatNaira(expK), when, formatNaira(incK))}
			for _, c := range exp {
				msgs = append(msgs, fmt.Sprintf("• %s: %s", c.Name, c.Total))
			}
			return result{Messages: finBullets(msgs, 9)}, nil
		},
	}
	return fl
}

// ---------------------------------------------------------------- what is left in a budget

func budgetLeftLookup() flowDef {
	return flowDef{
		ID: "fin-budget-left", Title: "What is left in a budget?", Who: financeWho,
		Fields: []fieldDef{lookupCategoryField("Which budget? Tap a category, or all."), lookupPeriodField("For which month?", "this month")},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			categoryFromWords(db, findFlow("fin-budget-left"), f, "category", text, "expense", false)
			fillLookupPeriod(f, text)
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			p := periodOf(f, "this month")
			period := p.Month
			if p.Kind == "year" {
				period = p.Year
			}
			list, err := finUsecase.ListBudgets(actor, period)
			if err != nil {
				return result{}, err
			}
			cid, name, all := pickCategory(actor, f)
			var lines []string
			for _, b := range list {
				if b.Scope == "category" && b.Period != period {
					continue
				}
				if !all && (b.CategoryID == nil || *b.CategoryID != cid) {
					continue
				}
				label := b.CategoryName
				if b.Scope == "project" {
					label = "Project " + b.ProjectName
				}
				lines = append(lines, fmt.Sprintf("• %s: budget %s, spent %s, %s left (%d%% used).", label, b.Amount, b.Spent, b.Left, b.Percent))
			}
			if len(lines) == 0 {
				if all {
					return result{Messages: []string{"There are no budgets for " + p.Label + " yet. Say, for example: set the transport budget to 80k."}}, nil
				}
				return result{Messages: []string{fmt.Sprintf("There is no %s budget for %s, so nothing limits it. Say “set the %s budget to 80k” to add one.", name, p.Label, strings.ToLower(name))}}, nil
			}
			if !all && len(lines) == 1 {
				return result{Messages: []string{strings.TrimPrefix(lines[0], "• ")}}, nil
			}
			return result{Messages: append([]string{"Budgets for " + p.Label + ":"}, finBullets(lines, 10)...)}, nil
		},
	}
}

// ---------------------------------------------------------------- who holds advances

func heldLookup() flowDef {
	return flowDef{
		ID: "fin-held", Title: "Who holds advances?", Who: financeWho,
		Fields: []fieldDef{{Key: "person", Kind: model.KindPerson, Prompt: "Whose advances? Type a name, or skip for everyone.", Optional: true, SkipLabel: "Everyone", Default: model.Skip}},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if pid, ok := num(f["person"]); ok {
				list, err := finUsecase.ListAdvances(actor, finUsecase.AdvanceFilter{Status: "active", PersonID: pid})
				if err != nil {
					return result{}, err
				}
				name := personName(db, f["person"])
				if len(list) == 0 {
					return result{Messages: []string{name + " holds no advance right now."}}, nil
				}
				var total int64
				msgs := []string{}
				for _, a := range list {
					total += a.AmountKobo
					line := fmt.Sprintf("• %s for “%s”, due %s: %s.", a.Amount, a.Purpose, prettyDate(a.DueOn), advanceStatusWords(a.Status))
					if a.Overdue {
						line = strings.TrimSuffix(line, ".") + fmt.Sprintf(" (%d day(s) overdue).", a.DaysOverdue)
					}
					msgs = append(msgs, line)
				}
				return result{Messages: append([]string{fmt.Sprintf("%s holds %s in %d advance(s):", name, formatNaira(total), len(list))}, msgs...)}, nil
			}
			hs, err := finUsecase.Holdings(actor)
			if err != nil {
				return result{}, err
			}
			if len(hs) == 0 {
				return result{Messages: []string{"Nobody holds an advance right now."}}, nil
			}
			var total int64
			var lines []string
			for _, h := range hs {
				total += h.HoldingKobo
				line := fmt.Sprintf("• %s holds %s (%d advance(s), oldest due %s)", h.PersonName, h.Holding, h.Count, prettyDate(h.OldestDueOn))
				if h.OverdueCount > 0 {
					line += fmt.Sprintf(", %d overdue", h.OverdueCount)
				}
				lines = append(lines, line+".")
			}
			return result{Messages: append([]string{fmt.Sprintf("%d people hold %s in advances in total:", len(hs), formatNaira(total))}, finBullets(lines, 10)...)}, nil
		},
	}
}

// ---------------------------------------------------------------- what is overdue / receipts

func overdueLookup() flowDef {
	return flowDef{
		ID: "fin-overdue", Title: "What is overdue?", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			var msgs []string
			late, err := finUsecase.ListAdvances(actor, finUsecase.AdvanceFilter{Status: "active", Overdue: true})
			if err != nil {
				return result{}, err
			}
			for _, a := range late {
				msgs = append(msgs, fmt.Sprintf("• %s's advance of %s (“%s”) was due %s: %d day(s) late.", a.PersonName, a.Amount, a.Purpose, prettyDate(a.DueOn), a.DaysOverdue))
			}
			today := finToday().Format("2006-01-02")
			if miss, err := finUsecase.MissingReceipts(actor); err == nil {
				n := 0
				for _, e := range miss {
					if e.ReceiptDueOn != "" && e.ReceiptDueOn < today {
						n++
						if n <= 4 {
							msgs = append(msgs, fmt.Sprintf("• The receipt for %s paid to %s on %s was due %s.", e.Amount, e.Counterparty, prettyDay(e.OccurredOn), prettyDate(e.ReceiptDueOn)))
						}
					}
				}
				if n > 4 {
					msgs = append(msgs, fmt.Sprintf("• …and %d more receipts overdue.", n-4))
				}
			}
			if d, err := finUsecase.GetDashboard(actor); err == nil {
				for _, m := range d.MonthsOpenPast {
					msgs = append(msgs, "• "+monthWords2(m)+" has ended but is not closed yet.")
				}
			}
			if len(msgs) == 0 {
				return result{Messages: []string{"Nothing is overdue."}}, nil
			}
			return result{Messages: append([]string{"These are overdue:"}, finBullets(msgs, 10)...)}, nil
		},
	}
}

func receiptsLookup() flowDef {
	return flowDef{
		ID: "fin-receipts", Title: "Which receipts are missing?", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			miss, err := finUsecase.MissingReceipts(actor)
			if err != nil {
				return result{}, err
			}
			if len(miss) == 0 {
				return result{Messages: []string{"Every payment has its receipt."}}, nil
			}
			today := finToday().Format("2006-01-02")
			var lines []string
			late := 0
			for _, e := range miss {
				line := fmt.Sprintf("• %s to %s on %s", e.Amount, e.Counterparty, prettyDay(e.OccurredOn))
				if e.ReceiptDueOn != "" && e.ReceiptDueOn < today {
					late++
					line += ", due " + prettyDate(e.ReceiptDueOn) + " (late)"
				} else if e.ReceiptDueOn != "" {
					line += ", due " + prettyDate(e.ReceiptDueOn)
				}
				lines = append(lines, line+".")
			}
			head := fmt.Sprintf("%d payment(s) still have no receipt photo (%d late):", len(miss), late)
			return result{Messages: append([]string{head}, finBullets(lines, 10)...)}, nil
		},
	}
}

// ---------------------------------------------------------------- payments to somebody

var lastNRe = regexp.MustCompile(`(?i)\b(?:last|latest|recent|past|previous)\s+(\d{1,3})\b`)
var paymentsToRe = regexp.MustCompile(`(?i)\b(?:to|for)\s+([a-z][a-z' .-]{1,40}?)(?:\s+(?:this|last|in|on|since|for|please)\b|[?.!]|$)`)

func paymentsToLookup() flowDef {
	return flowDef{
		ID: "fin-payments-to", Title: "Last payments to somebody", Who: financeWho,
		Fields: []fieldDef{
			{Key: "payee", Kind: model.KindText, Prompt: "Payments to whom? Type a name, or skip for all payments.", Optional: true, SkipLabel: "All payments", Default: model.Skip, Check: checkName(120, "name")},
			{Key: "count", Kind: model.KindText, Prompt: "How many?", Optional: true, SkipLabel: "10", Default: "10", Check: checkQty},
		},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			if m := lastNRe.FindStringSubmatch(text); m != nil {
				if n, _ := strconv.Atoi(m[1]); n >= 1 && n <= 50 {
					f["count"] = m[1]
				}
			}
			cut := regexp.MustCompile(`(?i)\b(?:did we pay|have we paid|did i pay|have i paid|did we give|payments?|paid|show me|show|list|what|which|when|the|last|latest|recent|\d+)\b`).ReplaceAllString(text, " ")
			if m := paymentsToRe.FindStringSubmatch(text); m != nil {
				f["payee"] = niceName(strings.TrimSpace(m[1]))
			} else if w := strings.TrimSpace(strings.Join(strings.Fields(cut), " ")); w != "" && len(strings.Fields(w)) <= 4 && !readPeriod(w).OK {
				f["payee"] = niceName(trimStopWords(w))
			}
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			n, _ := strconv.Atoi(f["count"])
			if n < 1 || n > 50 {
				n = 10
			}
			payee := f["payee"]
			if payee == model.Skip {
				payee = ""
			}
			page, err := finUsecase.ListLedger(actor, finUsecase.LedgerFilter{Kind: "expense", Q: payee, Limit: 100})
			if err != nil {
				return result{}, err
			}
			var lines []string
			for _, e := range page.Items {
				if e.Reversed {
					continue
				}
				lines = append(lines, fmt.Sprintf("• %s to %s on %s (%s), entry #%d.", e.Amount, e.Counterparty, prettyDay(e.OccurredOn), e.CategoryName, e.ID))
				if len(lines) >= n {
					break
				}
			}
			if len(lines) == 0 {
				if payee != "" {
					return result{Messages: []string{"No, I find no payment to " + payee + " in the books."}}, nil
				}
				return result{Messages: []string{"There are no payments in the books yet."}}, nil
			}
			head := fmt.Sprintf("The last %d payment(s):", len(lines))
			if payee != "" {
				head = fmt.Sprintf("Yes. The last %d payment(s) to %s:", len(lines), payee)
			}
			return result{Messages: append([]string{head}, lines...)}, nil
		},
	}
}

// ---------------------------------------------------------------- how is a month looking

func monthLookup() flowDef {
	return flowDef{
		ID: "fin-month", Title: "How is the month looking?", Who: financeWho,
		Fields: []fieldDef{lookupPeriodField("Which month?", "this month")},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			fillLookupPeriod(f, text)
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			p := periodOf(f, "this month")
			if p.Kind != "month" {
				p = readPeriod("this month")
			}
			st, err := finUsecase.MonthlyStatement(actor, p.Month)
			if err != nil {
				return result{}, err
			}
			msgs := []string{fmt.Sprintf("%s (%s): %s came in, %s went out.", p.Label, st.Status, formatNaira(st.IncomeKobo), formatNaira(st.ExpensesKobo))}
			msgs = append(msgs, fmt.Sprintf("The accounts held %s at the start and hold %s now.", formatNaira(st.OpeningKobo), formatNaira(st.ClosingKobo)))
			if len(st.Expenses) > 0 {
				sort.SliceStable(st.Expenses, func(a, b int) bool { return st.Expenses[a].TotalKobo > st.Expenses[b].TotalKobo })
				var top []string
				for i, c := range st.Expenses {
					if i >= 3 {
						break
					}
					top = append(top, c.Name+" "+c.Total)
				}
				msgs = append(msgs, "Biggest spending: "+strings.Join(top, ", ")+".")
			}
			if bl, err := finUsecase.ListBudgets(actor, p.Month); err == nil {
				var over []string
				for _, b := range bl {
					if b.Scope == "category" && b.LeftKobo < 0 {
						over = append(over, fmt.Sprintf("%s (%d%%)", b.CategoryName, b.Percent))
					}
				}
				if len(over) > 0 {
					msgs = append(msgs, "Over budget: "+strings.Join(over, ", ")+".")
				}
			}
			if cl, err := finUsecase.MonthChecklist(actor, p.Month); err == nil && cl.OpenItems > 0 {
				msgs = append(msgs, fmt.Sprintf("%d item(s) are not done on the month-end checklist.", cl.OpenItems))
			}
			return result{Messages: msgs}, nil
		},
	}
}

func allocationUsedLookup() flowDef {
	return flowDef{
		ID: "fin-allocation-used", Title: "How much of the church allocation have we used?", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			year := strconv.Itoa(finToday().Year())
			s, err := finUsecase.AllocationsSummary(actor, year)
			if err != nil {
				return result{}, err
			}
			if len(s.Allocations) == 0 {
				return result{Messages: []string{"No church allocation is recorded for " + year + " yet. Say, for example: the church released 500k for Q4."}}, nil
			}
			msgs := []string{fmt.Sprintf("In %s the church promised %s and %s has arrived. We have spent %s, which is %d%% of what arrived.", year, formatNaira(s.PromisedKobo), formatNaira(s.ReceivedKobo), formatNaira(s.UsedKobo), s.UsedPercent)}
			for _, a := range s.Allocations {
				state := "arrived"
				if !a.Received {
					state = "not arrived yet"
				}
				msgs = append(msgs, fmt.Sprintf("• %s: %s (%s), spent %s in that period.", periodWords(a.Period), a.Amount, state, a.Used))
			}
			return result{Messages: msgs}, nil
		},
	}
}

// ---------------------------------------------------------------- warnings and "why"

func warningsLookup() flowDef {
	return flowDef{
		ID: "fin-warnings", Title: "Show my warnings", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			list, err := finUsecase.ListWarnings(actor, "open")
			if err != nil {
				return result{}, err
			}
			if len(list) == 0 {
				return result{Messages: []string{"No warnings. The checks found nothing to worry about."}}, nil
			}
			msgs := []string{fmt.Sprintf("%d warning(s):", len(list))}
			var follow []model.Option
			for i, w := range list {
				if i >= 6 {
					msgs = append(msgs, fmt.Sprintf("…and %d more.", len(list)-6))
					break
				}
				msgs = append(msgs, fmt.Sprintf("• [%s] %s. %s", w.Severity, w.Title, w.Why))
				if i < 3 {
					follow = append(follow, model.Option{Value: "why-" + strconv.Itoa(int(w.ID)), Label: "Why: " + trimTo(w.Title, 40), Flow: "fin-why", Fields: map[string]string{"warning": choiceVal("w", w.ID)}})
				}
			}
			return result{Messages: msgs, Follow: follow}, nil
		},
	}
}

func prettyDataKey(k string) string {
	return strings.ReplaceAll(strings.TrimSuffix(k, "_kobo"), "_", " ")
}

func whyLookup() flowDef {
	return flowDef{
		ID: "fin-why", Title: "Why did you flag that?", Who: financeWho,
		Fields: []fieldDef{{Key: "warning", Kind: model.KindChoice, Prompt: "Which warning? Tap one.", Optional: true, SkipLabel: "The latest", Default: model.Skip, Options: warningOptions, Match: noMatch,
			Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
				if m := warningByWords(finActor(db, f), typed); len(m) == 1 {
					return choiceVal("w", m[0].ID), true
				}
				return "", false
			}}},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			if m := warningByWords(finActor(db, f), text); len(m) == 1 {
				finSet(db, findFlow("fin-why"), f, "warning", choiceVal("w", m[0].ID), true, false)
			}
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			var w finUsecase.WarningView
			if id, ok := choiceID("w", f["warning"]); ok {
				got, found, err := finUsecase.OpenWarningByID(actor, id)
				if err != nil {
					return result{}, err
				}
				if !found {
					return result{Messages: []string{"I cannot find that warning any more."}}, nil
				}
				w = got
			} else {
				list, err := finUsecase.ListWarnings(actor, "open")
				if err != nil {
					return result{}, err
				}
				if len(list) == 0 {
					return result{Messages: []string{"There is no open warning to explain. The checks found nothing."}}, nil
				}
				w = list[0]
			}
			msgs := []string{w.Title + " (" + w.Severity + ", from the check “" + w.CheckLabel + "”).", "Why: " + w.Why}
			keys := make([]string, 0, len(w.Data))
			for k := range w.Data {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			var nums []string
			for _, k := range keys {
				switch v := w.Data[k].(type) {
				case float64:
					if strings.HasSuffix(k, "_kobo") {
						nums = append(nums, fmt.Sprintf("%s %s", prettyDataKey(k), formatNaira(int64(v))))
					} else {
						nums = append(nums, fmt.Sprintf("%s %d", prettyDataKey(k), int64(v)))
					}
				case string:
					nums = append(nums, prettyDataKey(k)+" "+v)
				}
			}
			if len(nums) > 0 {
				msgs = append(msgs, "The numbers: "+strings.Join(nums, ", ")+".")
			}
			var follow []model.Option
			if w.Status == "open" {
				follow = append(follow, model.Option{Value: "und-" + strconv.Itoa(int(w.ID)), Label: "Mark it understood", Flow: "fin-understood", Fields: map[string]string{"warning": choiceVal("w", w.ID)}})
			}
			return result{Messages: msgs, Follow: follow}, nil
		},
	}
}

// ---------------------------------------------------------------- can we afford / forecast / before closing

func affordLookup() flowDef {
	return flowDef{
		ID: "fin-afford", Title: "Can we afford it?", Who: financeWho,
		Fields: []fieldDef{
			finAmountField("amount", "How much would it cost? You can say it like 200k.", false),
			finCategoryField("category", "For which category? Tap one.", "expense", func(db *gorm.DB, f fields) (string, bool) {
				if m := resolveCategories(finCategories(finActor(db, f), "expense"), f["hint"]); len(m) == 1 {
					return choiceVal("c", m[0].ID), true
				}
				return "", false
			}),
			finAccountField("account", "From which account?", func(db *gorm.DB, f fields) (string, bool) {
				if f["said"] != "1" {
					return "", false
				}
				if a, ok := usualCashAccount(finAccounts(finActor(db, f))); ok {
					return choiceVal("a", a.ID), true
				}
				return "", false
			}),
		},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			fl := findFlow("fin-afford")
			f["said"] = "1"
			f["hint"] = hintWords(text)
			var said []string
			if m, ok := findMoney(text, false); ok {
				said = append(said, finSetAmount(db, fl, f, "amount", m)...)
			}
			categoryFromWords(db, fl, f, "category", text, "expense", false)
			said = append(said, accountFromWords(db, fl, f, "account", text, false)...)
			return said
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			cid, _ := choiceID("c", f["category"])
			aid, _ := choiceID("a", f["account"])
			ca, err := finUsecase.CheckCanAfford(actor, finUsecase.CanAffordIn{Amount: finAmount(koboOfField(f["amount"])), CategoryID: cid, AccountID: aid})
			if err != nil {
				return result{}, err
			}
			head := "Yes, we can afford " + f["amount"] + "."
			if !ca.OK {
				head = "Not comfortably. " + f["amount"] + " would break a limit."
			}
			return result{Messages: append([]string{head}, ca.Notes...), Follow: []model.Option{{Value: "pay", Label: "Record a payment", Flow: "fin-pay"}}}, nil
		},
	}
}

func forecastLookup() flowDef {
	return flowDef{
		ID: "fin-forecast", Title: "Forecast for a category", Who: financeWho,
		Fields: []fieldDef{finCategoryField("category", "Forecast for which category? Tap one.", "expense", nil)},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			categoryFromWords(db, findFlow("fin-forecast"), f, "category", text, "expense", false)
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			cid, _ := choiceID("c", f["category"])
			fc, err := finUsecase.GetForecast(actor, cid, 0)
			if err != nil {
				return result{}, err
			}
			msgs := []string{fc.Sentence}
			if fc.HasBudget {
				msgs = append(msgs, fmt.Sprintf("Budget %s, spent %s (%s left) after %d of %d days; the pace is %s a day, so the month would end near %s.",
					fc.Budget, fc.Spent, fc.Left, fc.DaysPassed, fc.DaysTotal, formatNaira(fc.DailyKobo), fc.Projected))
			}
			return result{Messages: msgs}, nil
		},
	}
}

func beforeCloseLookup() flowDef {
	return flowDef{
		ID: "fin-before-close", Title: "What must I do before closing the month?", Who: financeWho,
		Fields: []fieldDef{lookupPeriodField("Which month?", "last month")},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			fillLookupPeriod(f, text)
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			p := periodOf(f, "last month")
			if p.Kind != "month" {
				p = readPeriod("last month")
			}
			// with no month said, the oldest month that has ended and is not closed
			if f["period"] == "last month" {
				if ms := openPastMonths(actor); len(ms) > 0 {
					p = readPeriod(ms[len(ms)-1])
				}
			}
			cl, err := finUsecase.MonthChecklist(actor, p.Month)
			if err != nil {
				return result{}, err
			}
			if cl.Status == "closed" {
				return result{Messages: []string{p.Label + " is already closed."}}, nil
			}
			var msgs []string
			if !cl.Ended {
				msgs = append(msgs, p.Label+" has not ended yet, so it cannot be closed. This is where it stands:")
			}
			if cl.OpenItems == 0 {
				msgs = append(msgs, "Nothing is waiting: "+p.Label+" can be closed now. Say “close "+strings.ToLower(strings.Fields(p.Label)[0])+"”.")
				return result{Messages: msgs}, nil
			}
			msgs = append(msgs, fmt.Sprintf("%d thing(s) to do before closing %s:", cl.OpenItems, p.Label))
			for _, it := range cl.Items {
				if it.Open {
					msgs = append(msgs, "• "+it.Detail)
				}
			}
			msgs = append(msgs, "You can still close it with these open: closing is never refused for them.")
			return result{Messages: msgs}, nil
		},
	}
}

// ---------------------------------------------------------------- the report for the church

func churchReportLookup() flowDef {
	return flowDef{
		ID: "fin-church-report", Title: "The report for Koinonia Global", Who: financeWho,
		Fields: []fieldDef{lookupPeriodField("For which month, quarter or year?", "last month")},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			fillLookupPeriod(f, text)
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			p := periodOf(f, "last month")
			code := p.Month
			switch p.Kind {
			case "quarter":
				code = p.Quarter
			case "year":
				code = p.Year
			case "week", "day":
				code = readPeriod("this month").Month
				p = readPeriod("this month")
			}
			rep, err := finUsecase.BuildChurchReport(actor, code)
			if err != nil {
				return result{}, err
			}
			msgs := []string{fmt.Sprintf("The report for Koinonia Global for %s is ready (%s).", rep.Title, map[string]string{"closed": "the period is closed", "open": "the period is still open", "partly_closed": "part of the period is closed"}[rep.Status]),
				fmt.Sprintf("In short: %s came in, %s was spent, and the accounts hold %s at the end (they held %s at the start).", rep.Income, rep.Expenses, rep.Closing, rep.Opening)}
			if rep.Allocation.ReceivedKobo > 0 {
				msgs = append(msgs, fmt.Sprintf("Of the church allocation received (%s), %d%% has been used.", rep.Allocation.Received, rep.Allocation.UsedPercent))
			}
			if len(rep.AdvancesOutstanding) > 0 {
				msgs = append(msgs, fmt.Sprintf("%d advance(s) worth %s are still outstanding.", len(rep.AdvancesOutstanding), rep.AdvancesOutstandingTxt))
			}
			msgs = append(msgs, "To print or save it: open Finance, go to Reports, choose “Report for Koinonia Global”, pick "+rep.Title+", then print it or save it as a file. You hand it over yourself; nobody else can see it.")
			return result{Messages: msgs}, nil
		},
	}
}

// ---------------------------------------------------------------- what can you do

func helpLookup() flowDef {
	return flowDef{
		ID: "fin-help", Title: "What can I ask about money?", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			return result{Messages: []string{
				"I can look after the books with you. Say it in your own words, for example:",
				"• “paid Musa 15k for fuel”, “received 50k from Mrs Ade”, “move 40k from cash to the bank”",
				"• “give Kemi an advance of 50k for the outreach”, “Kemi spent 12k and returned 8k”",
				"• “reverse the last payment, it was entered twice”, “I counted 125,000 in cash”",
				"• “set the transport budget to 80k”, “the church released 500k for Q4”, “close September”",
				"• “how much do we have?”, “how much have we spent on transport this month?”, “what is left in welfare?”",
				"• “who holds advances?”, “what is overdue?”, “last 10 payments to Musa”, “how is October looking?”",
				"• “any warnings?”, “why did you flag that?”, “can we afford 200k for transport?”, “give me the report for the church for October”",
				"• “give me the receipt for Pastor John 50k”, “voucher for the fuel payment to Musa”, “advance slip for Kemi”, “reprint receipt KSF-2026-0004”, “how many copies of receipt KSF-2026-0004 have been issued?”",
				"I always show you what I will do and wait for Yes. Nothing is ever deleted: a mistake is reversed with a reason.",
			}}, nil
		},
	}
}
