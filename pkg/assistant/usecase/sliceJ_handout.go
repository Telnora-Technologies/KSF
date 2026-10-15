package usecase

// Slice J, the Hand-out desk by sentence: the Guardian (or the Admin) says what a person collected, or what they
// brought back, in one sentence. "kemi collected 2 radios and a vest", "give radio 14 and radio 15 to john",
// "mark kemi's radios returned", "kemi returned everything", "what is kemi holding". Same rules as the screens
// (invUsecase.HandOut / ReturnMany), a summary first, and a Yes before anything changes. Rule-based, no AI.
//
// One item in a sentence still goes to the older single-item flows (inv-issue, inv-return); they are only made
// smarter here (a person's return defaults to everything they hold of it). Several items, or "everything", go to
// the two flows below, which do it all in one action with one Undo.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, handoutFlows()...)
	warners["inv2-handout"] = warnHandout
}

// ---------------------------------------------------------------- reading several things out of a sentence

// sentenceItem is one thing a sentence names: a numbered single item ("Radio 14") or a name with a quantity.
type sentenceItem struct {
	Label string // "Radio 14" or "Radio"
	Code  bool
	Qty   int // 0 when the sentence gave no number
}

var allDigits = regexp.MustCompile(`^\d+$`)

// itemsInSentence finds every store item in the words, left to right, with the number that goes with each: the
// number just before ("2 radios", "a vest"), else a plain number just after ("vest 3"). A numbered item
// ("radio 14") is one thing. The same thing named twice is added together.
func itemsInSentence(items []invModel.Item, toks []string) []sentenceItem {
	var out []sentenceItem
	claimed := map[int]bool{}
	idx := map[string]int{}
	for i := 0; i < len(toks); {
		matched := false
		for n := 3; n >= 1 && !matched; n-- {
			if i+n > len(toks) {
				continue
			}
			phrase := strings.Join(toks[i:i+n], " ")
			var found *sentenceItem
			for _, it := range items {
				if it.Kind == invModel.KindTracked && phrase == strings.ToLower(it.Code) && n >= 2 {
					found = &sentenceItem{Label: it.Code, Code: true, Qty: 1}
					break
				}
			}
			if found == nil {
				for _, it := range items {
					name := strings.ToLower(it.Name)
					if n == len(strings.Fields(name)) && invSameWords(phrase, name) {
						found = &sentenceItem{Label: it.Name}
						break
					}
				}
			}
			if found == nil {
				continue
			}
			if !found.Code {
				if i > 0 && !claimed[i-1] {
					if q, ok := tokenNumber(toks[i-1]); ok && q > 0 {
						found.Qty = q
						claimed[i-1] = true
					}
				}
				if found.Qty == 0 && i+n < len(toks) && allDigits.MatchString(toks[i+n]) && !claimed[i+n] {
					if q, _ := strconv.Atoi(toks[i+n]); q > 0 {
						found.Qty = q
						claimed[i+n] = true
					}
				}
			}
			key := strings.ToLower(found.Label)
			if at, dup := idx[key]; dup {
				if !found.Code {
					out[at].Qty += found.Qty
				}
			} else {
				idx[key] = len(out)
				out = append(out, *found)
			}
			i += n
			matched = true
		}
		if !matched {
			i++
		}
	}
	return out
}

func encodeSentenceItems(its []sentenceItem, zeroMeansOne bool) string {
	parts := make([]string, 0, len(its))
	for _, it := range its {
		q := it.Qty
		if q == 0 && zeroMeansOne {
			q = 1
		}
		parts = append(parts, fmt.Sprintf("%s:%d", it.Label, q))
	}
	return strings.Join(parts, ";")
}

var encodedLinesRe = regexp.MustCompile(`^[^:;]+:\d+(;[^:;]+:\d+)*$`)

// checkHandoutLines reads "2 radios and a vest" (or the form it is kept in, "Radio:2;Vest:1").
func checkHandoutLines(db *gorm.DB, v string, _ fields) (string, error) {
	v = strings.TrimSpace(v)
	if encodedLinesRe.MatchString(v) {
		return v, nil
	}
	its := itemsInSentence(activeItems(db), strings.Fields(normalise(v)))
	if len(its) == 0 {
		return "", fmt.Errorf("I did not find an item in “%s”. Type like: 2 radios and a vest, or radio 14 and radio 15", v)
	}
	return encodeSentenceItems(its, true), nil
}

// checkGivenBack reads what is coming back: "the radios and the vest", "2 vests", "everything".
func checkGivenBack(db *gorm.DB, v string, _ fields) (string, error) {
	v = strings.TrimSpace(v)
	if encodedLinesRe.MatchString(v) {
		return v, nil
	}
	if everythingRe.MatchString(normalise(v)) {
		return model.Skip, nil
	}
	its := itemsInSentence(activeItems(db), strings.Fields(normalise(v)))
	if len(its) == 0 {
		return "", fmt.Errorf("I did not find an item in “%s”. Type like: the radios and the vest, or tap the button for everything", v)
	}
	return encodeSentenceItems(its, false), nil
}

var everythingRe = regexp.MustCompile(`\b(everything|evrything|everythin|every thing|all|all of it|all of them|the lot|whole lot|all the things|all the equipment)\b`)

// possessivePerson finds "kemi" in "kemi's radios" (the apostrophe is dropped when the words are tidied, which
// leaves "kemis") and fills the person question when that is exactly one person.
func possessivePerson(db *gorm.DB, text string, f fields) {
	if _, set := f["person"]; set {
		return
	}
	if id, _ := possessiveHints(db, text); id != "" {
		f["person"] = id
	}
}

// possessiveHints finds the person a sentence names ("kemi's radios" counts as kemi): the one person, or the few it
// might be (several people with the same name).
func possessiveHints(db *gorm.DB, text string) (string, []model.Option) {
	toks := strings.Fields(normalise(text))
	for i, t := range toks {
		if len(t) > 3 && strings.HasSuffix(t, "s") {
			toks[i] = strings.TrimSuffix(t, "s")
		}
	}
	return extractPerson(db, toks, strings.Join(toks, " "), map[string]bool{})
}

// collectedRe: the Guardian says the person TOOK it from his hands ("Kemi collected 2 radios", "took", "collected in
// person"). That is recorded as received in person. "Give X to Y" and "Mia should collect a torch" are not.
var collectedRe = regexp.MustCompile(`\b(collected|took|taken|picked up|borrowed|in person)\b|\b(has|have|had) (collect|take)\b`)

func saidCollected(text string) bool { return collectedRe.MatchString(spoken(normalise(text))) }

// preIssue is itemAndQuantity for the single-item hand-out, plus the in-person reading of "collected".
func preIssue(db *gorm.DB, text string, f fields) []string {
	said := itemAndQuantity(db, text, f)
	if saidCollected(text) {
		f["inperson"] = "yes"
		said = append(said, "I will record it as collected in person.")
	}
	return said
}

// ---------------------------------------------------------------- hand out several things

func joinWords(parts []string) string {
	switch len(parts) {
	case 0:
		return ""
	case 1:
		return parts[0]
	}
	return strings.Join(parts[:len(parts)-1], ", ") + " and " + parts[len(parts)-1]
}

func handoutPhrase(lines []invUsecase.LineIn) string {
	parts := make([]string, 0, len(lines))
	for _, l := range lines {
		if strings.ContainsAny(l.Name, "0123456789") && l.Quantity == 1 {
			parts = append(parts, l.Name)
		} else {
			parts = append(parts, fmt.Sprintf("%d %s", l.Quantity, l.Name))
		}
	}
	return joinWords(parts)
}

func warnHandout(db *gorm.DB, f fields) []string {
	var w []string
	for _, l := range parseLineText(f["lines"]) {
		have := storeCount(db, l.Name)
		switch {
		case l.Quantity > have:
			w = append(w, fmt.Sprintf("only %d %s in the store, you asked for %d. Nothing will be handed out until that is put right", have, l.Name, l.Quantity))
		case have > 0 && have-l.Quantity <= 2:
			w = append(w, fmt.Sprintf("that leaves only %d %s in the store", have-l.Quantity, l.Name))
		}
	}
	return w
}

func handoutFlows() []flowDef {
	return []flowDef{
		{
			ID: "inv2-handout", Title: "Hand out several things to a person", Who: guardianWho,
			Keywords: []string{"hand out several things", "hand out two things", "give several things to a person", "collected several things"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				possessivePerson(db, text, f)
				its := itemsInSentence(activeItems(db), strings.Fields(normalise(text)))
				if len(its) == 0 {
					return nil
				}
				f["lines"] = encodeSentenceItems(its, true)
				said := []string{"I understood: " + handoutPhrase(parseLineText(f["lines"])) + "."}
				if saidCollected(text) {
					f["inperson"] = "yes"
					said = append(said, "I will record it as collected in person.")
				}
				return said
			},
			Fields: []fieldDef{
				{Key: "person", Kind: model.KindPerson, Prompt: "Who is collecting them? Type a name to search."},
				{Key: "lines", Kind: model.KindText, Prompt: "What are they collecting? Type like: 2 radios and a vest, or radio 14 and radio 15.", Check: checkHandoutLines,
					Why: "I read the items against the store list, so a radio number or a typo still finds the right thing."},
				dueField(),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{fmt.Sprintf("Hand out %s to %s.", handoutPhrase(parseLineText(f["lines"])), personName(db, f["person"]))}
				if d := answered(f, "due"); d != "" {
					lines = append(lines, "To be back by "+prettyDate(d)+".")
				}
				if f["inperson"] == "yes" {
					return append(lines, "It is all handed out together, or not at all.", "They collected it in person: it is recorded as received at once, on your word. They get no notice and no fingerprint or PIN step.")
				}
				return append(lines, "It is all handed out together, or not at all.", "They get a notice to confirm they received it (fingerprint or PIN). Until then it shows as waiting for their confirmation.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				var ls []invUsecase.HandOutLine
				for _, l := range parseLineText(f["lines"]) {
					ls = append(ls, invUsecase.HandOutLine{Name: l.Name, Quantity: l.Quantity})
				}
				res, err := invUsecase.HandOut(actor, invUsecase.HandOutRequest{UserID: personID(f), Lines: ls, DueAt: answered(f, "due"), InPerson: f["inperson"] == "yes"})
				if err != nil {
					return result{}, err
				}
				return result{Messages: resultMsgs("Done. "+res.Message, res.Warnings), Follow: []model.Option{undoOption()}}, nil
			},
		},
		{
			ID: "inv2-takeback", Title: "Take back several things from a person", Who: guardianWho,
			Keywords: []string{"take back everything from a person", "mark everything returned", "mark several things returned", "returned everything"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				possessivePerson(db, text, f)
				n := normalise(text)
				its := itemsInSentence(activeItems(db), strings.Fields(n))
				if len(its) > 0 {
					f["what"] = encodeSentenceItems(its, false)
					return []string{"I understood: " + handbackPhrase(its) + " coming back."}
				}
				if everythingRe.MatchString(n) {
					f["what"] = model.Skip
					return []string{"I understood: everything they hold is coming back."}
				}
				return nil
			},
			Fields: []fieldDef{
				{Key: "person", Kind: model.KindPerson, Prompt: "Who is giving things back? Type a name to search."},
				{Key: "what", Kind: model.KindText, Prompt: "What are they giving back? Type like: the radios and the vest. Or tap the button for everything they hold.",
					Optional: true, SkipLabel: "Everything they hold", Check: checkGivenBack},
				{Key: "condition", Kind: model.KindChoice, Prompt: "In what condition?", Optional: true, SkipLabel: "Good condition",
					Options: fixedOptions(model.Option{Value: "damaged", Label: "Damaged"}, model.Option{Value: "needs_service", Label: "Needs service"})},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				steps, problems := takebackSteps(db, personID(f), answered(f, "what"))
				who := personName(db, f["person"])
				if len(steps) == 0 {
					return append([]string{fmt.Sprintf("There is nothing to take back from %s.", who)}, problems...)
				}
				lines := []string{fmt.Sprintf("Take back from %s:", who)}
				for _, s := range steps {
					lines = append(lines, "• "+s.label())
				}
				for _, p := range problems {
					lines = append(lines, "Note: "+p)
				}
				if c := answered(f, "condition"); c != "" {
					lines = append(lines, "Marked as "+strings.ReplaceAll(c, "_", " ")+".")
				}
				return append(lines, "It is all taken back together, and one Undo reverses it.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				steps, _ := takebackSteps(db, personID(f), answered(f, "what"))
				if len(steps) == 0 {
					return result{}, errors.New("there is nothing to take back from that person")
				}
				lines := make([]invUsecase.ReturnManyLine, 0, len(steps))
				for _, s := range steps {
					lines = append(lines, invUsecase.ReturnManyLine{ItemID: s.ItemID, Quantity: s.Qty, OperationID: s.OperationID})
				}
				res, err := invUsecase.ReturnMany(actor, invUsecase.ReturnManyRequest{UserID: personID(f), Lines: lines, Condition: answered(f, "condition")})
				if err != nil {
					return result{}, err
				}
				return result{Messages: resultMsgs("Done. "+res.Message, res.Warnings), Follow: []model.Option{undoOption()}}, nil
			},
		},
	}
}

func handbackPhrase(its []sentenceItem) string {
	parts := make([]string, 0, len(its))
	for _, it := range its {
		if it.Code || it.Qty == 0 {
			parts = append(parts, it.Label)
		} else {
			parts = append(parts, fmt.Sprintf("%d %s", it.Qty, it.Label))
		}
	}
	return joinWords(parts)
}

// takeStep is one line of a take-back, worked out from what the person really holds.
type takeStep struct {
	ItemID      uint
	Code        string
	Name        string
	Kind        string
	Qty         int
	OperationID uint
}

func (s takeStep) label() string {
	if s.Kind == invModel.KindTracked {
		return s.Code
	}
	return fmt.Sprintf("%d %s", s.Qty, s.Name)
}

// takebackSteps turns "what" ("Radio:0;Vest:2", 0 meaning all they hold; empty meaning everything) into lines
// that match the person's real holdings, and says in plain words what could not be matched.
func takebackSteps(db *gorm.DB, personID uint, what string) ([]takeStep, []string) {
	if personID == 0 {
		return nil, []string{"I do not know who is giving things back."}
	}
	hs, err := invUsecase.PreviewPersonHoldings(personID)
	if err != nil {
		return nil, []string{err.Error()}
	}
	who := personName(db, idText(personID))
	var steps []takeStep
	var problems []string
	if strings.TrimSpace(what) == "" {
		for _, h := range hs {
			steps = append(steps, takeStep{ItemID: h.ItemID, Code: h.ItemCode, Name: h.ItemName, Kind: h.Kind, Qty: h.Quantity, OperationID: h.OperationID})
		}
		return steps, problems
	}
	used := map[int]int{} // quantity already taken from each holding row
	for _, spec := range parseLineText(what) {
		var rows []int
		for i, h := range hs {
			if strings.EqualFold(h.ItemName, spec.Name) || strings.EqualFold(h.ItemCode, spec.Name) {
				rows = append(rows, i)
			}
		}
		if len(rows) == 0 {
			problems = append(problems, fmt.Sprintf("%s does not hold any %s.", who, spec.Name))
			continue
		}
		want := spec.Quantity
		all := want == 0
		left := want
		taken := 0
		for _, i := range rows {
			h := hs[i]
			avail := h.Quantity - used[i]
			if avail <= 0 {
				continue
			}
			q := avail
			if !all {
				if left <= 0 {
					break
				}
				if q > left {
					q = left
				}
				if h.Kind == invModel.KindTracked {
					q = 1
				}
			}
			steps = append(steps, takeStep{ItemID: h.ItemID, Code: h.ItemCode, Name: h.ItemName, Kind: h.Kind, Qty: q, OperationID: h.OperationID})
			used[i] += q
			taken += q
			left -= q
		}
		if !all && taken < want {
			problems = append(problems, fmt.Sprintf("%s holds only %d %s (you said %d).", who, taken, spec.Name, want))
		}
	}
	return steps, problems
}

// ---------------------------------------------------------------- a single item coming back: default to all of it

// heldByPerson says how many of an item (a name like Vest, or a code like Radio 14) the person holds now.
func heldByPerson(db *gorm.DB, label string, personID uint) int {
	var n int
	db.Raw(`SELECT COALESCE(SUM(m.holder_delta),0) FROM inventory_moves m JOIN inventory_items i ON i.id = m.item_id
		WHERE m.holder_type = ? AND m.holder_id = ? AND (LOWER(i.name) = ? OR LOWER(i.code) = ?)`,
		invModel.HolderUser, personID, strings.ToLower(label), strings.ToLower(label)).Scan(&n)
	return n
}

// preReturn is itemAndQuantity for a return, plus: when the sentence names the person and the thing but no
// number ("Kemi returned the vests"), everything that person holds of it comes back.
func preReturn(db *gorm.DB, text string, f fields) []string {
	said := itemAndQuantity(db, text, f)
	possessivePerson(db, text, f)
	if _, has := f["quantity"]; has || f["item"] == "" {
		return said
	}
	pid := personID(f)
	if pid == 0 {
		// Two people share the name said: once they are chosen, everything that person holds of it comes back.
		if _, hints := possessiveHints(db, text); sharedFirstName(hints) != "" {
			f["return_all"] = "1"
		}
		return said
	}
	if held := heldByPerson(db, f["item"], pid); held > 0 {
		f["quantity"] = strconv.Itoa(held)
		said = append(said, fmt.Sprintf("%s holds %d %s, so I will take back all of it.", personName(db, f["person"]), held, f["item"]))
	}
	return said
}

// ---------------------------------------------------------------- what is a person holding?

const personHoldsPrefix = "person:"

// personHoldsPre turns "what is Kemi holding" (a person and no item) into the question of "inv-who-has".
func personHoldsPre(db *gorm.DB, text string, f fields) []string {
	id, hints := possessiveHints(db, text)
	if id == "" {
		// Two people share the name said ("Kemi"): the flow asks "Which Kemi?" and goes on with the one chosen.
		if sharedFirstName(hints) != "" {
			f["holder_ask"] = "1"
		}
		return nil
	}
	f["name"] = personHoldsPrefix + id
	return []string{"Person: " + personName(db, id)}
}

func personHoldsTarget(name string) (uint, bool) {
	if !strings.HasPrefix(name, personHoldsPrefix) {
		return 0, false
	}
	return num(strings.TrimPrefix(name, personHoldsPrefix))
}

func personHoldsLookup(actor userModel.Users, id uint) (result, error) {
	pv, err := invUsecase.PersonDesk(actor, id)
	if err != nil {
		return result{}, err
	}
	first := strings.Fields(pv.Name)
	short := pv.Name
	if len(first) > 0 {
		short = first[0]
	}
	follow := []model.Option{{Value: "handout-" + idText(id), Label: "Hand something out to " + short, Flow: "inv2-handout", Fields: map[string]string{"person": idText(id)}}}
	if len(pv.Holding) == 0 {
		return result{Messages: []string{pv.Name + " is not holding anything right now."}, Follow: follow}, nil
	}
	msgs := []string{fmt.Sprintf("%s is holding %s:", pv.Name, scCount(pv.HoldingCount, "thing", "things"))}
	for i, h := range pv.Holding {
		if i >= 15 {
			msgs = append(msgs, fmt.Sprintf("…and %d more lines.", len(pv.Holding)-15))
			break
		}
		label := h.ItemCode
		if h.Kind == invModel.KindCounted {
			label = fmt.Sprintf("%d %s", h.Quantity, h.ItemName)
		}
		line := fmt.Sprintf("• %s, since %s", label, whenText(h.Since))
		if h.OperationName != "" {
			line += " for " + h.OperationName
		}
		if h.DueAt != nil {
			line += ", back by " + h.DueAt.Format("2 Jan")
		}
		if h.Overdue {
			line += " (OVERDUE)"
		}
		if !h.Confirmed {
			line += " (waiting for " + short + " to confirm)"
		}
		msgs = append(msgs, line)
	}
	follow = append([]model.Option{{Value: "takeback-" + idText(id), Label: "Take everything back from " + short, Flow: "inv2-takeback", Fields: map[string]string{"person": idText(id), "what": model.Skip}}}, follow...)
	return result{Messages: msgs, Follow: follow}, nil
}

// returnQtyField is the "how many came back" question of a single-item return. When the sentence named a person who
// has to be chosen first ("Kemi returned the vest" with two Kemis) and gave no number, the question waits for the
// person and is then answered with everything that person holds of the item.
func returnQtyField(prompt string) fieldDef {
	fd := qtyField(prompt)
	fd.When = func(f fields) bool { return f["return_all"] != "1" || f["person"] != "" }
	fd.Auto = func(db *gorm.DB, f fields) (string, bool) {
		if f["return_all"] != "1" || f["item"] == "" {
			return "", false
		}
		pid := personID(f)
		if pid == 0 {
			return "", false
		}
		if held := heldByPerson(db, f["item"], pid); held > 0 {
			return strconv.Itoa(held), true
		}
		return "", false
	}
	return fd
}
