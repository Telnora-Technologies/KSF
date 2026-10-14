package usecase

// The Finance Assistant, part 7: the flows that look after the books themselves. Count the cash, set or change a
// budget, record a church allocation, add an account or category or project, close a month (with the checklist read
// out first), mark a warning understood, run the checks now.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func financeBooksFlows() []flowDef {
	return []flowDef{countFlow(), budgetFlow(), allocationFlow(), setupFlow(), closeFlow(), understoodFlow(), runChecksFlow()}
}

func reasonField(prompt string, when func(f fields) bool) fieldDef {
	return fieldDef{Key: "reason", Kind: model.KindText, Prompt: prompt, When: when,
		Check: func(db *gorm.DB, v string, f fields) (string, error) {
			v = strings.TrimSpace(v)
			if n := len([]rune(v)); n < 3 || n > 200 {
				return "", errors.New("Give a reason of 3 to 200 letters.")
			}
			return v, nil
		},
		Why: "Every change that is not a plain new entry keeps its reason in the record, so anyone reading the books later understands."}
}

func reasonFromText(text string) string {
	if m := regexp.MustCompile(`(?i)\b(?:because|reason(?: is|:)?|since)\s+(.+)$`).FindStringSubmatch(text); m != nil && len([]rune(strings.TrimSpace(m[1]))) >= 3 {
		return strings.TrimSpace(m[1])
	}
	return ""
}

// ---------------------------------------------------------------- count the cash

func countFlow() flowDef {
	counted := finAmountField("counted", "How much did you count? (say 0 if the box is empty)", true)
	base := counted.Check
	counted.Check = func(db *gorm.DB, v string, f fields) (string, error) {
		out, err := base(db, v, f)
		if err != nil {
			return "", err
		}
		delete(f, "need_reason")
		if aid, ok := choiceID("a", f["account"]); ok {
			k := koboOfField(out)
			if cv, err := finUsecase.RecordCount(finActor(db, f), finUsecase.CountIn{AccountID: aid, CountedKobo: &k, DryRun: true}); err == nil && cv.NeedsReason {
				f["need_reason"] = f["account"] + ":yes"
			}
		}
		return out, nil
	}
	fl := flowDef{
		ID: "fin-count", Title: "Count the cash", Who: financeWho,
		Keywords: []string{"count the cash", "cash count", "count the money", "i counted", "petty cash count"},
		Fields: []fieldDef{
			finAccountField("account", "Which account did you count? Tap one.", func(db *gorm.DB, f fields) (string, bool) {
				if f["said"] != "1" {
					return "", false
				}
				if a, ok := usualCashAccount(finAccounts(finActor(db, f))); ok {
					return choiceVal("a", a.ID), true
				}
				return "", false
			}),
			counted,
			reasonField("The count is different from the books. Give a short reason (3 to 200 letters) so the difference can be recorded.",
				func(f fields) bool { return f["need_reason"] != "" && f["need_reason"] == f["account"]+":yes" }),
		},
	}
	fl.Pre = func(db *gorm.DB, text string, f fields) []string {
		fl := findFlow("fin-count")
		f["said"] = "1"
		var said []string
		p := cutSentence(text)
		// the account first: the count is compared with that account's books as soon as it is read
		words := p.Cues["in"]
		if words == "" {
			words = p.Cues["from"]
		}
		if words == "" {
			words = hintWords(text)
		}
		said = append(said, accountFromWords(db, fl, f, "account", words, true)...)
		if _, set := f["account"]; !set {
			if a, ok := usualCashAccount(finAccounts(finActor(db, f))); ok {
				finSet(db, fl, f, "account", choiceVal("a", a.ID), true, false)
			}
		}
		switch {
		case p.HasMoney && p.Money.Problem == moneyZeroProblem:
			finSet(db, fl, f, "counted", "₦0", false, false)
		case p.HasMoney:
			said = append(said, finSetAmount(db, fl, f, "counted", p.Money)...)
		case regexp.MustCompile(`(?i)\b(nothing|empty|zero|nil)\b`).MatchString(text):
			finSet(db, fl, f, "counted", "₦0", false, false)
		}
		if r := reasonFromText(text); r != "" {
			finSet(db, fl, f, "reason", r, false, false)
		}
		// say how the count compares with the books straight away, so the reason that is asked next makes sense
		if aid, ok := choiceID("a", f["account"]); ok && f["counted"] != "" {
			k := koboOfField(f["counted"])
			if cv, err := finUsecase.RecordCount(finActor(db, f), finUsecase.CountIn{AccountID: aid, CountedKobo: &k, DryRun: true}); err == nil && cv.DiffKobo != 0 {
				more := "more"
				if cv.DiffKobo < 0 {
					more = "less"
				}
				said = append(said, fmt.Sprintf("The books expect %s in %s. You counted %s %s.", cv.Expected, cv.AccountName, formatNaira(absKobo(cv.DiffKobo)), more))
			}
		}
		return said
	}
	fl.Summary = func(db *gorm.DB, f fields) []string {
		act := finActor(db, f)
		aid, _ := choiceID("a", f["account"])
		k := koboOfField(f["counted"])
		lines := []string{fmt.Sprintf("Record a count of %s in %s.", formatNaira(k), accountName(finAccounts(act), aid))}
		if cv, err := finUsecase.RecordCount(act, finUsecase.CountIn{AccountID: aid, CountedKobo: &k, DryRun: true}); err == nil {
			switch {
			case cv.DiffKobo == 0:
				lines = append(lines, fmt.Sprintf("The books expect %s, so the count matches exactly.", cv.Expected))
			case cv.DiffKobo < 0:
				lines = append(lines, fmt.Sprintf("The books expect %s. You counted %s less.", cv.Expected, formatNaira(-cv.DiffKobo)))
			default:
				lines = append(lines, fmt.Sprintf("The books expect %s. You counted %s more.", cv.Expected, formatNaira(cv.DiffKobo)))
			}
			if cv.DiffKobo != 0 {
				if f["reason"] == "" || f["reason"] == model.Skip {
					lines = append(lines, "Warning: I need a reason for the difference. Say, for example, “reason: small change lost”.")
				} else {
					lines = append(lines, "Reason: "+f["reason"], "One adjustment line is written for the difference. The books are never edited.")
				}
			}
		}
		lines = append(lines, amountCheckLines(f, "counted")...)
		return lines
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		aid, _ := choiceID("a", f["account"])
		k := koboOfField(f["counted"])
		reason := f["reason"]
		if reason == model.Skip {
			reason = ""
		}
		cv, err := finUsecase.RecordCount(actor, finUsecase.CountIn{AccountID: aid, CountedKobo: &k, Reason: reason})
		if err != nil {
			return result{}, err
		}
		f["done_id"] = strconv.FormatUint(uint64(cv.ID), 10)
		msg := fmt.Sprintf("Count recorded: %s counted in %s; the books expected %s.", cv.Counted, cv.AccountName, cv.Expected)
		if cv.DiffKobo != 0 {
			msg += fmt.Sprintf(" The difference of %s is written as one adjustment line, with your reason.", formatNaira(absKobo(cv.DiffKobo)))
		}
		return result{Messages: []string{msg}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		aid, _ := choiceID("a", f["account"])
		list, err := finUsecase.ListCounts(actor, aid)
		if err != nil || len(list) == 0 || list[0].ID != doneID(f) {
			return []string{"Problem: I cannot find the count in the records."}
		}
		for _, a := range finAccounts(actor) {
			if a.ID == aid {
				if a.Balance != koboOfField(f["counted"]) {
					return []string{fmt.Sprintf("Problem: %s now shows %s, not the %s you counted.", a.Name, formatNaira(a.Balance), f["counted"])}
				}
				return []string{fmt.Sprintf("%s now shows %s, the same as your count.", a.Name, formatNaira(a.Balance))}
			}
		}
		return nil
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"A count compares the real cash with what the books say. If they differ, one adjustment line is added with your reason; nothing is edited.",
			"A count that matches needs no reason."}
	}
	return fl
}

func absKobo(k int64) int64 {
	if k < 0 {
		return -k
	}
	return k
}

// ---------------------------------------------------------------- budgets

func budgetTargetOptions(db *gorm.DB, f fields) []model.Option {
	act := finActor(db, f)
	var out []model.Option
	for _, c := range finCategories(act, "expense") {
		out = append(out, model.Option{Value: choiceVal("c", c.ID), Label: c.Name})
	}
	for _, p := range finProjects(act) {
		out = append(out, model.Option{Value: choiceVal("p", p.ID), Label: "Project: " + p.Name})
	}
	return out
}

// findBudgetFor finds the budget the answers point at, if there is one.
func findBudgetFor(act userModel.Users, f fields) (finUsecase.BudgetView, bool) {
	period := f["period"]
	cid, isCat := choiceID("c", f["target"])
	pid, isProj := choiceID("p", f["target"])
	list, err := finUsecase.ListBudgets(act, period)
	if err != nil {
		return finUsecase.BudgetView{}, false
	}
	for _, b := range list {
		if isCat && b.Scope == "category" && b.CategoryID != nil && *b.CategoryID == cid && b.Period == period {
			return b, true
		}
		if isProj && b.Scope == "project" && b.ProjectID != nil && *b.ProjectID == pid {
			return b, true
		}
	}
	return finUsecase.BudgetView{}, false
}

func budgetFlow() flowDef {
	amount := finAmountField("amount", "What should the budget be? You can say it like 80k.", false)
	base := amount.Check
	amount.Check = func(db *gorm.DB, v string, f fields) (string, error) {
		out, err := base(db, v, f)
		if err != nil {
			return "", err
		}
		delete(f, "bexists")
		if b, ok := findBudgetFor(finActor(db, f), f); ok {
			f["bexists"] = "b" + strconv.FormatUint(uint64(b.ID), 10)
		}
		return out, nil
	}
	fl := flowDef{
		ID: "fin-budget", Title: "Set or change a budget", Who: financeWho,
		Keywords: []string{"set a budget", "change a budget", "set the budget", "change the budget", "budget for"},
		Fields: []fieldDef{
			{Key: "target", Kind: model.KindChoice, Prompt: "A budget for which category (or project)? Tap one.", Options: budgetTargetOptions, Match: noMatch,
				Why: "A budget belongs to a spending category for a month or a year, or to a project.",
				Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
					act := finActor(db, f)
					if m := resolveCategories(finCategories(act, "expense"), typed); len(m) == 1 {
						return choiceVal("c", m[0].ID), true
					}
					if m := resolveCategories(finProjects(act), typed); len(m) == 1 {
						return choiceVal("p", m[0].ID), true
					}
					return "", false
				}},
			{Key: "period", Kind: model.KindText, Prompt: "For which month? Say “this month”, a month like October, or a year like 2026.",
				When: func(f fields) bool { return !strings.HasPrefix(f["target"], "p") },
				Auto: func(db *gorm.DB, f fields) (string, bool) {
					if f["said"] == "1" && !strings.HasPrefix(f["target"], "p") {
						return finToday().Format("2006-01"), true
					}
					return "", false
				},
				Why: "A category budget is for one month or one year, so the pace of spending can be compared with it.",
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					if regexp.MustCompile(`^(20\d{2}-(0[1-9]|1[0-2])|20\d{2})$`).MatchString(strings.TrimSpace(v)) {
						return strings.TrimSpace(v), nil
					}
					p := readPeriod(v)
					switch {
					case p.OK && p.Kind == "month":
						return p.Month, nil
					case p.OK && p.Kind == "year":
						return p.Year, nil
					}
					return "", errors.New("Budgets are for a month or a year. Say “this month”, October, or 2026.")
				}},
			amount,
			reasonField("This budget already has an amount. Why is it being changed? (3 to 200 letters)", func(f fields) bool { return f["bexists"] != "" }),
		},
	}
	fl.Pre = func(db *gorm.DB, text string, f fields) []string {
		fl := findFlow("fin-budget")
		f["said"] = "1"
		var said []string
		act := finActor(db, f)
		mc, sc := resolveCategoriesScored(finCategories(act, "expense"), text)
		mp, sp := resolveCategoriesScored(finProjects(act), text)
		switch {
		case len(mp) == 1 && (len(mc) != 1 || sp > sc):
			finSet(db, fl, f, "target", choiceVal("p", mp[0].ID), true, false)
		case len(mc) == 1:
			finSet(db, fl, f, "target", choiceVal("c", mc[0].ID), true, false)
		}
		if p := readPeriod(text); p.OK && (p.Kind == "month" || p.Kind == "year") {
			v := p.Month
			if p.Kind == "year" {
				v = p.Year
			}
			finSet(db, fl, f, "period", v, false, true)
		}
		if _, set := f["period"]; !set && f["target"] != "" && !strings.HasPrefix(f["target"], "p") {
			finSet(db, fl, f, "period", finToday().Format("2006-01"), false, false)
		}
		if m, ok := findMoney(text, false); ok {
			said = append(said, finSetAmount(db, fl, f, "amount", m)...)
		}
		if r := reasonFromText(text); r != "" {
			finSet(db, fl, f, "reason", r, false, false)
		}
		return said
	}
	fl.Summary = func(db *gorm.DB, f fields) []string {
		act := finActor(db, f)
		k := koboOfField(f["amount"])
		what := catName(finCategories(act, "expense"), idOr(choiceID("c", f["target"])))
		if pid, ok := choiceID("p", f["target"]); ok {
			what = "the project " + catName(finProjects(act), pid)
		}
		where := ""
		if f["period"] != "" {
			where = " for " + periodWords(f["period"])
		}
		if b, ok := findBudgetFor(act, f); ok {
			lines := []string{fmt.Sprintf("Change the %s budget%s from %s to %s.", what, where, b.Amount, formatNaira(k)),
				fmt.Sprintf("So far %s is spent, so %s would be left.", b.Spent, formatNaira(k-b.SpentKobo)), "Reason: " + f["reason"],
				"The old amount, the new one and your reason are kept in the budget's history."}
			return append(lines, amountCheckLines(f, "amount")...)
		}
		lines := []string{fmt.Sprintf("Set a budget of %s for %s%s.", formatNaira(k), what, where)}
		return append(lines, amountCheckLines(f, "amount")...)
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		k := koboOfField(f["amount"])
		if b, ok := findBudgetFor(actor, f); ok {
			nv, err := finUsecase.ChangeBudget(actor, b.ID, finAmount(k), f["reason"])
			if err != nil {
				return result{}, err
			}
			f["done_id"] = strconv.FormatUint(uint64(nv.ID), 10)
			return result{Messages: []string{fmt.Sprintf("Budget changed from %s to %s. %s is spent, %s left.", b.Amount, nv.Amount, nv.Spent, nv.Left)}}, nil
		}
		in := finUsecase.BudgetIn{Amount: finAmount(k)}
		if cid, ok := choiceID("c", f["target"]); ok {
			in.Scope, in.CategoryID, in.Period = "category", cid, f["period"]
		} else if pid, ok := choiceID("p", f["target"]); ok {
			in.Scope, in.ProjectID = "project", pid
		}
		nv, err := finUsecase.CreateBudget(actor, in)
		if err != nil {
			return result{}, err
		}
		f["done_id"] = strconv.FormatUint(uint64(nv.ID), 10)
		return result{Messages: []string{fmt.Sprintf("Budget set: %s. %s is spent so far, %s left.", nv.Amount, nv.Spent, nv.Left)}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		b, ok := findBudgetFor(actor, f)
		if !ok {
			return []string{"Problem: I cannot find the budget in the records."}
		}
		if b.AmountKobo != koboOfField(f["amount"]) {
			return []string{fmt.Sprintf("Problem: the budget shows %s, not %s.", b.Amount, f["amount"])}
		}
		return []string{fmt.Sprintf("the budget shows %s, with %s left.", b.Amount, b.Left)}
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"A budget is per spending category and per month (or year), or per project. Spending is counted net of reversals.",
			"Changing an existing budget needs a reason; the old amount, the new amount and the reason are kept."}
	}
	return fl
}

func idOr(id uint, _ bool) uint { return id }

func periodWords(p string) string {
	if len(p) == 7 {
		return monthWords2(p)
	}
	return p
}

// ---------------------------------------------------------------- the church allocation

func allocPeriodCheck(db *gorm.DB, v string, f fields) (string, error) {
	t := strings.TrimSpace(v)
	if regexp.MustCompile(`^20\d{2}(-Q[1-4]|-(0[1-9]|1[0-2]))?$`).MatchString(t) {
		return t, nil
	}
	p := readPeriod(v)
	switch {
	case p.OK && p.Kind == "month":
		return p.Month, nil
	case p.OK && p.Kind == "quarter":
		return p.Quarter, nil
	case p.OK && p.Kind == "year":
		return p.Year, nil
	}
	return "", errors.New("Say which period the allocation is for: a quarter like Q4, a month like October, or a year like 2026.")
}

func allocationFlow() flowDef {
	fl := flowDef{
		ID: "fin-allocation", Title: "Record a church allocation", Who: financeWho,
		Keywords: []string{"church allocation", "record an allocation", "the church released", "allocation from the church"},
		Fields: []fieldDef{
			{Key: "period", Kind: model.KindText, Prompt: "Which period is it for? Say Q4, a month like October, or a year like 2026.", Check: allocPeriodCheck,
				Why: "The allocation is promised for a period, so I can later tell you how much of it has been used."},
			finAmountField("amount", "How much did the church allocate? You can say it like 500k.", false),
			{Key: "received", Kind: model.KindYesNo, Prompt: "Has the money already arrived?", Default: "no",
				Why: "If it has arrived, I also record it as money in, with a receipt number. If not, I only note the promise."},
			finAccountField("account", "Which account did it go into?", func(db *gorm.DB, f fields) (string, bool) {
				if f["said"] != "1" {
					return "", false
				}
				accts := finAccounts(finActor(db, f))
				var banks []finAcct
				for _, a := range accts {
					if a.Type == "bank" {
						banks = append(banks, a)
					}
				}
				if len(banks) == 1 {
					return choiceVal("a", banks[0].ID), true
				}
				if a, ok := usualCashAccount(accts); ok {
					return choiceVal("a", a.ID), true
				}
				return "", false
			}),
			finNoteField("note", "Add a note? (optional)"),
		},
	}
	fl.Fields[3].When = func(f fields) bool { return f["received"] == "yes" }
	fl.Pre = func(db *gorm.DB, text string, f fields) []string {
		fl := findFlow("fin-allocation")
		f["said"] = "1"
		var said []string
		if m, ok := findMoney(text, false); ok {
			said = append(said, finSetAmount(db, fl, f, "amount", m)...)
		}
		stripped := text
		if m, ok := findMoney(text, false); ok {
			stripped = stripSpan(text, m)
		}
		if p := readPeriod(stripped); p.OK && p.Kind != "week" && p.Kind != "day" {
			v := p.Year
			switch p.Kind {
			case "month":
				v = p.Month
			case "quarter":
				v = p.Quarter
			}
			finSet(db, fl, f, "period", v, false, false)
		}
		if receivedRe.MatchString(text) {
			f["received"] = "yes"
		}
		said = append(said, accountFromWords(db, fl, f, "account", hintWords(text), false)...)
		return said
	}
	fl.Summary = func(db *gorm.DB, f fields) []string {
		k := koboOfField(f["amount"])
		lines := []string{fmt.Sprintf("Record that the church allocated %s for %s.", formatNaira(k), periodWords(f["period"]))}
		if f["received"] == "yes" {
			aid, _ := choiceID("a", f["account"])
			lines = append(lines, fmt.Sprintf("The money has arrived: it is also recorded as money in, into %s, with a receipt number.", accountName(finAccounts(finActor(db, f)), aid)))
		} else {
			lines = append(lines, "The money has not arrived yet, so only the promise is noted. Say “the allocation has arrived” when it comes.")
		}
		return append(lines, amountCheckLines(f, "amount")...)
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		k := koboOfField(f["amount"])
		aid, _ := choiceID("a", f["account"])
		recv := f["received"] == "yes"
		if recv {
			if list, err := finUsecase.ListAllocations(actor); err == nil {
				for _, a := range list {
					if a.Period == f["period"] && !a.Received && a.AmountKobo == k {
						av, err := finUsecase.MarkAllocationReceived(actor, a.ID, aid, "")
						if err != nil {
							return result{}, err
						}
						f["done_id"] = strconv.FormatUint(uint64(av.ID), 10)
						return result{Messages: []string{fmt.Sprintf("The %s allocation of %s is now marked as received and recorded as money in.", periodWords(av.Period), av.Amount)}}, nil
					}
				}
			}
		}
		in := finUsecase.AllocationIn{Period: f["period"], Amount: finAmount(k), Note: noteOf(f), Received: recv}
		if recv {
			in.AccountID = aid
		}
		av, err := finUsecase.CreateAllocation(actor, in)
		if err != nil {
			return result{}, err
		}
		f["done_id"] = strconv.FormatUint(uint64(av.ID), 10)
		msg := fmt.Sprintf("Allocation recorded: %s for %s.", av.Amount, periodWords(av.Period))
		if recv {
			msg += " It is also in the books as money in."
		}
		return result{Messages: []string{msg}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		list, err := finUsecase.ListAllocations(actor)
		if err != nil {
			return nil
		}
		for _, a := range list {
			if a.ID == doneID(f) {
				if a.AmountKobo != koboOfField(f["amount"]) || (f["received"] == "yes") != a.Received {
					return []string{"Problem: the saved allocation shows " + a.Amount + " and received=" + strconv.FormatBool(a.Received) + ", which is not what was asked."}
				}
				return []string{fmt.Sprintf("the allocation shows %s for %s, %s.", a.Amount, periodWords(a.Period), map[bool]string{true: "received", false: "not received yet"}[a.Received])}
			}
		}
		return []string{"Problem: I cannot find the allocation in the records."}
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"The church's allocation is tracked so I can tell you how much of it has been used, and warn you when spending runs ahead of the period.",
			"Only money that has arrived counts as money in the books."}
	}
	return fl
}

// ---------------------------------------------------------------- add an account, category or project

var setupWhatRe = []struct {
	re   *regexp.Regexp
	what string
}{
	{regexp.MustCompile(`(?i)\bincome categor`), "income"},
	{regexp.MustCompile(`(?i)\b(expense |spending )?categor`), "category"},
	{regexp.MustCompile(`(?i)\b(project|event)\b`), "project"},
	{regexp.MustCompile(`(?i)\b(account|fund|bank|petty cash)\b`), "account"},
}

func setupFlow() flowDef {
	opening := finAmountField("opening", "What is in it now? (optional)", true)
	opening.Optional, opening.SkipLabel, opening.Default = true, "Nothing yet", model.Skip
	opening.When = func(f fields) bool { return f["what"] == "account" }
	fl := flowDef{
		ID: "fin-setup", Title: "Add an account, category or project", Who: financeWho,
		Keywords: []string{"add an account", "add a category", "add a project", "new account", "new category", "new project"},
		Fields: []fieldDef{
			{Key: "what", Kind: model.KindChoice, Prompt: "What do you want to add?", Match: noMatch,
				Options: func(*gorm.DB, fields) []model.Option {
					return []model.Option{{Value: "account", Label: "An account"}, {Value: "category", Label: "A spending category"}, {Value: "income", Label: "An income category"}, {Value: "project", Label: "A project or event"}}
				}},
			{Key: "label", Kind: model.KindText, Prompt: "What is it called?", Check: checkName(80, "name")},
			{Key: "acctype", Kind: model.KindChoice, Prompt: "What kind of account is it?", Match: noMatch, When: func(f fields) bool { return f["what"] == "account" },
				Options: func(*gorm.DB, fields) []model.Option {
					return []model.Option{{Value: "cash", Label: "Cash"}, {Value: "bank", Label: "Bank"}, {Value: "petty", Label: "Petty cash"}, {Value: "fund", Label: "A named fund"}}
				},
				Auto: func(db *gorm.DB, f fields) (string, bool) {
					low := strings.ToLower(f["label"])
					switch {
					case strings.Contains(low, "bank"), strings.Contains(low, "gtb"), strings.Contains(low, "zenith"), strings.Contains(low, "access"), strings.Contains(low, "uba"), strings.Contains(low, "first bank"):
						return "bank", true
					case strings.Contains(low, "petty"):
						return "petty", true
					case strings.Contains(low, "fund"):
						return "fund", true
					case strings.Contains(low, "cash"):
						return "cash", true
					}
					return "", false
				}},
			opening,
		},
	}
	fl.Pre = func(db *gorm.DB, text string, f fields) []string {
		fl := findFlow("fin-setup")
		for _, w := range setupWhatRe {
			if w.re.MatchString(text) {
				finSet(db, fl, f, "what", w.what, true, false)
				break
			}
		}
		name := ""
		if m := regexp.MustCompile(`(?i)\b(?:called|named|name)\s*:?\s*["“]?([^"”,]+?)["”]?(?:\s+(?:with|and|opening|starting|holding)\b.*)?$`).FindStringSubmatch(text); m != nil {
			name = m[1]
		} else if m := regexp.MustCompile(`(?i)\b(?:account|category|project|event|fund)\s*[:\-]?\s*["“]?([^"”,]+?)["”]?(?:\s+(?:with|and|opening|starting|holding)\b.*)?$`).FindStringSubmatch(text); m != nil {
			name = m[1]
		}
		name = strings.TrimSpace(regexp.MustCompile(`(?i)^(?:a|an|the|new)\s+`).ReplaceAllString(strings.TrimSpace(name), ""))
		if name != "" {
			finSet(db, fl, f, "label", niceName(name), false, false)
		}
		if m, ok := findMoney(text, false); ok && m.Problem == "" && f["what"] == "account" {
			finSetAmount(db, fl, f, "opening", m)
		}
		return nil
	}
	fl.Summary = func(db *gorm.DB, f fields) []string {
		switch f["what"] {
		case "account":
			lines := []string{fmt.Sprintf("Add the %s account “%s”.", map[string]string{"cash": "cash", "bank": "bank", "petty": "petty cash", "fund": "fund"}[f["acctype"]], f["label"])}
			if k := koboOfField(f["opening"]); k > 0 {
				lines = append(lines, "It starts with "+formatNaira(k)+", written as the opening balance.")
			}
			return append(lines, "An account is never deleted; it can be switched off later once it holds no money.")
		case "income":
			return []string{fmt.Sprintf("Add the income category “%s”.", f["label"])}
		case "project":
			return []string{fmt.Sprintf("Add the project “%s”, so money and budgets can be tagged with it.", f["label"])}
		}
		return []string{fmt.Sprintf("Add the spending category “%s”.", f["label"])}
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		switch f["what"] {
		case "account":
			in := finUsecase.CreateAccountIn{Name: f["label"], Type: f["acctype"]}
			if k := koboOfField(f["opening"]); k > 0 {
				in.OpeningBalance = finAmount(k)
			}
			a, err := finUsecase.CreateAccount(actor, in)
			if err != nil {
				return result{}, err
			}
			return result{Messages: []string{fmt.Sprintf("Account added: %s, balance %s.", a.Name, a.Balance)}}, nil
		case "project":
			p, err := finUsecase.CreateProject(actor, finUsecase.ProjectIn{Name: f["label"]})
			if err != nil {
				return result{}, err
			}
			return result{Messages: []string{"Project added: " + p.Name + "."}}, nil
		}
		kind := "expense"
		if f["what"] == "income" {
			kind = "income"
		}
		c, err := finUsecase.CreateCategory(actor, finUsecase.CategoryIn{Name: f["label"], Kind: kind})
		if err != nil {
			return result{}, err
		}
		return result{Messages: []string{fmt.Sprintf("%s category added: %s.", map[string]string{"expense": "Spending", "income": "Income"}[kind], c.Name)}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		switch f["what"] {
		case "account":
			for _, a := range finAccounts(actor) {
				if strings.EqualFold(a.Name, f["label"]) {
					return []string{fmt.Sprintf("the account “%s” exists with %s.", a.Name, formatNaira(a.Balance))}
				}
			}
		case "project":
			for _, p := range finProjects(actor) {
				if strings.EqualFold(p.Name, f["label"]) {
					return []string{"the project “" + p.Name + "” exists."}
				}
			}
		default:
			kind := "expense"
			if f["what"] == "income" {
				kind = "income"
			}
			for _, c := range finCategories(actor, kind) {
				if strings.EqualFold(c.Name, f["label"]) {
					return []string{"the category “" + c.Name + "” exists."}
				}
			}
		}
		return []string{"Problem: I cannot find “" + f["label"] + "” in the books after adding it."}
	}
	return fl
}

// ---------------------------------------------------------------- close a month

func openPastMonths(act userModel.Users) []string {
	d, err := finUsecase.GetDashboard(act)
	if err != nil {
		return nil
	}
	return d.MonthsOpenPast
}

func monthOptions(db *gorm.DB, f fields) []model.Option {
	act := finActor(db, f)
	ms := openPastMonths(act)
	// a month already chosen (one with no activity does not show in the dashboard's list) stays a valid choice
	if chosen := strings.TrimPrefix(f["month"], "m"); chosen != "" && chosen != f["month"] && monthEndedAndOpen(act, chosen) {
		have := false
		for _, m := range ms {
			have = have || m == chosen
		}
		if !have {
			ms = append([]string{chosen}, ms...)
		}
	}
	names := map[string]int{}
	for _, m := range ms {
		names[monthWords2(m)[:len(monthWords2(m))-5]]++
	}
	var out []model.Option
	for _, m := range ms {
		label := monthWords2(m)
		if short := label[:len(label)-5]; names[short] == 1 {
			label = short
		}
		out = append(out, model.Option{Value: "m" + m, Label: label})
	}
	return out
}

func closeFlow() flowDef {
	fl := flowDef{
		ID: "fin-close", Title: "Close a month", Who: financeWho,
		Keywords: []string{"close a month", "close the month", "close the books", "month end close"},
		Fields: []fieldDef{
			{Key: "month", Kind: model.KindChoice, Prompt: "Which month do you want to close? Tap one.", Options: monthOptions, Match: noMatch,
				Why: "Closing locks a finished month for good, so the numbers in the report for the church can never move.",
				Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
					if p := readPeriod(typed); p.OK && p.Kind == "month" {
						for _, o := range monthOptions(db, f) {
							if o.Value == "m"+p.Month {
								return o.Value, true
							}
						}
					}
					return "", false
				}},
			finNoteField("note", "Add a note for the record? (optional)"),
		},
	}
	fl.Pre = func(db *gorm.DB, text string, f fields) []string {
		p := readPeriod(text)
		if !p.OK || p.Kind != "month" {
			if strings.Contains(normalise(text), "last month") {
				p = readPeriod("last month")
			} else {
				return nil
			}
		}
		act := finActor(db, f)
		if monthEndedAndOpen(act, p.Month) {
			f["month"] = "m" + p.Month // a month with no activity is still a month that can be closed
			return nil
		}
		if p.Month >= finToday().Format("2006-01") {
			return []string{p.Label + " has not ended yet, so it cannot be closed. A month can be closed only after it has ended."}
		}
		return []string{p.Label + " is already closed. A closed month cannot be opened again; later corrections are reversals dated today."}
	}
	fl.Summary = func(db *gorm.DB, f fields) []string {
		m := strings.TrimPrefix(f["month"], "m")
		lines := []string{"Close " + monthWords2(m) + " for good."}
		cl, err := finUsecase.MonthChecklist(finActor(db, f), m)
		if err != nil {
			return lines
		}
		if cl.OpenItems == 0 {
			lines = append(lines, "The checklist is clear: nothing is waiting.")
		} else {
			lines = append(lines, fmt.Sprintf("Before you close, %d thing(s) are not done:", cl.OpenItems))
			for _, it := range cl.Items {
				if it.Open {
					lines = append(lines, "• "+it.Detail)
				}
			}
			lines = append(lines, "I will still close it if you say Yes: closing is never refused for these.")
		}
		return append(lines, "After this nothing can be added to that month and it cannot be opened again. A later correction is a reversal dated today.")
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		m := strings.TrimPrefix(f["month"], "m")
		mv, err := finUsecase.CloseMonth(actor, m, noteOf(f))
		if err != nil {
			return result{}, err
		}
		msgs := []string{monthWords2(mv.Month) + " is closed."}
		for _, w := range mv.Warnings {
			msgs = append(msgs, "Still open when it closed: "+w)
		}
		return result{Messages: msgs}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		m := strings.TrimPrefix(f["month"], "m")
		ms, err := finUsecase.ListMonths(actor)
		if err == nil {
			for _, x := range ms {
				if x.Month == m && x.Status == "closed" {
					return []string{monthWords2(m) + " shows as closed."}
				}
			}
		}
		return []string{"Problem: " + monthWords2(m) + " does not show as closed."}
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"I read you the month's checklist first: receipts missing, open advances, reports waiting, bank checks, budgets over and cash counts.",
			"Closing is never refused for those, but it is final: the month is locked."}
	}
	return fl
}

// ---------------------------------------------------------------- warnings: understood, run the checks

func warningOptions(db *gorm.DB, f fields) []model.Option {
	list, err := finUsecase.ListWarnings(finActor(db, f), "open")
	if err != nil {
		return nil
	}
	var out []model.Option
	for _, w := range list {
		out = append(out, model.Option{Value: choiceVal("w", w.ID), Label: w.Title})
	}
	return out
}

func warningByWords(act userModel.Users, words string) []finUsecase.WarningView {
	list, err := finUsecase.ListWarnings(act, "open")
	if err != nil {
		return nil
	}
	toks := strings.Fields(normalise(words))
	stop := toSet("the", "a", "an", "warning", "warnings", "flag", "flagged", "as", "is", "was", "that", "this", "understood", "understand", "fine", "ok", "okay", "mark", "about", "one", "it", "i", "to", "for", "of")
	best := 0
	var out []finUsecase.WarningView
	for _, w := range list {
		hay := strings.Fields(normalise(w.Title + " " + w.CheckLabel + " " + w.CheckKey))
		score := 0
		for _, t := range toks {
			if stop[t] || len(t) < 3 {
				continue
			}
			for _, h := range hay {
				if t == h || (len(t) >= 5 && fuzzyEq(t, h)) {
					score++
					break
				}
			}
		}
		if score > best {
			best, out = score, []finUsecase.WarningView{w}
		} else if score == best && score > 0 {
			out = append(out, w)
		}
	}
	return out
}

func understoodFlow() flowDef {
	fl := flowDef{
		ID: "fin-understood", Title: "Mark a warning understood", Who: financeWho,
		Keywords: []string{"mark a warning understood", "warning understood", "mark understood"},
		Fields: []fieldDef{
			{Key: "warning", Kind: model.KindChoice, Prompt: "Which warning? Tap one.", Options: warningOptions, Match: noMatch,
				Why: "I need to know which warning you have looked at.",
				Auto: func(db *gorm.DB, f fields) (string, bool) {
					if o := warningOptions(db, f); len(o) == 1 {
						return o[0].Value, true
					}
					return "", false
				},
				Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
					if m := warningByWords(finActor(db, f), typed); len(m) == 1 {
						return choiceVal("w", m[0].ID), true
					}
					return "", false
				}},
			{Key: "note", Kind: model.KindText, Prompt: "Why is it fine? Write a short note (3 to 200 letters).",
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					v = strings.TrimSpace(v)
					if n := len([]rune(v)); n < 3 || n > 200 {
						return "", errors.New("Write a short note of 3 to 200 letters saying why this is fine.")
					}
					return v, nil
				}, Why: "The note stays with the warning in the record, so you can see later why you let it pass."},
		},
	}
	fl.Pre = func(db *gorm.DB, text string, f fields) []string {
		fl := findFlow("fin-understood")
		body := text
		note := ""
		if loc := regexp.MustCompile(`(?i)(?:\bbecause\b|\bsince\b|\breason:?\s|\bnote:?\s|[,:;-])\s*`).FindStringIndex(text); loc != nil {
			body, note = text[:loc[0]], strings.TrimSpace(text[loc[1]:])
		}
		if m := warningByWords(finActor(db, f), body); len(m) == 1 {
			finSet(db, fl, f, "warning", choiceVal("w", m[0].ID), true, false)
		}
		if len([]rune(note)) >= 3 {
			finSet(db, fl, f, "note", note, false, false)
		}
		return nil
	}
	fl.Summary = func(db *gorm.DB, f fields) []string {
		id, _ := choiceID("w", f["warning"])
		lines := []string{"Mark this warning as understood:"}
		if w, ok, _ := finUsecase.OpenWarningByID(finActor(db, f), id); ok {
			lines = append(lines, w.Title, w.Why)
		}
		return append(lines, "Your note: "+f["note"], "It stays on record, and comes back by itself only if the problem gets worse.")
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		id, _ := choiceID("w", f["warning"])
		w, err := finUsecase.MarkUnderstood(actor, id, f["note"])
		if err != nil {
			return result{}, err
		}
		f["done_id"] = strconv.FormatUint(uint64(w.ID), 10)
		return result{Messages: []string{"Marked as understood: " + w.Title + ". Your note is kept with it."}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		w, ok, _ := finUsecase.OpenWarningByID(actor, doneID(f))
		if !ok || w.Status != "understood" {
			return []string{"Problem: the warning does not show as understood."}
		}
		return []string{"the warning shows as understood, with your note."}
	}
	return fl
}

func runChecksFlow() flowDef {
	return flowDef{
		ID: "fin-run", Title: "Run the checks now", Who: financeWho,
		Keywords: []string{"run the checks", "run checks now", "check the books"},
		Summary: func(db *gorm.DB, f fields) []string {
			return []string{"Run all the Finance checks now (budget pace, cash runway, duplicates, unusual amounts, receipts, advances, month end).", "It changes no money; it only refreshes your warnings list. It can be run once a minute."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			r, err := finUsecase.RunWarningsNow(actor)
			if err != nil {
				return result{}, err
			}
			return result{Messages: []string{fmt.Sprintf("Checks done: %d new, %d updated, %d cleared. %d warning(s) are open.", r.Created, r.Updated, r.Resolved, r.Open)},
				Follow: []model.Option{{Value: "warnings", Label: "Show my warnings", Flow: "fin-warnings"}}}, nil
		},
	}
}

// monthEndedAndOpen: the month is over and has not been closed.
func monthEndedAndOpen(act userModel.Users, month string) bool {
	if len(month) != 7 || month >= finToday().Format("2006-01") {
		return false
	}
	ms, err := finUsecase.ListMonths(act)
	if err != nil {
		return false
	}
	for _, m := range ms {
		if m.Month == month && m.Status == "closed" {
			return false
		}
	}
	return true
}
