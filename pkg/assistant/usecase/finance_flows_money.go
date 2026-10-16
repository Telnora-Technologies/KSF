package usecase

// The Finance Assistant, part 5: the flows that move money. Record a payment, record money in, move money between
// accounts, reverse an entry. Each shows a summary (with the checks), waits for Yes, calls the same Finance
// function the screens use, and reads the record back.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func financeAllFlows() []flowDef {
	var all []flowDef
	all = append(all, financeMoneyFlows()...)
	all = append(all, financePeopleFlows()...)
	all = append(all, financeBooksFlows()...)
	all = append(all, financeLookupFlows()...)
	all = append(all, financeDocFlows()...)
	all = append(all, financeConfirmFlows()...)
	all = append(all, financeSeatFlows()...)
	all = append(all, financeWallFlows()...)
	return all
}

func financeMoneyFlows() []flowDef {
	return []flowDef{payFlow(), incomeFlow(), transferFlow(), reverseFlow()}
}

func doneID(f fields) uint { id, _ := num(f["done_id"]); return id }

// ---------------------------------------------------------------- record a payment

func autoPayAccount(db *gorm.DB, f fields) (string, bool) {
	act := finActor(db, f)
	accts := finAccounts(act)
	if h, ok := payeeHint(act, f["payee"]); ok {
		for _, a := range accts {
			if a.ID == h.AcctID {
				f["note_account"] = fmt.Sprintf("I used %s, the account of your last payment to %s.", a.Name, f["payee"])
				return choiceVal("a", a.ID), true
			}
		}
	}
	if f["said"] == "1" {
		if a, ok := usualCashAccount(accts); ok {
			f["note_account"] = "I used " + a.Name + " (the usual). Say “from the bank” to change it."
			return choiceVal("a", a.ID), true
		}
	}
	return "", false
}

func autoPayCategory(db *gorm.DB, f fields) (string, bool) {
	act := finActor(db, f)
	cats := finCategories(act, "expense")
	if hint := f["hint"]; hint != "" {
		if m := resolveCategories(cats, hint); len(m) == 1 {
			f["note_category"] = fmt.Sprintf("“%s” points to %s.", hint, m[0].Name)
			return choiceVal("c", m[0].ID), true
		}
	}
	if h, ok := payeeHint(act, f["payee"]); ok && h.CatID != 0 {
		for _, c := range cats {
			if c.ID == h.CatID {
				switch {
				case h.N == 1:
					f["note_category"] = fmt.Sprintf("Your last payment to %s was %s.", f["payee"], c.Name)
				case h.Allsame:
					f["note_category"] = fmt.Sprintf("The last %d payments to %s were %s.", h.N, f["payee"], c.Name)
				default:
					f["note_category"] = fmt.Sprintf("Most of the last %d payments to %s were %s.", h.N, f["payee"], c.Name)
				}
				return choiceVal("c", c.ID), true
			}
		}
	}
	return "", false
}

func payFlow() flowDef {
	fl := flowDef{
		ID: "fin-pay", Title: "Record a payment", Who: financeWho,
		Keywords: []string{"record a payment", "record payment", "record an expense", "record expense", "pay someone", "new payment"},
		Fields: []fieldDef{
			{Key: "payee", Kind: model.KindText, Prompt: "Who was paid? (a person or a shop)", Check: checkPayee,
				Why: "The books name who every naira went to, so a payment can be found and checked later."},
			finAmountField("amount", "How much? You can say it like 15k, N15,000 or fifteen thousand.", false),
			finCategoryField("category", "What was it for? Tap a category.", "expense", autoPayCategory),
			finAccountField("account", "Which account did it come from?", autoPayAccount),
			finDayField("When was it paid?"),
			finProjectField(),
			finNoteField("note", "Add a note? (optional)"),
		},
	}
	fl.Pre = prePay
	fl.Summary = sumPay
	fl.Execute = execPay
	fl.Verify = verifyPay
	fl.Explain = explainPay
	warners["fin-pay"] = warnPay
	return fl
}

func prePay(db *gorm.DB, text string, f fields) []string {
	fl := findFlow("fin-pay")
	act := finActor(db, f)
	f["said"] = "1"
	var said []string
	accts, cats := finAccounts(act), finCategories(act, "expense")
	text = dropNegated(text, nameList(accts, cats))
	payee, purpose, parts := payeeAndPurpose(text)
	if payee != "" && !hasPayVerb(text) && (len(resolveAccounts(accts, payee)) > 0 || len(resolveCategories(cats, payee)) > 0) {
		payee = "" // "make it welfare" or "change it to the bank" is a correction, not a name
	}
	if parts.HasMoney {
		said = append(said, finSetAmount(db, fl, f, "amount", parts.Money)...)
		if parts.Money.Others > 0 {
			said = append(said, "I found more than one amount. I used the first, "+formatNaira(parts.Money.Kobo)+". Pay the others one at a time.")
		}
	}
	if payee != "" {
		if good, msg := finSet(db, fl, f, "payee", payee, false, false); !good && msg != "" {
			said = append(said, msg)
		}
	}
	// the account: "from the bank", "out of petty cash", or the account words anywhere outside the payee's name
	words := parts.Cues["from"]
	if words == "" {
		words = hintWords(strings.Replace(text, payee, " ", 1))
	}
	said = append(said, accountFromWords(db, fl, f, "account", words, true)...)
	if purpose != "" {
		f["hint"] = purpose
		if _, set := f["note"]; !set {
			f["note"] = trimTo(purpose, 200)
		}
		categoryFromWords(db, fl, f, "category", purpose, "expense", false)
	} else {
		f["hint"] = hintWords(strings.Replace(text, payee, " ", 1))
		categoryFromWords(db, fl, f, "category", f["hint"], "expense", false)
	}
	if cid, ok := choiceID("c", f["category"]); ok && f["note_category"] == "" {
		bindNote(f, "category", fmt.Sprintf("I chose %s from your words.", catName(finCategories(act, "expense"), cid)))
	}
	if d, ok := finDateIn(text); ok {
		if good, msg := finSet(db, fl, f, "date", d, false, true); !good && msg != "" {
			said = append(said, msg)
			f["date_bad"] = "1" // ask the day again instead of quietly using today
		}
	}
	// the project, if the sentence names one
	if ps := finProjects(act); len(ps) > 0 {
		if m := resolveCategories(ps, text); len(m) == 1 {
			finSet(db, fl, f, "project", choiceVal("p", m[0].ID), true, false)
		}
	}
	if len(finAccounts(act)) == 0 {
		said = append(said, "There is no account yet. Say, for example: add an account called Cash on hand.")
	}
	// ask which payee when the first word fits more than one earlier payee
	_ = act
	return said
}

func sumPay(db *gorm.DB, f fields) []string {
	act := finActor(db, f)
	accts := finAccounts(act)
	aid, _ := choiceID("a", f["account"])
	cats := finCategories(act, "expense")
	cid, _ := choiceID("c", f["category"])
	k := koboOfField(f["amount"])
	lines := []string{fmt.Sprintf("Record a payment of %s to %s, from %s.", formatNaira(k), f["payee"], accountName(accts, aid))}
	lines = append(lines, "Category: "+catName(cats, cid)+". Day: "+prettyDay(fieldDay(f["date"]))+".")
	if pid, ok := choiceID("p", f["project"]); ok {
		lines = append(lines, "Project: "+catName(finProjects(act), pid)+".")
	}
	if n := noteOf(f); n != "" {
		lines = append(lines, "Note: "+n)
	}
	lines = append(lines, notesFor(f, "category", "account")...)
	lines = append(lines, amountCheckLines(f, "amount")...)
	if k > 0 {
		for _, a := range accts {
			if a.ID == aid && a.Balance-k >= 0 {
				lines = append(lines, fmt.Sprintf("After this, %s will have %s.", a.Name, formatNaira(a.Balance-k)))
			}
		}
		if rl := receiptLine(act, f["date"], k); rl != "" {
			lines = append(lines, rl)
		}
	}
	return lines
}

func execPay(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	aid, _ := choiceID("a", f["account"])
	cid, _ := choiceID("c", f["category"])
	pid, _ := choiceID("p", f["project"])
	ev, err := finUsecase.RecordPayment(actor, finUsecase.PaymentIn{
		Payee: f["payee"], Amount: finAmount(koboOfField(f["amount"])), Date: fieldDay(f["date"]), AccountID: aid, CategoryID: cid, ProjectID: pid, Note: noteOf(f),
	})
	if err != nil {
		return result{}, err
	}
	f["done_id"] = strconv.FormatUint(uint64(ev.ID), 10)
	msgs := []string{fmt.Sprintf("Recorded: %s paid to %s from %s (%s), %s. It is entry #%d.", ev.Amount, ev.Counterparty, ev.AccountName, ev.CategoryName, prettyDay(ev.OccurredOn), ev.ID)}
	for _, w := range ev.Warnings {
		msgs = append(msgs, "Note: "+w)
	}
	if ev.ReceiptMissing && ev.ReceiptDueOn != "" {
		msgs = append(msgs, "The receipt photo is due by "+prettyDate(ev.ReceiptDueOn)+". Add it from the Payments screen when you have it.")
	}
	return result{Messages: msgs, Follow: []model.Option{{Value: "rev-" + f["done_id"], Label: "Undo that (reverse it)", Flow: "fin-reverse", Fields: map[string]string{"entry": "#" + f["done_id"]}}}}, nil
}

func verifyEntry(db *gorm.DB, actor userModel.Users, f fields, wantKobo int64, wantAcct uint) []string {
	id := doneID(f)
	ev, found, err := finUsecase.EntryByID(actor, id)
	if err != nil || !found {
		return []string{"Problem: I cannot find entry #" + strconv.Itoa(int(id)) + " in the books."}
	}
	if ev.AmountKobo != wantKobo || (wantAcct != 0 && ev.AccountID != wantAcct) {
		return []string{fmt.Sprintf("Problem: entry #%d shows %s in %s, which is not what was asked.", id, ev.Amount, ev.AccountName)}
	}
	bal := ""
	for _, a := range finAccounts(actor) {
		if a.ID == ev.AccountID {
			bal = fmt.Sprintf(" %s now has %s.", a.Name, formatNaira(a.Balance))
		}
	}
	return []string{fmt.Sprintf("entry #%d is saved: %s, %s.%s", id, ev.Amount, prettyDay(ev.OccurredOn), bal)}
}

func verifyPay(db *gorm.DB, actor userModel.Users, f fields) []string {
	aid, _ := choiceID("a", f["account"])
	return verifyEntry(db, actor, f, koboOfField(f["amount"]), aid)
}

func explainPay(db *gorm.DB, f fields) []string {
	out := []string{
		"A payment is written to the books and can never be edited or deleted. If it is wrong, it is reversed with a reason, and both stay on record.",
		"The account cannot go below zero, and a day in a closed month is refused.",
		"I compare it with the earlier payments to the same person and the same category, with the limits you set for the warnings.",
	}
	out = append(out, notesFor(f, "category", "account")...)
	if k := koboOfField(f["amount"]); k > 0 {
		if rl := receiptLine(finActor(db, f), f["date"], k); rl != "" {
			out = append(out, rl)
		}
	}
	return out
}

// ---------------------------------------------------------------- record money in

func autoIncomeCategory(db *gorm.DB, f fields) (string, bool) {
	cats := finCategories(finActor(db, f), "income")
	hint := f["hint"] + " " + f["source"]
	if m := resolveCategories(cats, hint); len(m) == 1 {
		f["note_category"] = fmt.Sprintf("That sounds like %s.", m[0].Name)
		return choiceVal("c", m[0].ID), true
	}
	return "", false
}

func autoIncomeAccount(db *gorm.DB, f fields) (string, bool) {
	if f["said"] != "1" {
		return "", false
	}
	if a, ok := usualCashAccount(finAccounts(finActor(db, f))); ok {
		f["note_account"] = "I put it into " + a.Name + " (the usual). Say “into the bank” to change it."
		return choiceVal("a", a.ID), true
	}
	return "", false
}

var incomeFromRe = regexp.MustCompile(`(?i)\b(?:from|by)\s+([^,.]+?)(?:\s+(?:for|into|in|to|on|as|towards)\b|[,.]|$)`)

func incomeFlow() flowDef {
	fl := flowDef{
		ID: "fin-income", Title: "Record money in", Who: financeWho,
		Keywords: []string{"record money in", "record income", "money in", "record a donation", "record an offering", "received money"},
		Fields: []fieldDef{
			{Key: "source", Kind: model.KindText, Prompt: "Who or what did the money come from? (a person, or Koinonia Global)", Check: checkName(120, "name"),
				Why: "Every naira that comes in is written with where it came from, so the church can be given a clean account."},
			finAmountField("amount", "How much came in? You can say it like 50k or N50,000.", false),
			finCategoryField("category", "What kind of money is it? Tap one.", "income", autoIncomeCategory),
			finAccountField("account", "Which account did it go into?", autoIncomeAccount),
			finDayField("When did it come in?"),
			finNoteField("note", "Add a note? (optional)"),
		},
	}
	fl.Pre = preIncome
	fl.Summary = sumIncome
	fl.Execute = execIncome
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		aid, _ := choiceID("a", f["account"])
		return verifyEntry(db, actor, f, koboOfField(f["amount"]), aid)
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"Money in is written to the books with the next printable receipt number (like KSF-2026-0004), and can never be edited or deleted.",
			"If it was entered wrongly, it is reversed with a reason, and both stay on record."}
	}
	return fl
}

func preIncome(db *gorm.DB, text string, f fields) []string {
	fl := findFlow("fin-income")
	f["said"] = "1"
	var said []string
	actI := finActor(db, f)
	text = dropNegated(text, nameList(finAccounts(actI), finCategories(actI, "income")))
	p := cutSentence(text)
	if p.HasMoney {
		said = append(said, finSetAmount(db, fl, f, "amount", p.Money)...)
	}
	src := p.Cues["from"]
	if src == "" {
		src = p.Cues["by"]
	}
	if src == "" && p.Head != "" && !regexp.MustCompile(`(?i)^(money|cash|income|funds?|donation|offering|gift)$`).MatchString(p.Head) {
		src = p.Head
	}
	// "the church released 500k": the church is the source
	low := strings.ToLower(text)
	if src == "" && (strings.Contains(low, "church") || strings.Contains(low, "koinonia")) {
		src = "Koinonia Global"
	}
	if src != "" {
		// "from mrs ade into the bank": cut at the account words
		for _, cut := range []string{" into ", " in the ", " to the "} {
			if i := strings.Index(strings.ToLower(src), cut); i > 0 {
				src = src[:i]
			}
		}
		srcName := niceName(trimStopWords(src))
		if ls := strings.ToLower(srcName); ls == "church" || ls == "koinonia" || ls == "the church" || ls == "church office" || ls == "head office" {
			srcName = "Koinonia Global"
		}
		if good, msg := finSet(db, fl, f, "source", srcName, false, false); !good && msg != "" {
			said = append(said, msg)
		}
	}
	f["hint"] = hintWords(text)
	categoryFromWords(db, fl, f, "category", text, "income", false)
	words := p.Cues["into"]
	if words == "" {
		words = p.Cues["in"]
	}
	if words == "" {
		words = p.Cues["to"]
	}
	if words == "" {
		words = hintWords(strings.Replace(text, src, " ", 1))
	}
	said = append(said, accountFromWords(db, fl, f, "account", words, true)...)
	if d, ok := finDateIn(text); ok {
		if good, msg := finSet(db, fl, f, "date", d, false, true); !good && msg != "" {
			said = append(said, msg)
			f["date_bad"] = "1" // ask the day again instead of quietly using today
		}
	}
	if note := p.Cues["for"]; note != "" {
		if _, set := f["note"]; !set {
			f["note"] = trimTo(note, 200)
		}
	}
	return said
}

func sumIncome(db *gorm.DB, f fields) []string {
	act := finActor(db, f)
	accts := finAccounts(act)
	aid, _ := choiceID("a", f["account"])
	cid, _ := choiceID("c", f["category"])
	k := koboOfField(f["amount"])
	lines := []string{fmt.Sprintf("Record %s received from %s, into %s.", formatNaira(k), f["source"], accountName(accts, aid)),
		"Kind: " + catName(finCategories(act, "income"), cid) + ". Day: " + prettyDay(fieldDay(f["date"])) + "."}
	if n := noteOf(f); n != "" {
		lines = append(lines, "Note: "+n)
	}
	lines = append(lines, notesFor(f, "category", "account")...)
	lines = append(lines, amountCheckLines(f, "amount")...)
	for _, a := range accts {
		if a.ID == aid && k > 0 {
			lines = append(lines, fmt.Sprintf("After this, %s will have %s.", a.Name, formatNaira(a.Balance+k)))
		}
	}
	lines = append(lines, "It gets the next printable receipt number.")
	return lines
}

func execIncome(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	aid, _ := choiceID("a", f["account"])
	cid, _ := choiceID("c", f["category"])
	ev, err := finUsecase.RecordIncome(actor, finUsecase.IncomeIn{
		Source: f["source"], Amount: finAmount(koboOfField(f["amount"])), Date: fieldDay(f["date"]), AccountID: aid, CategoryID: cid, Note: noteOf(f),
	})
	if err != nil {
		return result{}, err
	}
	f["done_id"] = strconv.FormatUint(uint64(ev.ID), 10)
	msg := fmt.Sprintf("Recorded: %s received from %s into %s (%s), %s. It is entry #%d", ev.Amount, ev.Counterparty, ev.AccountName, ev.CategoryName, prettyDay(ev.OccurredOn), ev.ID)
	if ev.ReceiptNumber != "" {
		msg += ", receipt number " + ev.ReceiptNumber
	}
	msgs := []string{msg + "."}
	for _, w := range ev.Warnings {
		msgs = append(msgs, "Note: "+w)
	}
	return result{Messages: msgs, Follow: []model.Option{{Value: "rev-" + f["done_id"], Label: "Undo that (reverse it)", Flow: "fin-reverse", Fields: map[string]string{"entry": "#" + f["done_id"]}}}}, nil
}

// ---------------------------------------------------------------- move money between accounts

func transferFlow() flowDef {
	fl := flowDef{
		ID: "fin-transfer", Title: "Move money between accounts", Who: financeWho,
		Keywords: []string{"move money between accounts", "transfer money", "move money to the bank", "deposit money"},
		Fields: []fieldDef{
			finAccountField("from_account", "Which account does the money leave?", nil),
			finAccountField("to_account", "Which account does it go into?", nil),
			finAmountField("amount", "How much? You can say it like 40k.", false),
			finDayField("When was it moved?"),
			finNoteField("note", "Add a note? (optional)"),
		},
	}
	fl.Pre = preTransfer
	fl.Summary = func(db *gorm.DB, f fields) []string {
		accts := finAccounts(finActor(db, f))
		a, _ := choiceID("a", f["from_account"])
		b, _ := choiceID("a", f["to_account"])
		k := koboOfField(f["amount"])
		lines := []string{fmt.Sprintf("Move %s from %s to %s. Day: %s.", formatNaira(k), accountName(accts, a), accountName(accts, b), prettyDay(fieldDay(f["date"])))}
		if n := noteOf(f); n != "" {
			lines = append(lines, "Note: "+n)
		}
		lines = append(lines, amountCheckLines(f, "amount")...)
		for _, x := range accts {
			if x.ID == a && k > 0 {
				if x.Balance-k < 0 {
					lines = append(lines, fmt.Sprintf("Warning: %s has only %s, so this would take it below zero. It will be refused.", x.Name, formatNaira(x.Balance)))
				} else {
					lines = append(lines, fmt.Sprintf("After this, %s will have %s.", x.Name, formatNaira(x.Balance-k)))
				}
			}
			if x.ID == b && k > 0 {
				lines = append(lines, fmt.Sprintf("%s will have %s.", x.Name, formatNaira(x.Balance+k)))
			}
		}
		if a != 0 && a == b {
			lines = append(lines, "Warning: the two accounts are the same one. Change one of them.")
		}
		return lines
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		a, _ := choiceID("a", f["from_account"])
		b, _ := choiceID("a", f["to_account"])
		tr, err := finUsecase.Transfer(actor, finUsecase.TransferIn{FromAccountID: a, ToAccountID: b, Amount: finAmount(koboOfField(f["amount"])), Date: fieldDay(f["date"]), Note: noteOf(f)})
		if err != nil {
			return result{}, err
		}
		f["done_id"] = strconv.FormatUint(uint64(tr.Out.ID), 10)
		return result{Messages: []string{fmt.Sprintf("Moved: %s from %s to %s. The two lines are entries #%d and #%d.", tr.Out.Amount, tr.Out.AccountName, tr.In.AccountName, tr.Out.ID, tr.In.ID)},
			Follow: []model.Option{{Value: "rev-" + f["done_id"], Label: "Undo that (reverse it)", Flow: "fin-reverse", Fields: map[string]string{"entry": "#" + f["done_id"]}}}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		a, _ := choiceID("a", f["from_account"])
		return verifyEntry(db, actor, f, koboOfField(f["amount"]), a)
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"A transfer is two linked lines written together or not at all. It is not income and not spending.",
			"The account it leaves cannot go below zero. Reversing either line reverses both."}
	}
	return fl
}

func preTransfer(db *gorm.DB, text string, f fields) []string {
	fl := findFlow("fin-transfer")
	f["said"] = "1"
	var said []string
	p := cutSentence(text)
	if p.HasMoney {
		said = append(said, finSetAmount(db, fl, f, "amount", p.Money)...)
	}
	low := normalise(text)
	accts := finAccounts(finActor(db, f))
	cash, haveCash := usualCashAccount(accts)
	from := p.Cues["from"]
	to := p.Cues["to"]
	if to == "" {
		to = p.Cues["into"]
	}
	if to == "" {
		to = p.Cues["in"]
	}
	if from != "" {
		said = append(said, accountFromWords(db, fl, f, "from_account", from, true)...)
	}
	if to != "" {
		said = append(said, accountFromWords(db, fl, f, "to_account", to, true)...)
	}
	switch {
	case regexp.MustCompile(`\b(deposit|deposited|bank in|pay in|paid in)\b`).MatchString(low) && from == "" && haveCash:
		finSet(db, fl, f, "from_account", choiceVal("a", cash.ID), true, false)
	case regexp.MustCompile(`\b(withdraw|withdrew|withdrawal|draw)\b`).MatchString(low) && to == "" && haveCash:
		finSet(db, fl, f, "to_account", choiceVal("a", cash.ID), true, false)
	}
	if d, ok := finDateIn(text); ok {
		if good, msg := finSet(db, fl, f, "date", d, false, true); !good && msg != "" {
			said = append(said, msg)
			f["date_bad"] = "1" // ask the day again instead of quietly using today
		}
	}
	return said
}

// ---------------------------------------------------------------- reverse an entry

var (
	entryIDRe     = regexp.MustCompile(`(?i)(?:#|\bentry\s+|\bline\s+|\bid\s+|\bnumber\s+|\bno\.?\s*)(\d{1,9})\b|^\s*(\d{1,9})\s*$`)
	lastWordRe    = regexp.MustCompile(`(?i)\b(last|latest|recent|previous|newest|most recent)\b`)
	reasonCueRe   = regexp.MustCompile(`(?i)(?:\bbecause\b|\breason(?: is|:)?\s|\bsince\b|\bas it was\b|\bit was\b|\bthey were\b|\bentered twice\b|\bby mistake\b|\bwrong (?:person|amount|account|payee)\b|\bpaid twice\b|\bdouble entry\b)`)
	reverseVerbRe = regexp.MustCompile(`(?i)^\s*(?:please\s+|abeg\s+)?(?:reverse|undo|void|cancel|take back|remove|reverse out|correct|reverse the entry|revert)\b\s*`)
)

// findEntry works out which ledger line the words mean: "#123", "the last payment", "the 15k to musa".
func findEntry(act userModel.Users, ref string) (finUsecase.EntryView, error) {
	ref = strings.TrimSpace(ref)
	if ref == "" {
		return finUsecase.EntryView{}, fmt.Errorf("Tell me which entry: its number like #123, “the last payment”, or “the 15k to Musa”.")
	}
	if m := entryIDRe.FindStringSubmatch(ref); m != nil {
		s := m[1]
		if s == "" {
			s = m[2]
		}
		id, _ := strconv.Atoi(s)
		ev, ok, err := finUsecase.EntryByID(act, uint(id))
		if err != nil {
			return ev, err
		}
		if !ok {
			return ev, fmt.Errorf("I cannot find entry #%d in the books.", id)
		}
		return ev, reversibleOrWhy(ev)
	}
	low := strings.ToLower(ref)
	kind := ""
	switch {
	case regexp.MustCompile(`\b(payment|payments|expense|spent|paid|pay)\b`).MatchString(low):
		kind = "expense"
	case regexp.MustCompile(`\b(income|received|donation|offering|money in)\b`).MatchString(low):
		kind = "income"
	case regexp.MustCompile(`\badvance\b`).MatchString(low):
		kind = "advance"
	case regexp.MustCompile(`\btransfer\b`).MatchString(low):
		kind = "transfer_out"
	}
	var want int64
	rest := ref
	if m, ok := findMoney(ref, false); ok && m.Problem == "" {
		want = m.Kobo
		rest = stripSpan(ref, m)
	}
	// the payee words: what is left after the filler
	filler := toSet("the", "a", "an", "last", "latest", "recent", "previous", "newest", "most", "payment", "payments", "expense", "income", "entry", "that", "this", "one", "my",
		"to", "from", "for", "of", "paid", "pay", "received", "donation", "offering", "money", "in", "transfer", "advance", "i", "we", "it", "please", "made", "gave", "give", "sent")
	var payee []string
	for _, t := range strings.Fields(normalise(rest)) {
		if !filler[t] {
			payee = append(payee, t)
		}
	}
	q := strings.Join(payee, " ")
	page, err := finUsecase.ListLedger(act, finUsecase.LedgerFilter{Kind: kind, Q: q, Limit: 200})
	if err != nil {
		return finUsecase.EntryView{}, err
	}
	var cands []finUsecase.EntryView
	for _, e := range page.Items {
		if e.Reversed || e.Kind == "reversal" || e.Kind == "opening" || e.Kind == "advance_return" || e.Kind == "count_adjustment" {
			continue
		}
		if kind == "" && e.Kind == "transfer_in" {
			continue
		}
		if want > 0 && e.AmountKobo != want {
			continue
		}
		cands = append(cands, e)
	}
	if len(cands) == 0 {
		return finUsecase.EntryView{}, fmt.Errorf("I could not find an entry like that. Say its number (like #123), or “the last payment”.")
	}
	if len(cands) > 1 && !lastWordRe.MatchString(low) && (q != "" || want > 0) {
		var lines []string
		for i, e := range cands {
			if i >= 4 {
				break
			}
			lines = append(lines, entryBrief(e))
		}
		return finUsecase.EntryView{}, fmt.Errorf("More than one entry fits: %s. Say the number of the one you mean, like #%d.", strings.Join(lines, "; "), cands[0].ID)
	}
	return cands[0], reversibleOrWhy(cands[0])
}

func entryBrief(e finUsecase.EntryView) string {
	who := strings.TrimSpace(e.Counterparty)
	if who == "" {
		who = e.Kind
	}
	return fmt.Sprintf("#%d %s %s on %s", e.ID, e.Amount, who, prettyDay(e.OccurredOn))
}

func reversibleOrWhy(e finUsecase.EntryView) error {
	switch {
	case e.Reversed:
		return fmt.Errorf("Entry #%d has already been reversed.", e.ID)
	case e.Kind == "reversal":
		return fmt.Errorf("Entry #%d is itself a reversal, and a reversal cannot be reversed. Record the payment or income again instead.", e.ID)
	case e.Kind == "advance_return":
		return fmt.Errorf("Entry #%d settles an advance and cannot be reversed on its own.", e.ID)
	}
	return nil
}

func reverseFlow() flowDef {
	fl := flowDef{
		ID: "fin-reverse", Title: "Reverse an entry", Who: financeWho,
		Keywords: []string{"reverse an entry", "reverse a payment", "reverse the last payment", "undo a payment", "correct a payment"},
		Fields: []fieldDef{
			{Key: "entry", Kind: model.KindText, Prompt: "Which entry? Say its number like #123, “the last payment”, or “the 15k to Musa”.",
				Why: "Nothing is ever deleted. A mistake is put right by a reversal, so I must know exactly which entry.",
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					e, err := findEntry(finActor(db, f), v)
					if err != nil {
						return "", err
					}
					return "#" + strconv.FormatUint(uint64(e.ID), 10), nil
				}},
			{Key: "reason", Kind: model.KindText, Prompt: "Why is it being reversed? (a short reason, at least 3 letters)",
				Why: "The record keeps the reason forever, next to the reversal, so anyone reading the books later understands.",
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					v = strings.TrimSpace(v)
					if n := len([]rune(v)); n < 3 || n > 200 {
						return "", fmt.Errorf("Give a reason of 3 to 200 letters.")
					}
					return v, nil
				}},
		},
	}
	fl.Pre = preReverse
	fl.Summary = func(db *gorm.DB, f fields) []string {
		act := finActor(db, f)
		id, _ := entryRefID(f["entry"])
		lines := []string{"Reverse entry #" + strconv.Itoa(int(id)) + "."}
		if ev, ok, _ := finUsecase.EntryByID(act, id); ok {
			lines = append(lines, "It is "+entryPhrase(ev)+", on "+prettyDay(ev.OccurredOn)+".")
			if ev.Direction == "out" {
				lines = append(lines, fmt.Sprintf("The money goes back into %s.", ev.AccountName))
			} else {
				lines = append(lines, fmt.Sprintf("The money comes back out of %s.", ev.AccountName))
			}
			if m := ev.Month; m != "" {
				if closedMonthOf(act, ev.OccurredOn) != "" {
					lines = append(lines, monthWords2(m)+" is closed, so the reversal is dated today, in the open month.")
				}
			}
			if ev.Kind == "transfer_out" || ev.Kind == "transfer_in" {
				lines = append(lines, "This is half of a transfer, so both halves are reversed.")
			}
		}
		lines = append(lines, "Reason: "+f["reason"], "Nothing is deleted: the original stays in the books with the reversal beside it.")
		return lines
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		id, _ := entryRefID(f["entry"])
		res, err := finUsecase.Reverse(actor, id, f["reason"])
		if err != nil {
			return result{}, err
		}
		f["done_id"] = strconv.FormatUint(uint64(id), 10)
		var nums []string
		for _, r := range res {
			nums = append(nums, "#"+strconv.Itoa(int(r.ID)))
		}
		return result{Messages: []string{fmt.Sprintf("Reversed entry #%d (%s). The reversal is %s, dated today. The original stays on record.", id, res[0].Amount, strings.Join(nums, " and "))}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		id, _ := entryRefID(f["entry"])
		ev, ok, _ := finUsecase.EntryByID(actor, id)
		if !ok {
			return []string{"Problem: I cannot find entry #" + strconv.Itoa(int(id)) + " any more."}
		}
		if !ev.Reversed {
			return []string{"Problem: entry #" + strconv.Itoa(int(id)) + " does not show as reversed."}
		}
		return []string{fmt.Sprintf("entry #%d now shows as reversed.", id)}
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"The books are append-only: no entry is ever edited or deleted. A reversal is a new line with the opposite direction and your reason, dated today.",
			"An entry can be reversed once, and a reversal cannot be reversed (record it again instead)."}
	}
	return fl
}

func entryRefID(v string) (uint, bool) {
	n, err := strconv.ParseUint(strings.TrimPrefix(strings.TrimSpace(v), "#"), 10, 32)
	if err != nil || n == 0 {
		return 0, false
	}
	return uint(n), true
}

func preReverse(db *gorm.DB, text string, f fields) []string {
	fl := findFlow("fin-reverse")
	var said []string
	body := reverseVerbRe.ReplaceAllString(strings.TrimSpace(text), "")
	reason := ""
	if loc := reasonCueRe.FindStringIndex(body); loc != nil {
		cue := strings.ToLower(body[loc[0]:loc[1]])
		start := loc[0]
		if strings.HasPrefix(cue, "because") || strings.HasPrefix(cue, "reason") || strings.HasPrefix(cue, "since") {
			start = loc[1]
		}
		reason = strings.TrimSpace(strings.Trim(body[start:], " ,.-:;"))
		body = strings.TrimSpace(strings.Trim(body[:loc[0]], " ,.-:;"))
	} else if i := strings.IndexAny(body, ",;-"); i > 0 {
		reason = strings.TrimSpace(strings.Trim(body[i+1:], " ,.-:;"))
		body = strings.TrimSpace(body[:i])
	}
	if body != "" {
		if good, msg := finSet(db, fl, f, "entry", body, false, false); !good && msg != "" {
			said = append(said, msg)
		}
	}
	if len([]rune(reason)) >= 3 {
		finSet(db, fl, f, "reason", reason, false, false)
	}
	return said
}

// entryPhrase says what a ledger line is: "a payment of ₦15,000 to Musa from Cash on hand".
func entryPhrase(ev finUsecase.EntryView) string {
	who := strings.TrimSpace(ev.Counterparty)
	switch ev.Kind {
	case "expense":
		return fmt.Sprintf("a payment of %s to %s from %s", ev.Amount, who, ev.AccountName)
	case "income":
		return fmt.Sprintf("money in of %s from %s into %s", ev.Amount, who, ev.AccountName)
	case "advance":
		return fmt.Sprintf("an advance of %s to %s from %s", ev.Amount, who, ev.AccountName)
	case "transfer_out":
		return fmt.Sprintf("a transfer of %s out of %s", ev.Amount, ev.AccountName)
	case "transfer_in":
		return fmt.Sprintf("a transfer of %s into %s", ev.Amount, ev.AccountName)
	case "count_adjustment":
		return fmt.Sprintf("a cash-count adjustment of %s in %s", ev.Amount, ev.AccountName)
	}
	dir := "out of"
	if ev.Direction == "in" {
		dir = "into"
	}
	return fmt.Sprintf("%s %s %s", ev.Amount, dir, ev.AccountName)
}
