package usecase

// The Guardian's Assistant (Inventory). Same engine, same rules as the others: one question at a time, a
// summary with warnings, Yes, and the same server functions the screens use. Guardian and Admin only, except
// two small flows for a Gideon or team lead (ask for equipment, what my operation holds) and one for everyone
// (what was issued to me). There is no money anywhere in it.

import (
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	opModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func guardianWho(_ *gorm.DB, a userModel.Users) bool { return invUsecase.IsGuardian(a) }

func init() {
	flows = append(flows, inventoryFlows()...)
	warners["inv-issue"] = warnInvIssue
	warners["inv-issue-op"] = warnInvIssue
	warners["inv-writeoff"] = func(db *gorm.DB, f fields) []string {
		return []string{"This removes stock from the books for good. If it is only a wrong count, use a stock-take instead."}
	}
}

// ---------------------------------------------------------------- field helpers

func checkItem(db *gorm.DB, v string, _ fields) (string, error) {
	toks := strings.Fields(normalise(v))
	items := activeItems(db)
	if m, ok := findItemIn(items, toks); ok {
		return m.Label, nil
	}
	seen := map[string]bool{}
	var names []string
	for _, it := range items {
		if !seen[it.Name] {
			seen[it.Name] = true
			names = append(names, it.Name)
		}
	}
	sort.Strings(names)
	if len(names) > 8 {
		names = names[:8]
	}
	hint := "The store has nothing yet. Add stock first."
	if len(names) > 0 {
		hint = "In the store: " + strings.Join(names, ", ") + "."
	}
	return "", fmt.Errorf("I do not have an item called “%s”. %s", strings.TrimSpace(v), hint)
}

func checkQty(db *gorm.DB, v string, _ fields) (string, error) {
	n, ok := tokenNumber(strings.ToLower(strings.TrimSpace(v)))
	if !ok || n < 1 || n > 100000 {
		return "", errors.New("Please give a number from 1 to 100000.")
	}
	return strconv.Itoa(n), nil
}

func itemField() fieldDef {
	return fieldDef{Key: "item", Kind: model.KindText, Prompt: "Which item? Type its name, like Vest or Radio 14.", Check: checkItem}
}

func qtyField(prompt string) fieldDef {
	return fieldDef{Key: "quantity", Kind: model.KindText, Prompt: prompt, Check: checkQty}
}

func dueOptions(*gorm.DB, fields) []model.Option {
	now := time.Now().In(timeutilWAT())
	opt := func(days int, label string) model.Option {
		return model.Option{Value: now.AddDate(0, 0, days).Format("2006-01-02"), Label: label}
	}
	return []model.Option{opt(1, "Tomorrow"), opt(3, "In 3 days"), opt(7, "In a week")}
}

func dueField() fieldDef {
	return fieldDef{Key: "due", Kind: model.KindDate, Prompt: "When should it come back? (optional)", Optional: true, SkipLabel: "No return date",
		Options: dueOptions, Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseDate(v) }}
}

func optNote(key, prompt string) fieldDef {
	return fieldDef{Key: key, Kind: model.KindText, Prompt: prompt, Optional: true, SkipLabel: "No note", Check: checkName(200, "note")}
}

func answered(f fields, key string) string {
	v := f[key]
	if v == model.Skip {
		return ""
	}
	return v
}

func qtyOf(f fields) int {
	n, _ := strconv.Atoi(f["quantity"])
	return n
}

// storeCount: how many of a named item are in the store (counted) or in good order (tracked).
func storeCount(db *gorm.DB, label string) int {
	if !db.Migrator().HasTable("inventory_moves") {
		return 0
	}
	var n int
	db.Raw(`SELECT COALESCE(SUM(m.store_delta),0) FROM inventory_moves m JOIN inventory_items i ON i.id = m.item_id
		WHERE LOWER(i.name) = ? OR LOWER(i.code) = ?`, strings.ToLower(label), strings.ToLower(label)).Scan(&n)
	return n
}

func warnInvIssue(db *gorm.DB, f fields) []string {
	var w []string
	if label := f["item"]; label != "" {
		have := storeCount(db, label)
		if q := qtyOf(f); q > have {
			w = append(w, fmt.Sprintf("only %d %s in the store, you asked for %d", have, label, q))
		} else if have-qtyOf(f) <= 2 && have > 0 {
			w = append(w, fmt.Sprintf("that leaves only %d %s in the store", have-qtyOf(f), label))
		}
	}
	return w
}

func undoOption() model.Option {
	return model.Option{Value: "undo-last", Label: "Undo that", Flow: "inv-undo"}
}

func resultMsgs(msg string, warns []string) []string {
	out := []string{msg}
	for _, w := range warns {
		out = append(out, "Note: "+w)
	}
	return out
}

func personID(f fields) uint { id, _ := num(f["person"]); return id }
func opID(f fields) uint     { id, _ := num(f["operation"]); return id }

// ---------------------------------------------------------------- the flows

func inventoryFlows() []flowDef {
	active := operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled)
	return []flowDef{
		// ============================================================ actions
		{
			ID: "inv-issue", Title: "Issue equipment to a person", Who: guardianWho,
			Keywords: []string{"issue", "give out", "hand out", "lend", "check out to"},
				Pre:      preIssue,
			Fields: []fieldDef{
				itemField(), qtyField("How many?"),
				{Key: "person", Kind: model.KindPerson, Prompt: "Who is it for? Type a name to search."},
				dueField(),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{fmt.Sprintf("Issue %s %s to %s.", f["quantity"], f["item"], personName(db, f["person"]))}
				if d := answered(f, "due"); d != "" {
					lines = append(lines, "To be back by "+prettyDate(d)+".")
				}
				if f["inperson"] == "yes" {
					return append(lines, "They collected it in person: it is recorded as received at once, on your word. They get no notice and no fingerprint or PIN step.")
				}
				return append(lines, "They get a notice to confirm they received it (fingerprint or PIN).")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.Issue(actor, invUsecase.IssueRequest{Name: f["item"], Quantity: qtyOf(f), HolderType: invModel.HolderUser,
					HolderID: personID(f), DueAt: answered(f, "due"), InPerson: f["inperson"] == "yes"})
					if err != nil {
						return result{}, err
					}
					return result{Messages: resultMsgs("Done. "+res.Message, res.Warnings), Follow: []model.Option{undoOption()}}, nil
				},
			},
			{
				ID: "inv-issue-op", Title: "Issue equipment to an operation", Who: guardianWho,
			Keywords: []string{"issue to operation", "issue to the operation", "give to the operation", "send to the operation", "for the operation", "equip operation", "supply operation"},
			Pre:      itemAndQuantity,
			Fields: []fieldDef{
				itemField(), qtyField("How many?"),
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: active},
				dueField(),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{fmt.Sprintf("Issue %s %s to %s.", f["quantity"], f["item"], opName(db, f["operation"])), "The operation's Gideon holds it until it is taken back."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.Issue(actor, invUsecase.IssueRequest{Name: f["item"], Quantity: qtyOf(f), HolderType: invModel.HolderOperation,
					HolderID: opID(f), OperationID: opID(f), DueAt: answered(f, "due")})
				if err != nil {
					return result{}, err
				}
				return result{Messages: resultMsgs("Done. "+res.Message, res.Warnings), Follow: []model.Option{undoOption()}}, nil
			},
		},
		{
			ID: "inv-return", Title: "Take equipment back from a person", Who: guardianWho,
			Keywords: []string{"returned", "return", "took back", "take back", "gave back", "brought back", "give back", "handed back"},
			Pre:      preReturn,
			Fields: []fieldDef{
				itemField(), returnQtyField("How many came back?"),
				{Key: "person", Kind: model.KindPerson, Prompt: "Who is returning it? Type a name to search."},
				{Key: "condition", Kind: model.KindChoice, Prompt: "In what condition?", Optional: true, SkipLabel: "Good condition",
					Options: fixedOptions(model.Option{Value: "damaged", Label: "Damaged"}, model.Option{Value: "needs_service", Label: "Needs service"})},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{fmt.Sprintf("Take back %s %s from %s.", f["quantity"], f["item"], personName(db, f["person"]))}
				if c := answered(f, "condition"); c != "" {
					lines = append(lines, "Marked as "+strings.ReplaceAll(c, "_", " ")+".")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.Return(actor, invUsecase.ReturnRequest{Name: f["item"], Quantity: qtyOf(f), HolderType: invModel.HolderUser,
					HolderID: personID(f), Condition: answered(f, "condition")})
				if err != nil {
					return result{}, err
				}
				return result{Messages: resultMsgs("Done. "+res.Message, res.Warnings), Follow: []model.Option{undoOption()}}, nil
			},
		},
		{
			ID: "inv-return-op", Title: "Take equipment back from an operation", Who: guardianWho,
			Keywords: []string{"returned from operation", "back from the operation", "operation returned", "take back from the operation", "operation brought back"},
			Pre:      itemAndQuantity,
			Fields: []fieldDef{
				itemField(), qtyField("How many came back?"),
				{Key: "operation", Kind: model.KindChoice, Prompt: "From which operation?", Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusCompleted, opModel.OperationStatusScheduled)},
				{Key: "condition", Kind: model.KindChoice, Prompt: "In what condition?", Optional: true, SkipLabel: "Good condition",
					Options: fixedOptions(model.Option{Value: "damaged", Label: "Damaged"}, model.Option{Value: "needs_service", Label: "Needs service"})},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{fmt.Sprintf("Take back %s %s from %s.", f["quantity"], f["item"], opName(db, f["operation"]))}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.Return(actor, invUsecase.ReturnRequest{Name: f["item"], Quantity: qtyOf(f), HolderType: invModel.HolderOperation,
					HolderID: opID(f), Condition: answered(f, "condition")})
				if err != nil {
					return result{}, err
				}
				return result{Messages: resultMsgs("Done. "+res.Message, res.Warnings), Follow: []model.Option{undoOption()}}, nil
			},
		},
		{
			ID: "inv-add-stock", Title: "Add stock to the store", Who: guardianWho,
			Keywords: []string{"add stock", "received", "restock", "new stock", "stock arrived", "we received", "add more", "we got new"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				said := itemAndQuantity(db, text, f)
				if it, ok := findItemIn(activeItems(db), strings.Fields(normalise(text))); ok {
					f["kind"] = it.Kind
					return said
				}
				// a new thing: "add 50 vests" -> 50 and "Vest"
				if q, name := newThingFrom(text); name != "" {
					f["item"] = name
					if q > 0 {
						f["quantity"] = strconv.Itoa(q)
					}
					return []string{fmt.Sprintf("I understood: %d %s (new in the store).", q, name)}
				}
				return said
			},
			Fields: []fieldDef{
				{Key: "item", Kind: model.KindText, Prompt: "What is it called? (For example Vest or Radio)", Check: checkName(80, "name")},
				qtyField("How many are you adding?"),
				{Key: "kind", Kind: model.KindChoice, Prompt: "Is it counted in numbers (like vests), or followed one by one (like radios)?",
					Options: fixedOptions(model.Option{Value: "counted", Label: "Counted in numbers"}, model.Option{Value: "tracked", Label: "One by one, numbered"})},
				{Key: "location", Kind: model.KindText, Prompt: "Where will it be kept? (optional)", Optional: true, SkipLabel: "Skip", Check: checkName(80, "place")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				how := "counted in numbers"
				if f["kind"] == "tracked" {
					how = "numbered one by one (Radio 1, Radio 2...)"
				}
				lines := []string{fmt.Sprintf("Add %s %s to the store, %s.", f["quantity"], f["item"], how)}
				if l := answered(f, "location"); l != "" {
					lines = append(lines, "Kept at: "+l+".")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.AddStock(actor, invUsecase.AddStockRequest{Name: f["item"], Quantity: qtyOf(f), Kind: f["kind"], Location: answered(f, "location")})
				if err != nil {
					return result{}, err
				}
				follow := []model.Option{}
				if len(res.MoveIDs) > 0 && len(res.MoveIDs) == 1 {
					follow = append(follow, undoOption())
				}
				return result{Messages: []string{"Done. " + res.Message}, Follow: follow}, nil
			},
		},
		{
			ID: "inv-writeoff", Title: "Write equipment off", Who: guardianWho,
			Keywords: []string{"write off", "writeoff", "worn out", "destroyed", "throw away", "dispose of"},
			Pre:      itemAndQuantity,
			Fields:   []fieldDef{itemField(), qtyField("How many?"), optNote("note", "Why? (optional, for the record)")},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{fmt.Sprintf("Write off %s %s from the store.", f["quantity"], f["item"])}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.WriteOff(actor, 0, f["item"], qtyOf(f), answered(f, "note"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + res.Message}, Follow: []model.Option{undoOption()}}, nil
			},
		},
		{
			ID: "inv-lost", Title: "Record equipment as lost", Who: guardianWho,
			Keywords: []string{"lost", "went missing", "never returned", "mark lost", "missing equipment"},
			Pre:      itemAndQuantity,
			Fields: []fieldDef{
				itemField(), qtyField("How many are lost?"),
				{Key: "person", Kind: model.KindPerson, Prompt: "Who had it? Type a name to search."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{fmt.Sprintf("Record %s %s as lost (it was with %s). It will not come back to the store.", f["quantity"], f["item"], personName(db, f["person"]))}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.MarkLost(actor, invUsecase.ReturnRequest{Name: f["item"], Quantity: qtyOf(f), HolderType: invModel.HolderUser, HolderID: personID(f)})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + res.Message}, Follow: []model.Option{undoOption()}}, nil
			},
		},
		{
			ID: "inv-undo", Title: "Undo my last action", Who: guardianWho,
			Keywords: []string{"undo", "undo that", "undo the last", "reverse that", "take that back", "i made a mistake"},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Undo the last equipment action you made (only possible in the first 10 minutes). Everything done in the same action, like a kit, is undone together."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.UndoLast(actor)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{res.Message}}, nil
			},
		},
		{
			ID: "inv-decide", Title: "Decide an equipment request", Who: guardianWho,
			Keywords: []string{"approve request", "approve the request", "refuse request", "decide request", "equipment requests", "pending requests", "requests waiting", "approve"},
			Fields: []fieldDef{
				{Key: "request", Kind: model.KindChoice, Prompt: "Which request?", Options: requestOptions},
				{Key: "decision", Kind: model.KindChoice, Prompt: "What do you decide?", Options: fixedOptions(model.Option{Value: "approve", Label: "Approve and issue what is in stock"}, model.Option{Value: "refuse", Label: "Refuse"})},
				optNote("note", "A note for them? (optional)"),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				id, _ := num(f["request"])
				lines := []string{"Request #" + idText(id) + ": " + requestLabel(db, id)}
				if f["decision"] == "approve" {
					return append(lines, "I will issue what is in the store to the operation and tell the one who asked what is still to come.")
				}
				return append(lines, "The request will be refused and the one who asked will be told.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				id, _ := num(f["request"])
				res, err := invUsecase.DecideRequest(actor, id, f["decision"] == "approve", answered(f, "note"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{res.Message}}, nil
			},
		},
		{
			ID: "inv-kit-issue", Title: "Issue a kit to a roster", Who: guardianWho,
			Keywords: []string{"issue kit", "issue the kit", "give the kit", "kit to everyone", "kit for the roster", "kit"},
			Fields: []fieldDef{
				{Key: "kit", Kind: model.KindChoice, Prompt: "Which kit?", Options: kitOptions},
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation's roster?", Options: active},
				dueField(),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return kitSummary(db, f)
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.IssueKit(actor, f["kit"], opID(f), nil, answered(f, "due"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + res.Message, "Each person was asked to confirm what they received."}, Follow: []model.Option{undoOption()}}, nil
			},
		},
		{
			ID: "inv-kit-save", Title: "Create or change a kit", Who: guardianWho,
			Keywords: []string{"create kit", "make a kit", "new kit", "define kit", "save kit", "change kit"},
			Fields: []fieldDef{
				{Key: "name", Kind: model.KindText, Prompt: "What is the kit called? (for example Access Control kit)", Check: checkName(80, "name")},
				{Key: "role", Kind: model.KindChoice, Prompt: "Is it for one team only?", Optional: true, SkipLabel: "For everyone",
					Options: func(*gorm.DB, fields) []model.Option { return rosterRoleOptions() }},
				{Key: "lines", Kind: model.KindText, Prompt: "What is in it? Type like: vest 1, radio 1, torch 1", Check: checkLines},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{"Save the kit “" + f["name"] + "”:"}
				for _, l := range parseLineText(f["lines"]) {
					lines = append(lines, fmt.Sprintf("• %d %s each", l.Quantity, l.Name))
				}
				if r := answered(f, "role"); r != "" {
					lines = append(lines, "For the "+roleLabel(r)+" team only.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				k, err := invUsecase.SaveKit(actor, f["name"], answered(f, "role"), parseLineText(f["lines"]))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. The kit “%s” is saved (%d things).", k.Name, len(k.Lines))}}, nil
			},
		},
		{
			ID: "inv-chase", Title: "Chase equipment still out after an operation", Who: guardianWho,
			Keywords: []string{"chase", "collect back", "collect the equipment", "ask for returns", "get back the equipment", "remind returns", "chase returns"},
			Fields:   []fieldDef{{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusCompleted)}},
			Summary: func(db *gorm.DB, f fields) []string {
				return chaseSummary(db, f)
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.CollectBack(actor, opID(f), true)
				if err != nil {
					return result{}, err
				}
				msgs := []string{res.Message}
				if res.Notified > 0 {
					msgs = append(msgs, fmt.Sprintf("I messaged %s who still hold equipment.", peopleCount(res.Notified)))
				}
				if res.Escalated > 0 {
					msgs = append(msgs, fmt.Sprintf("%d overdue item(s) were also reported to the team lead.", res.Escalated))
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "inv-stocktake", Title: "Stock-take: count the store", Who: guardianWho,
			Keywords: []string{"stock take", "stocktake", "count the store", "count stock", "i counted", "inventory count", "recount"},
			Fields: []fieldDef{
				{Key: "counts", Kind: model.KindText, Prompt: "Count one shelf and type what you found, like: vest 40, torch 12, cone 30", Check: checkCounts},
				{Key: "location", Kind: model.KindText, Prompt: "Which place did you count? (optional)", Optional: true, SkipLabel: "Skip", Check: checkName(80, "place")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return stockTakeSummary(db, f)
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				msg, err := invUsecase.ApplyStockTake(actor, parseCountText(f["counts"]), answered(f, "location"), "by the Assistant")
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + msg}}, nil
			},
		},
		{
			ID: "inv-need-rule", Title: "Set how much an operation needs", Who: guardianWho,
			Keywords: []string{"equipment rule", "need rule", "per people", "rule for", "how many per person", "per person"},
			Pre:      itemAndQuantity,
			Fields: []fieldDef{
				itemField(), qtyField("How many?"),
				{Key: "people", Kind: model.KindText, Prompt: "For how many people? (for example 3 means: this many for every 3 people)", Check: checkQty},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{fmt.Sprintf("Rule: %s %s for every %s people on an operation. The readiness check uses it.", f["quantity"], f["item"], f["people"])}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				per, _ := strconv.Atoi(f["people"])
				r, err := invUsecase.SaveNeedRule(actor, f["item"], qtyOf(f), per)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. An operation now needs %d %s for every %d people.", r.Quantity, r.Name, r.PerPeople)}}, nil
			},
		},

		// ============================================================ look-ups
		{
			ID: "inv-low", Title: "What needs my attention in the store?", Who: guardianWho,
			Keywords: []string{"what is low", "low stock", "running low", "stock alert", "inventory attention", "what needs restocking", "overdue equipment", "overdue returns", "equipment overdue", "stock levels", "store attention"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				return inventoryAttention(actor)
			},
		},
		{
			ID: "inv-stock", Title: "How much of something is in the store?", Who: guardianWho,
			Keywords: []string{"how many left", "stock of", "in the store", "in stock", "what do we have"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if label := thingAsked(db, text); label != "" {
					f["name"] = label
				} else if invFindWords.MatchString(normalise(text)) {
					f["name"] = text
				}
				return nil
			},
			Fields: []fieldDef{{Key: "name", Kind: model.KindText, Prompt: "Which item, or what do you need it for? (for example vests, or something to light the venue)", Check: checkName(120, "item")}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				return stockLookup(actor, f["name"])
			},
		},
		{
			ID: "inv-where", Title: "Where is an item?", Who: guardianWho,
			Keywords: []string{"where is item", "find item", "locate item"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if label := thingAsked(db, text); label != "" {
					f["name"] = label
				}
				return nil
			},
			Fields: []fieldDef{{Key: "name", Kind: model.KindText, Prompt: "Which item? (for example Radio 14)", Check: checkItem}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.WhereIs(actor, f["name"])
				if err != nil {
					return result{}, err
				}
				var msgs []string
				for i, r := range res {
					if i >= 8 {
						msgs = append(msgs, fmt.Sprintf("…and %d more.", len(res)-8))
						break
					}
					msgs = append(msgs, "• "+r.Message)
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "inv-who-has", Title: "Who has an item? (or what does a person hold?)", Who: guardianWho,
			Keywords: []string{"who has item", "who holds item", "who took item"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if label := thingAsked(db, text); label != "" {
					f["name"] = label
					return nil
				}
				// no item named but a person is: this is "what is Kemi holding?"
				if said := personHoldsPre(db, text, f); said != nil {
					return said
				}
				return nil
			},
			Fields: []fieldDef{
				// "what is Kemi holding" when two people are called Kemi: ask which one (set by Pre).
				{Key: "holder", Kind: model.KindPerson, Prompt: "Which one? Tap the person, or type a name to search.", When: func(f fields) bool { return f["holder_ask"] == "1" }},
				{Key: "name", Kind: model.KindText, Prompt: "Which item?", Check: checkItem, When: func(f fields) bool { return f["holder_ask"] != "1" }},
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if f["holder_ask"] == "1" {
					if id, ok := num(f["holder"]); ok {
						return personHoldsLookup(actor, id)
					}
				}
				if id, ok := personHoldsTarget(f["name"]); ok {
					return personHoldsLookup(actor, id)
				}
				hs, err := invUsecase.Holders(actor, f["name"], 0)
				if err != nil {
					return result{}, err
				}
				if len(hs) == 0 {
					return result{Messages: []string{"Nobody has " + f["name"] + " right now: it is all in the store."}}, nil
				}
				msgs := []string{fmt.Sprintf("%s is out with %d holder(s):", f["name"], len(hs))}
				for i, h := range hs {
					if i >= 15 {
						break
					}
					line := fmt.Sprintf("• %s: %d %s, since %s", h.HolderName, h.Quantity, h.ItemCode, whenText(h.Since))
					if h.Overdue {
						line += " (OVERDUE)"
					}
					msgs = append(msgs, line)
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "inv-history", Title: "History of an item", Who: guardianWho,
			Keywords: []string{"history of item", "item history"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if label := thingAsked(db, text); label != "" {
					f["name"] = label
				}
				return nil
			},
			Fields: []fieldDef{{Key: "name", Kind: model.KindText, Prompt: "Which item? (for example Radio 14)", Check: checkItem}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				items, err := invUsecase.ListItems(actor, f["name"], "")
				if err != nil || len(items) == 0 {
					return result{}, errors.New("I could not find that item")
				}
				h, err := invUsecase.History(actor, items[0].ID, 12)
				if err != nil {
					return result{}, err
				}
				msgs := []string{"Latest actions on " + items[0].Code + ":"}
				for _, m := range h {
					line := fmt.Sprintf("• %s: %s %d", whenText(m.CreatedAt), m.Kind, m.Quantity)
					if m.HolderName != "" {
						line += " (" + m.HolderName + ")"
					}
					msgs = append(msgs, line)
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "inv-forecast", Title: "Will the stock last?", Who: guardianWho,
			Keywords: []string{"forecast", "will it last", "run out", "how long will it last", "enough for"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if label := thingAsked(db, text); label != "" {
					f["name"] = label
				}
				return nil
			},
			Fields: []fieldDef{{Key: "name", Kind: model.KindText, Prompt: "Which item?", Check: checkItem}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				name := f["name"]
				if i := strings.LastIndex(name, " "); i > 0 {
					if _, err := strconv.Atoi(name[i+1:]); err == nil {
						name = name[:i]
					}
				}
				res, err := invUsecase.Forecast(actor, name)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{res.Message}}, nil
			},
		},
		{
			ID: "inv-readiness", Title: "Is an operation ready?", Who: guardianWho,
			Keywords: []string{"readiness", "is the operation ready", "are we ready", "equipment for the operation", "what does the operation need", "operation ready", "ready for"},
			Fields:   []fieldDef{{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: active}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				return readinessLookup(actor, opID(f))
			},
		},
		{
			ID: "inv-collect-status", Title: "How much is back from an operation?", Who: guardianWho,
			Keywords: []string{"how much is back", "returns progress", "collect back status", "equipment back", "returned so far"},
			Fields:   []fieldDef{{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusCompleted)}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.CollectBack(actor, opID(f), false)
				if err != nil {
					return result{}, err
				}
				msgs := []string{res.Message}
				if len(res.People) > 0 {
					msgs = append(msgs, "Still holding: "+strings.Join(res.People, ", ")+".")
				}
				follow := []model.Option{}
				if res.Out > 0 {
					follow = append(follow, model.Option{Value: "chase-" + f["operation"], Label: "Chase the returns", Flow: "inv-chase", Fields: map[string]string{"operation": f["operation"]}})
				}
				return result{Messages: msgs, Follow: follow}, nil
			},
		},
		{
			ID: "inv-patterns", Title: "Any equipment patterns to worry about?", Who: guardianWho,
			Keywords: []string{"patterns", "equipment problems", "damaged often", "keep damaging", "who keeps"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				p, err := invUsecase.Patterns(actor)
				if err != nil {
					return result{}, err
				}
				if len(p) == 0 {
					return result{Messages: []string{"I see no worrying patterns in the last 90 days."}}, nil
				}
				return result{Messages: append([]string{"Things worth a look:"}, bullets(p)...)}, nil
			},
		},

		// ============================================================ for people on an operation, and for everyone
		{
			ID: "inv-ask-equipment", Title: "Ask the Guardian for equipment", Who: canAskEquipment,
			Keywords: []string{"ask for equipment", "request equipment", "we need vests", "we need radios", "need equipment", "i need equipment", "request vests", "request radios", "i need radios", "i need vests", "ask for vests", "ask for radios", "ask for torches", "i need torches", "we need torches"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation is it for?", Options: askEquipmentOptions},
				{Key: "items", Kind: model.KindText, Prompt: "What do you need? Type like: vest 20, radio 5", Check: checkLines},
				optNote("note", "A note for the Guardian? (optional)"),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{"Ask the Guardian for " + opName(db, f["operation"]) + ":"}
				for _, l := range parseLineText(f["items"]) {
					lines = append(lines, fmt.Sprintf("• %d %s", l.Quantity, l.Name))
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if _, err := invUsecase.CreateRequest(actor, opID(f), parseLineText(f["items"]), answered(f, "note")); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. Your request was sent to the Guardian. You will be told when it is decided."}}, nil
			},
		},
		{
			ID: "inv-my-op-holds", Title: "What equipment does my operation hold?", Who: canAskTeam,
			Keywords: []string{"what does my operation hold", "our equipment", "equipment on my operation", "what equipment do we have", "equipment we hold"},
			Fields:   []fieldDef{{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: placeOptions(func(p myPlace) bool { return p.IsLead || p.Gideon })}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				hs, err := invUsecase.OperationHoldings(actor, opID(f))
				if err != nil {
					return result{}, err
				}
				if len(hs) == 0 {
					return result{Messages: []string{opName(db, f["operation"]) + " holds no equipment right now."}}, nil
				}
				msgs := []string{opName(db, f["operation"]) + " holds:"}
				for i, h := range hs {
					if i >= 20 {
						break
					}
					msgs = append(msgs, fmt.Sprintf("• %d %s with %s", h.Quantity, h.ItemCode, h.HolderName))
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "inv-my-equipment", Title: "What equipment was issued to me?", Who: func(_ *gorm.DB, a userModel.Users) bool { return true },
			Keywords: []string{"my equipment", "what do i hold", "what was issued to me", "equipment i have", "what did i receive", "confirm my equipment"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				hs, err := invUsecase.HeldByUser(actor.ID)
				if err != nil {
					return result{}, err
				}
				pend, _ := invUsecase.PendingHandovers(actor)
				if len(hs) == 0 && len(pend) == 0 {
					return result{Messages: []string{"No equipment is issued to you right now."}}, nil
				}
				var msgs []string
				if len(hs) > 0 {
					msgs = append(msgs, "You hold:")
					for _, h := range hs {
						msgs = append(msgs, fmt.Sprintf("• %d %s%s", h.Quantity, h.ItemCode, dueText(h)))
					}
				}
				if len(pend) > 0 {
					msgs = append(msgs, fmt.Sprintf("%d handover(s) are waiting for you to confirm. Open “Confirm equipment” on your home screen and use your fingerprint or PIN.", len(pend)))
				}
				return result{Messages: msgs}, nil
			},
		},
	}
}

func dueText(h invUsecase.Holder) string {
	if h.DueAt == nil {
		return ""
	}
	t := " (back by " + h.DueAt.Format("2 Jan") + ")"
	if h.Overdue {
		t = " (OVERDUE: was due " + h.DueAt.Format("2 Jan") + ")"
	}
	return t
}

func bullets(lines []string) []string {
	out := make([]string, 0, len(lines))
	for _, l := range lines {
		out = append(out, "• "+l)
	}
	return out
}

// askEquipmentOps are the operations the person may ask for equipment for (the same rule the server applies).
func askEquipmentOps(db *gorm.DB, who userModel.Users) []invUsecase.AskOperation {
	u := userModel.Users{ID: who.ID, ActingRole: who.ActingRole}
	if err := u.GetRoles(); err != nil {
		return nil
	}
	return invUsecase.AskableOperations(u)
}

// canAskEquipment: the Admin, or anyone on a running or coming-up operation as Gideon, team lead or field officer.
// M&E, the Secretary and the Guardian do not ask, so the Assistant does not offer it to them.
func canAskEquipment(db *gorm.DB, actor userModel.Users) bool {
	return len(askEquipmentOps(db, actor)) > 0
}

func askEquipmentOptions(db *gorm.DB, f fields) []model.Option {
	opts := []model.Option{}
	for _, o := range askEquipmentOps(db, actorOf(f)) {
		opts = append(opts, model.Option{Value: idText(o.ID), Label: o.Name})
	}
	return opts
}
