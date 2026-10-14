package usecase

// The Finance Assistant, part 6: advances. Give an advance to a person, record that a person retired (accounted
// for) one, and the one money answer anybody may ask: "what do I owe Finance" (their OWN advance only).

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

func financePeopleFlows() []flowDef {
	return []flowDef{advanceFlow(), retireFlow(), mineFlow()}
}

// ---------------------------------------------------------------- give an advance

func dueOptionsFinance(*gorm.DB, fields) []model.Option {
	now := finToday()
	opt := func(days int, label string) model.Option {
		return model.Option{Value: now.AddDate(0, 0, days).Format("2006-01-02"), Label: label}
	}
	return []model.Option{opt(3, "In 3 days"), opt(7, "In a week"), opt(14, "In 2 weeks")}
}

func checkDueDate(db *gorm.DB, v string, f fields) (string, error) {
	d, ok := readDue("due " + v)
	if !ok {
		var err error
		if d, err = parseDate(v); err != nil {
			return "", err
		}
	}
	today := finToday()
	if d < today.Format("2006-01-02") {
		return "", errors.New("That day has already passed. Give a day from today on.")
	}
	if d > today.AddDate(1, 0, 1).Format("2006-01-02") {
		return "", errors.New("That is too far away (at most a year).")
	}
	return d, nil
}

func advanceFlow() flowDef {
	fl := flowDef{
		ID: "fin-advance", Title: "Give an advance", Who: financeWho,
		Keywords: []string{"give an advance", "give advance", "advance money", "new advance", "record an advance"},
		Fields: []fieldDef{
			{Key: "person", Kind: model.KindPerson, Prompt: "Who is the advance for? Type their name.", Why: "An advance is cash handed to one person, who must account for it, so it is recorded against them."},
			finAmountField("amount", "How much? You can say it like 50k.", false),
			{Key: "purpose", Kind: model.KindText, Prompt: "What is the advance for? (a few words)", Check: func(db *gorm.DB, v string, f fields) (string, error) {
				v = strings.TrimSpace(v)
				if n := len([]rune(v)); n < 3 || n > 200 {
					return "", errors.New("Say what the advance is for (3 to 200 letters).")
				}
				return v, nil
			}, Why: "The purpose is kept with the advance, so the person and you both know what it was for."},
			finCategoryField("category", "Which category is it for? Tap one.", "expense", func(db *gorm.DB, f fields) (string, bool) {
				cats := finCategories(finActor(db, f), "expense")
				if m := resolveCategories(cats, f["purpose"]+" "+f["hint"]); len(m) == 1 {
					f["note_category"] = fmt.Sprintf("“%s” points to %s.", strings.TrimSpace(f["purpose"]), m[0].Name)
					return choiceVal("c", m[0].ID), true
				}
				return "", false
			}),
			finAccountField("account", "Which account does the cash come from?", autoIncomeAccountCash),
			{Key: "due", Kind: model.KindDate, Prompt: "By when must they account for it?", Options: dueOptionsFinance, Check: checkDueDate,
				Why: "I remind the person on the due day, then 3 and 7 days later, then weekly, until they account for it."},
			{Key: "inperson", Kind: model.KindYesNo, Prompt: "Did they take the cash from you in person? (If not, they confirm receiving it on their phone.)", Default: "no",
				Why: "If they use the app, they confirm with their fingerprint or PIN, which is your proof. If they collected it from you, I record it as received on your word."},
		},
	}
	fl.Pre = preAdvance
	fl.Summary = sumAdvance
	fl.Execute = execAdvance
	fl.Verify = verifyAdvance
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"Giving an advance takes the cash out of the account at once, but it is not spending: it is cash that a person holds until they account for it.",
			"The person then reports what was spent and what is handed back, and you accept it. Whatever was spent is recorded then, against the right category.",
			"Their reminders carry no amount or purpose, only “you have an advance that needs attention”."}
	}
	warners["fin-advance"] = warnAdvance
	return fl
}

func autoIncomeAccountCash(db *gorm.DB, f fields) (string, bool) {
	if f["said"] != "1" {
		return "", false
	}
	if a, ok := usualCashAccount(finAccounts(finActor(db, f))); ok {
		f["note_account"] = "The cash comes from " + a.Name + " (the usual). Say “from the bank” to change it."
		return choiceVal("a", a.ID), true
	}
	return "", false
}

func preAdvance(db *gorm.DB, text string, f fields) []string {
	fl := findFlow("fin-advance")
	f["said"] = "1"
	var said []string
	p := cutSentence(text)
	if p.HasMoney {
		said = append(said, finSetAmount(db, fl, f, "amount", p.Money)...)
	}
	// the purpose: "for the outreach", up to the due words
	if purpose := p.Cues["for"]; purpose != "" {
		cut := regexp.MustCompile(`(?i)\s*(?:,|\bdue\b|\bby\b|\bbefore\b|\bwithin\b|\bin \d|\bto be\b).*$`).ReplaceAllString(purpose, "")
		if len([]rune(strings.TrimSpace(cut))) >= 3 {
			f["hint"] = cut
			finSet(db, fl, f, "purpose", strings.TrimSpace(cut), false, false)
		}
	}
	if d, ok := readDue(text); ok {
		if good, msg := finSet(db, fl, f, "due", d, false, true); !good && msg != "" {
			said = append(said, msg)
		}
	}
	if inPersonRe.MatchString(text) && !notInPersonRe.MatchString(text) {
		f["inperson"] = "yes"
		said = append(said, "I will record it as handed over in person: no confirmation is needed on their phone.")
	}
	words := p.Cues["from"]
	if words != "" {
		said = append(said, accountFromWords(db, fl, f, "account", words, true)...)
	}
	return said
}

func sumAdvance(db *gorm.DB, f fields) []string {
	act := finActor(db, f)
	accts := finAccounts(act)
	aid, _ := choiceID("a", f["account"])
	cid, _ := choiceID("c", f["category"])
	k := koboOfField(f["amount"])
	lines := []string{fmt.Sprintf("Give %s an advance of %s from %s.", personName(db, f["person"]), formatNaira(k), accountName(accts, aid)),
		"For: " + f["purpose"] + " (" + catName(finCategories(act, "expense"), cid) + ").",
		"They must account for it by " + prettyDate(f["due"]) + "."}
	if f["inperson"] == "yes" {
		lines = append(lines, "They took the cash from you in person, so it is recorded as received now.")
	} else {
		lines = append(lines, "They get a notice and confirm receiving it on their phone with their fingerprint or PIN.")
	}
	lines = append(lines, notesFor(f, "category", "account")...)
	lines = append(lines, amountCheckLines(f, "amount")...)
	for _, a := range accts {
		if a.ID == aid && k > 0 && a.Balance-k >= 0 {
			lines = append(lines, fmt.Sprintf("After this, %s will have %s.", a.Name, formatNaira(a.Balance-k)))
		}
	}
	return lines
}

func warnAdvance(db *gorm.DB, f fields) []string {
	act := finActor(db, f)
	var w []string
	pid, ok := num(f["person"])
	if !ok {
		return nil
	}
	if pid == act.ID {
		w = append(w, "You cannot give an advance to yourself. Choose someone else.")
	}
	k := koboOfField(f["amount"])
	if aid, ok := choiceID("a", f["account"]); ok && k > 0 {
		for _, a := range finAccounts(act) {
			if a.ID == aid && a.Balance-k < 0 {
				w = append(w, fmt.Sprintf("%s has only %s, so this would take it below zero. It will be refused.", a.Name, formatNaira(a.Balance)))
			}
		}
	}
	if list, err := finUsecase.ListAdvances(act, finUsecase.AdvanceFilter{Status: "active", PersonID: pid}); err == nil && len(list) > 0 {
		var total int64
		late := 0
		for _, a := range list {
			total += a.AmountKobo
			if a.Overdue {
				late++
			}
		}
		line := fmt.Sprintf("%s already holds %s in %d unsettled advance(s)", personName(db, f["person"]), formatNaira(total), len(list))
		if late > 0 {
			line += fmt.Sprintf(", %d of them overdue", late)
		}
		w = append(w, line+".")
	}
	return w
}

func execAdvance(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	pid, _ := num(f["person"])
	aid, _ := choiceID("a", f["account"])
	cid, _ := choiceID("c", f["category"])
	av, err := finUsecase.GiveAdvance(actor, finUsecase.AdvanceIn{
		PersonID: pid, Amount: finAmount(koboOfField(f["amount"])), AccountID: aid, Purpose: f["purpose"], CategoryID: cid, DueOn: f["due"], CollectedInPerson: f["inperson"] == "yes",
	})
	if err != nil {
		return result{}, err
	}
	f["done_id"] = strconv.FormatUint(uint64(av.ID), 10)
	msg := fmt.Sprintf("Advance #%d recorded: %s to %s from %s, for “%s”, to be accounted for by %s.", av.ID, av.Amount, av.PersonName, av.AccountName, av.Purpose, prettyDate(av.DueOn))
	msgs := []string{msg}
	if av.Status == "waiting_confirm" {
		msgs = append(msgs, av.PersonName+" has been told to confirm receiving it on their phone. Until then it shows as waiting for them.")
	}
	return result{Messages: msgs, Follow: []model.Option{{Value: "adv-" + f["done_id"], Label: "Undo that (reverse it)", Flow: "fin-reverse", Fields: map[string]string{"entry": "#" + strconv.Itoa(int(av.LedgerID))}}}}, nil
}

func verifyAdvance(db *gorm.DB, actor userModel.Users, f fields) []string {
	id := doneID(f)
	av, err := finUsecase.GetAdvance(actor, id)
	if err != nil {
		return []string{"Problem: I cannot find advance #" + strconv.Itoa(int(id)) + " in the books."}
	}
	if av.AmountKobo != koboOfField(f["amount"]) {
		return []string{fmt.Sprintf("Problem: advance #%d shows %s, which is not what was asked.", id, av.Amount)}
	}
	return []string{fmt.Sprintf("advance #%d is saved as %s, status “%s”, due %s.", id, av.Amount, advanceStatusWords(av.Status), prettyDate(av.DueOn))}
}

func advanceStatusWords(s string) string {
	switch s {
	case "waiting_confirm":
		return "waiting for them to confirm"
	case "open":
		return "open"
	case "retirement_pending":
		return "report waiting for you"
	case "retired":
		return "settled"
	case "cancelled":
		return "cancelled"
	}
	return s
}

// ---------------------------------------------------------------- record that a person retired an advance

func advVal(id uint, kobo int64) string {
	return "v" + strconv.FormatUint(uint64(id), 10) + "_" + strconv.FormatInt(kobo, 10)
}

func advParse(v string) (uint, int64, bool) {
	if !strings.HasPrefix(v, "v") {
		return 0, 0, false
	}
	parts := strings.SplitN(v[1:], "_", 2)
	if len(parts) != 2 {
		return 0, 0, false
	}
	id, e1 := strconv.ParseUint(parts[0], 10, 32)
	k, e2 := strconv.ParseInt(parts[1], 10, 64)
	if e1 != nil || e2 != nil || id == 0 {
		return 0, 0, false
	}
	return uint(id), k, true
}

// openAdvancesOf lists a person's advances that are ready to be accounted for.
func openAdvancesOf(act userModel.Users, personID uint) []finUsecase.AdvanceView {
	list, err := finUsecase.ListAdvances(act, finUsecase.AdvanceFilter{Status: "open", PersonID: personID})
	if err != nil {
		return nil
	}
	return list
}

func advLabel(a finUsecase.AdvanceView) string {
	return fmt.Sprintf("%s for %s (due %s)", a.Amount, a.Purpose, prettyDate(a.DueOn))
}

func retireAdvanceOptions(db *gorm.DB, f fields) []model.Option {
	pid, ok := num(f["person"])
	if !ok {
		return nil
	}
	var out []model.Option
	for _, a := range openAdvancesOf(finActor(db, f), pid) {
		out = append(out, model.Option{Value: advVal(a.ID, a.AmountKobo), Label: advLabel(a)})
	}
	return out
}

func retireShortfall(f fields) (adv, spent, returned, diff int64) {
	_, adv, _ = advParse(f["advance"])
	spent, returned = koboOfField(f["spent"]), koboOfField(f["returned"])
	return adv, spent, returned, adv - spent - returned
}

func mismatchSentence(adv, spent, returned int64) string {
	diff := adv - spent - returned
	switch {
	case diff > 0:
		return fmt.Sprintf("It does not add up: spent %s plus handed back %s is %s less than the %s advance, so %s is not accounted for.", formatNaira(spent), formatNaira(returned), formatNaira(diff), formatNaira(adv), formatNaira(diff))
	case diff < 0:
		return fmt.Sprintf("It cannot be right: spent %s plus handed back %s is %s MORE than the %s that was given.", formatNaira(spent), formatNaira(returned), formatNaira(-diff), formatNaira(adv))
	}
	return ""
}

func retireFlow() flowDef {
	spent := finAmountField("spent", "How much of it did they spend? (say 0 if none)", true)
	returned := finAmountField("returned", "How much did they hand back? (say 0 if nothing)", true)
	spent.Auto = func(db *gorm.DB, f fields) (string, bool) {
		if _, adv, ok := advParse(f["advance"]); ok && f["spent_all"] == "1" {
			return formatNaira(adv), true
		}
		return "", false
	}
	returned.Auto = func(db *gorm.DB, f fields) (string, bool) {
		if _, adv, ok := advParse(f["advance"]); ok && f["ret_all"] == "1" {
			return formatNaira(adv), true
		}
		return "", false
	}
	baseCheck := returned.Check
	returned.Check = func(db *gorm.DB, v string, f fields) (string, error) {
		out, err := baseCheck(db, v, f)
		if err != nil {
			return "", err
		}
		if _, adv, ok := advParse(f["advance"]); ok && f["spent"] != "" {
			if d := adv - koboOfField(f["spent"]) - koboOfField(out); d < 0 {
				return "", fmt.Errorf("%s Check the amounts.", mismatchSentence(adv, koboOfField(f["spent"]), koboOfField(out)))
			}
		}
		return out, nil
	}
	fl := flowDef{
		ID: "fin-retire", Title: "Record that someone accounted for an advance", Who: financeWho,
		Keywords: []string{"retire an advance", "retired an advance", "account for an advance", "advance retirement", "returned an advance"},
		Fields: []fieldDef{
			{Key: "person", Kind: model.KindPerson, Prompt: "Whose advance? Type their name.", Why: "I need to know whose advance is being accounted for."},
			{Key: "advance", Kind: model.KindChoice, Prompt: "Which advance? Tap one.", Options: retireAdvanceOptions, Match: noMatch,
				Why: "A person may hold more than one advance, and each is accounted for separately.",
				Auto: func(db *gorm.DB, f fields) (string, bool) {
					pid, ok := num(f["person"])
					if !ok {
						return "", false
					}
					if list := openAdvancesOf(finActor(db, f), pid); len(list) == 1 {
						return advVal(list[0].ID, list[0].AmountKobo), true
					}
					return "", false
				},
				Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
					pid, ok := num(f["person"])
					if !ok {
						return "", false
					}
					list := openAdvancesOf(finActor(db, f), pid)
					var hit []finUsecase.AdvanceView
					m, haveMoney := findMoney(typed, true)
					for _, a := range list {
						if haveMoney && m.Problem == "" && a.AmountKobo == m.Kobo {
							hit = append(hit, a)
							continue
						}
						for _, t := range strings.Fields(normalise(typed)) {
							if len(t) >= 4 && strings.Contains(strings.ToLower(a.Purpose), t) {
								hit = append(hit, a)
								break
							}
						}
					}
					if len(hit) == 1 {
						return advVal(hit[0].ID, hit[0].AmountKobo), true
					}
					return "", false
				}},
			spent,
			returned,
			{Key: "reason", Kind: model.KindText, Prompt: "It does not add up. Give a short reason to accept it as it is (3 to 200 letters), or say Cancel and ask them for the rest.",
				When: func(f fields) bool {
					_, _, _, d := retireShortfall(f)
					return f["advance"] != "" && f["spent"] != "" && f["returned"] != "" && d > 0
				},
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					v = strings.TrimSpace(v)
					if n := len([]rune(v)); n < 3 || n > 200 {
						return "", errors.New("Give a reason of 3 to 200 letters.")
					}
					return v, nil
				},
				Why: "Money that is not accounted for can still be accepted, but only with a reason, and it is booked as “Unaccounted” so it never hides."},
		},
	}
	fl.Pre = preRetire
	fl.Summary = func(db *gorm.DB, f fields) []string {
		act := finActor(db, f)
		adv, spentK, retK, diff := retireShortfall(f)
		id, _, _ := advParse(f["advance"])
		lines := []string{fmt.Sprintf("Record that %s accounted for the %s advance.", personName(db, f["person"]), formatNaira(adv))}
		if a, err := finUsecase.GetAdvance(act, id); err == nil {
			lines[0] = fmt.Sprintf("Record that %s accounted for the %s advance for “%s”.", a.PersonName, a.Amount, a.Purpose)
			if retK > 0 {
				lines = append(lines, fmt.Sprintf("The %s handed back goes into %s.", formatNaira(retK), a.AccountName))
			}
		}
		lines = append(lines, fmt.Sprintf("Spent %s, handed back %s.", formatNaira(spentK), formatNaira(retK)))
		switch {
		case diff == 0:
			lines = append(lines, "It adds up exactly.")
		case diff > 0:
			lines = append(lines, mismatchSentence(adv, spentK, retK), fmt.Sprintf("If you say Yes, the %s is booked as “Unaccounted”, with your reason: “%s”. Or say Cancel and ask them to bring the rest.", formatNaira(diff), f["reason"]))
		default:
			lines = append(lines, "Warning: "+mismatchSentence(adv, spentK, retK)+" I cannot record that.")
		}
		return lines
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		id, adv, _ := advParse(f["advance"])
		spentK, retK := koboOfField(f["spent"]), koboOfField(f["returned"])
		if diff := adv - spentK - retK; diff < 0 {
			return result{}, errors.New(mismatchSentence(adv, spentK, retK))
		} else if diff > 0 && len([]rune(strings.TrimSpace(f["reason"]))) < 3 {
			return result{}, errors.New("It does not add up, so I need a short reason to accept it.")
		}
		in := finUsecase.RetireIn{Note: "Recorded by Finance for a person without the app"}
		if spentK > 0 {
			purpose := "Spent from the advance"
			if a, err := finUsecase.GetAdvance(actor, id); err == nil && a.Purpose != "" {
				purpose = a.Purpose
			}
			in.Lines = []finUsecase.RetireLineIn{{Description: purpose, Amount: finAmount(spentK)}}
		}
		if retK > 0 {
			in.ReturnedAmount = finAmount(retK)
		}
		if _, err := finUsecase.RetireForPerson(actor, id, in); err != nil {
			return result{}, err
		}
		av, err := finUsecase.AcceptRetirement(actor, id, finUsecase.AcceptIn{Reason: f["reason"]})
		if err != nil {
			return result{}, partial([]string{"recorded the report of advance #" + strconv.Itoa(int(id))}, errors.New(err.Error()+" The report is waiting in Advances for you to accept or send back."))
		}
		f["done_id"] = strconv.FormatUint(uint64(id), 10)
		msg := fmt.Sprintf("Advance #%d is settled: %s spent, %s handed back.", id, formatNaira(spentK), formatNaira(retK))
		if adv-spentK-retK > 0 {
			msg += fmt.Sprintf(" The %s that was not accounted for is booked as “Unaccounted”, with your reason.", formatNaira(adv-spentK-retK))
		}
		_ = av
		return result{Messages: []string{msg}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		id := doneID(f)
		av, err := finUsecase.GetAdvance(actor, id)
		if err != nil {
			return []string{"Problem: I cannot find advance #" + strconv.Itoa(int(id)) + "."}
		}
		if av.Status != "retired" {
			return []string{fmt.Sprintf("Problem: advance #%d shows “%s”, not settled.", id, advanceStatusWords(av.Status))}
		}
		return []string{fmt.Sprintf("advance #%d now shows as settled.", id)}
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"When a person accounts for an advance, what they spent becomes real spending in its category, and what they hand back goes into the account.",
			"If spent plus handed back is less than the advance, the rest can be accepted only with a reason, and is booked as “Unaccounted”. If it is more than was given, it is refused.",
			"I record the report and accept it in one go, because this person does not use the app."}
	}
	return fl
}

var spentAllRe = regexp.MustCompile(`(?i)\b(spent (?:all|everything|it all|the whole|the lot|all of it)|used (?:all|everything|it all|all of it)|all of it was spent|fully spent)\b`)
var returnedAllRe = regexp.MustCompile(`(?i)\b(returned (?:everything|it all|all|all of it|the whole|the lot)|gave back (?:everything|it all|all|all of it)|handed back (?:everything|it all|all|all of it)|brought back (?:everything|it all|all|all of it)|spent nothing|did not spend|didnt spend|never spent)\b`)
var returnedNothingRe = regexp.MustCompile(`(?i)\b(returned nothing|returned none|handed back nothing|gave back nothing|nothing returned|no change|no balance|nothing left)\b`)

func preRetire(db *gorm.DB, text string, f fields) []string {
	fl := findFlow("fin-retire")
	var said []string
	// the advance first (when the person has only one), so the amounts can be checked against it as they are read
	if pid, ok := num(f["person"]); ok {
		if list := openAdvancesOf(finActor(db, f), pid); len(list) == 1 {
			finSet(db, fl, f, "advance", advVal(list[0].ID, list[0].AmountKobo), true, false)
		}
	}
	var spentM, retM *labelledMoney
	ms := allMoney(text)
	for i := range ms {
		m := ms[i]
		if returnedCueRe.MatchString(strings.TrimSpace(m.Before)) {
			if retM == nil {
				retM = &ms[i]
			}
		} else if spentM == nil {
			spentM = &ms[i]
		}
	}
	if spentM != nil {
		said = append(said, finSetAmount(db, fl, f, "spent", spentM.moneyRead)...)
	}
	if retM != nil {
		said = append(said, finSetAmount(db, fl, f, "returned", retM.moneyRead)...)
	}
	switch {
	case spentAllRe.MatchString(text):
		f["spent_all"] = "1"
		finSet(db, fl, f, "returned", "₦0", false, false)
	case returnedAllRe.MatchString(text):
		f["ret_all"] = "1"
		finSet(db, fl, f, "spent", "₦0", false, false)
	case returnedNothingRe.MatchString(text):
		finSet(db, fl, f, "returned", "₦0", false, false)
	}
	if loc := regexp.MustCompile(`(?i)\b(?:because|reason(?: is|:)?|since)\s+(.+)$`).FindStringSubmatch(text); loc != nil && len([]rune(loc[1])) >= 3 {
		finSet(db, fl, f, "reason", strings.TrimSpace(loc[1]), false, false)
	}
	if pid, ok := num(f["person"]); ok {
		act := finActor(db, f)
		if len(openAdvancesOf(act, pid)) == 0 {
			if all, err := finUsecase.ListAdvances(act, finUsecase.AdvanceFilter{Status: "active", PersonID: pid}); err == nil && len(all) > 0 {
				said = append(said, personName(db, f["person"])+" has an advance, but it is still waiting for them to confirm receiving it. It can be accounted for once it is confirmed.")
			} else {
				said = append(said, personName(db, f["person"])+" has no advance waiting to be accounted for.")
			}
		}
	}
	if adv, sp, rt, d := retireShortfall(f); f["advance"] != "" && f["spent"] != "" && f["returned"] != "" && d > 0 {
		said = append(said, mismatchSentence(adv, sp, rt))
	}
	return said
}

// ---------------------------------------------------------------- what do I owe Finance (anybody, their own only)

func mineFlow() flowDef {
	return flowDef{
		ID: "fin-mine", Title: "My advance from Finance", Who: anyoneWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			my, err := finUsecase.MyOpenAdvances(actor)
			if err != nil {
				return result{}, err
			}
			if len(my.Advances) == 0 {
				return result{Messages: []string{"I do not see any advance from Finance that is still open for you. If you recently accounted for one and it was accepted, it is settled."}}, nil
			}
			msgs := []string{fmt.Sprintf("You have %d advance(s) from Finance that are not settled:", len(my.Advances))}
			for _, a := range my.Advances {
				line := fmt.Sprintf("• %s for “%s”, given %s, to be accounted for by %s.", a.Amount, a.Purpose, prettyDate(a.GivenOn), prettyDate(a.DueOn))
				if a.Overdue {
					line += fmt.Sprintf(" It is %d day(s) overdue.", a.DaysOverdue)
				}
				msgs = append(msgs, line)
				switch {
				case a.CanConfirm:
					msgs = append(msgs, "   What to do: open the Finance card in the app and confirm you received it, with your fingerprint or PIN.")
				case a.ReportSent:
					msgs = append(msgs, "   Your report is with Finance. They will accept it or send it back with a question.")
				case a.SendBackNote != "":
					msgs = append(msgs, "   Finance sent your report back: “"+a.SendBackNote+"”. Open the advance in the app and send it again.")
				case a.CanRetire:
					msgs = append(msgs, "   What to do: open the advance in the app, list what you spent (with receipt photos) and what you are handing back.")
				}
			}
			return result{Messages: msgs}, nil
		},
	}
}

// personHoldsAdvance: the sentence names one person who holds an unsettled advance ("kemi spent 20k").
func personHoldsAdvance(c *phraseCtx) bool {
	id, _ := extractPerson(c.db, c.toks, c.norm, map[string]bool{})
	pid, ok := num(id)
	if !ok {
		return false
	}
	list, err := finUsecase.ListAdvances(c.actor, finUsecase.AdvanceFilter{Status: "active", PersonID: pid})
	return err == nil && len(list) > 0
}

// actorHoldsAdvance: the person asking has an advance from Finance that is not settled (their own, nobody else's).
func actorHoldsAdvance(c *phraseCtx) bool {
	my, err := finUsecase.MyOpenAdvances(c.actor)
	return err == nil && len(my.Advances) > 0
}
