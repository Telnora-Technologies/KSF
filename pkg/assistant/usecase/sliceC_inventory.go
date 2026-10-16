package usecase

// Slice C, Inventory: change an item's details, correct one item's count, undo any recent move (Admin only), and
// two look-ups (equipment requests waiting, kits and what is in them). Guardian or Admin, like the other store
// flows. There is no money anywhere in these: the server functions do not have any.

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, sliceCInventoryFlows()...)
}

// scResolveItem finds one active item from what was typed: its code first, then its name. Several items with the
// same name (radios) are not guessed: the person is asked for the code. The normal form is the item's code, which
// is unique, so the answer stays valid when it is checked again.
func scResolveItem(db *gorm.DB, v string) (invModel.Item, error) {
	v = strings.TrimSpace(v)
	items := activeItems(db)
	exact := func(s string) (invModel.Item, bool, error) {
		ls := strings.ToLower(strings.TrimSpace(s))
		for _, it := range items {
			if strings.ToLower(it.Code) == ls {
				return it, true, nil
			}
		}
		var byName []invModel.Item
		for _, it := range items {
			if strings.ToLower(it.Name) == ls {
				byName = append(byName, it)
			}
		}
		if len(byName) == 1 {
			return byName[0], true, nil
		}
		if len(byName) > 1 {
			codes := make([]string, 0, len(byName))
			for _, it := range byName {
				codes = append(codes, it.Code)
			}
			if len(codes) > 8 {
				codes = codes[:8]
			}
			return invModel.Item{}, false, fmt.Errorf("There are several called “%s”. Type the exact one, for example: %s.", s, strings.Join(codes, ", "))
		}
		return invModel.Item{}, false, nil
	}
	if it, ok, err := exact(v); err != nil {
		return it, err
	} else if ok {
		return it, nil
	}
	if m, ok := findItemIn(items, strings.Fields(normalise(v))); ok {
		if it, ok2, err := exact(m.Label); err != nil {
			return it, err
		} else if ok2 {
			return it, nil
		}
	}
	if _, err := checkItem(db, v, nil); err != nil {
		return invModel.Item{}, err
	}
	return invModel.Item{}, errors.New("I could not tell which item you mean.")
}

func scCheckItem(db *gorm.DB, v string, _ fields) (string, error) {
	it, err := scResolveItem(db, v)
	if err != nil {
		return "", err
	}
	return it.Code, nil
}

func scItemOf(db *gorm.DB, f fields) (invModel.Item, bool) {
	var it invModel.Item
	code := strings.TrimSpace(f["item"])
	if code == "" || db.Where("LOWER(code) = ?", strings.ToLower(code)).First(&it).Error != nil {
		return it, false
	}
	return it, true
}

func scOnHand(db *gorm.DB, itemID uint) int {
	var n int
	db.Model(&invModel.Move{}).Select("COALESCE(SUM(store_delta),0)").Where("item_id = ?", itemID).Scan(&n)
	return n
}

func scItemField(prompt string) fieldDef {
	return fieldDef{Key: "item", Kind: model.KindText, Prompt: prompt, Check: scCheckItem,
		Why: "I look the item up by its exact code or name (for example Vest, or Radio 14), so I never change the wrong one."}
}

// scItemPre fills the item from the sentence when it names one.
func scItemPre(db *gorm.DB, text string, f fields) []string {
	toks := strings.Fields(normalise(text))
	if m, ok := findItemIn(activeItems(db), toks); ok {
		if it, err := scResolveItem(db, m.Label); err == nil {
			f["item"] = it.Code
			return []string{"Item: " + it.Code}
		}
	}
	return nil
}

func scInt(s string, lo, hi int) (int, bool) {
	n, err := strconv.Atoi(strings.TrimSpace(s))
	if err != nil || n < lo || n > hi {
		return 0, false
	}
	return n, true
}

// scEditWhat lists what can be changed on the chosen item (what the server allows, and what suits its kind).
func scEditWhat(db *gorm.DB, f fields) []model.Option {
	it, ok := scItemOf(db, f)
	out := []model.Option{{Value: "name", Label: "Its name"}}
	if ok && it.Kind == invModel.KindCounted {
		out = append(out, model.Option{Value: "min_level", Label: "The level that warns me it is running low"})
	}
	out = append(out, model.Option{Value: "location", Label: "Where it is kept"}, model.Option{Value: "category", Label: "Its section (category)"})
	if ok && it.Kind == invModel.KindTracked {
		out = append(out, model.Option{Value: "condition", Label: "Its condition (good, needs service, damaged)"},
			model.Option{Value: "serviced", Label: "It has just been serviced"},
			model.Option{Value: "service_days", Label: "How often it needs service (days)"},
			model.Option{Value: "serial", Label: "Its serial number"})
	}
	return append(out, model.Option{Value: "notes", Label: "Notes"}, model.Option{Value: "tags", Label: "Search words (tags)"})
}

func scEditValueCheck(db *gorm.DB, v string, f fields) (string, error) {
	v = strings.TrimSpace(v)
	switch f["what"] {
	case "min_level", "service_days":
		n, ok := scInt(v, 0, 100000)
		if !ok {
			return "", errors.New("Please give a whole number, 0 or more.")
		}
		return strconv.Itoa(n), nil
	case "name":
		nv, err := checkName(80, "name")(db, v, f)
		if err != nil {
			return "", err
		}
		nv = strings.Join(strings.Fields(nv), " ")
		it, _ := scItemOf(db, f)
		var clash int64
		db.Model(&invModel.Item{}).Where("LOWER(name) = ? AND active = ? AND id <> ?", strings.ToLower(nv), true, it.ID).Count(&clash)
		if clash > 0 {
			return "", fmt.Errorf("There is already an item called %s. Please choose another name.", nv)
		}
		return nv, nil
	case "location":
		return checkName(80, "storage place")(db, v, f)
	case "category":
		return checkName(60, "section")(db, v, f)
	case "serial":
		return checkName(80, "serial number")(db, v, f)
	}
	return checkName(255, "text")(db, v, f)
}

var scEditWords = map[string]string{
	"name": "name",
	"min_level": "warning level", "location": "storage place", "category": "section", "serial": "serial number",
	"notes": "notes", "tags": "search words", "service_days": "service interval (days)", "condition": "condition",
}

func scCondLabel(c string) string {
	switch c {
	case invModel.CondNeedsService:
		return "needs service"
	}
	return c
}

// scCurrent shows the present value of the thing being changed.
func scCurrent(db *gorm.DB, it invModel.Item, what string) string {
	switch what {
	case "name":
		return it.Name
	case "min_level":
		return strconv.Itoa(it.MinLevel)
	case "location":
		if it.LocationID == nil {
			return "none"
		}
		var l invModel.Location
		db.First(&l, *it.LocationID)
		return l.Name
	case "category":
		return it.Category
	case "serial":
		return it.Serial
	case "notes":
		return it.Notes
	case "tags":
		return it.Tags
	case "service_days":
		return strconv.Itoa(it.ServiceEveryDays)
	case "condition":
		return scCondLabel(it.Condition)
	}
	return ""
}

func scNewValue(f fields) string {
	if f["what"] == "condition" {
		return f["cond"]
	}
	return f["value"]
}

// ---------------------------------------------------------------- the undo list

func scRecentMoves(db *gorm.DB) []invModel.Move {
	var ms []invModel.Move
	db.Where("undo_of IS NULL AND undone_by IS NULL AND kind <> ? AND created_at >= ?", invModel.MoveUndo,
		time.Now().Add(-invModel.UndoWindowMinutes*time.Minute)).Order("id DESC").Limit(8).Find(&ms)
	return ms
}

func scMoveLabel(db *gorm.DB, m invModel.Move) string {
	var it invModel.Item
	db.First(&it, m.ItemID)
	qty := m.Quantity
	if qty < 0 {
		qty = -qty
	}
	verb := map[string]string{invModel.MoveIssue: "Issued", invModel.MoveReceive: "Added", invModel.MoveReturn: "Taken back",
		invModel.MoveLost: "Lost", invModel.MoveWriteOff: "Written off", invModel.MoveAdjust: "Count corrected"}[m.Kind]
	if verb == "" {
		verb = m.Kind
	}
	line := fmt.Sprintf("%s %s: %s %d", m.CreatedAt.In(secWAT()).Format("3:04 pm"), personName0(db, m.ActorID), verb, qty)
	line += " " + it.Name
	if m.HolderType == invModel.HolderUser && m.HolderID != 0 {
		line += " (" + personName(db, idText(m.HolderID)) + ")"
	}
	return line
}

func personName0(db *gorm.DB, id uint) string {
	if l, ok := personLabel(db, idText(id)); ok {
		return l
	}
	return "someone"
}

func secWAT() *time.Location { return timeutilWAT() }

func scMoveOptions(db *gorm.DB, f fields) []model.Option {
	ms := scRecentMoves(db)
	out := make([]model.Option, 0, len(ms))
	for _, m := range ms {
		out = append(out, model.Option{Value: idText(m.ID), Label: scMoveLabel(db, m)})
	}
	return out
}

func sliceCInventoryFlows() []flowDef {
	return []flowDef{
		{
			ID: "inv2-edit-item", Title: "Change an item's details", Who: guardianWho,
			Keywords: []string{"edit an item", "edit the item", "change an item", "update an item", "update the item", "change the minimum level", "change the minimum", "set the minimum level", "change where it is kept", "change the storage place", "mark the item as serviced", "rename an item", "rename the item", "change the name of an item", "change the name of the item"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				said := scItemPre(db, text, f)
				if code, nn, ok := splitRename(db, text); ok {
					f["item"], f["what"], f["value"] = code, "name", nn
					norm, err := scEditValueCheck(db, nn, f)
					if err != nil {
						delete(f, "value")
						return []string{"Item: " + code, err.Error()}
					}
					f["value"] = norm
					return []string{"Item: " + code, "New name: " + norm}
				}
				return said
			},
			Fields: []fieldDef{
				scItemField("Which item? Type its name, like Vest, or its exact code, like Radio 14. (To rename it, say for example: rename the vests to high visibility vests.)"),
				{Key: "what", Kind: model.KindChoice, Prompt: "What do you want to change?", Options: scEditWhat},
				{Key: "cond", Kind: model.KindChoice, Prompt: "What is its condition now?", When: func(f fields) bool { return f["what"] == "condition" },
					Options: fixedOptions(model.Option{Value: invModel.CondGood, Label: "Good"}, model.Option{Value: invModel.CondNeedsService, Label: "Needs service"}, model.Option{Value: invModel.CondDamaged, Label: "Damaged"})},
				{Key: "value", Kind: model.KindText, Prompt: "What should it be now? (for a number, type it like 20)", Check: scEditValueCheck,
					When: func(f fields) bool { return f["what"] != "" && f["what"] != "condition" && f["what"] != "serviced" },
					Why:  "A stock level changes only through issuing, returning, adding or counting, never by editing the item. Here you change its details only."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				it, ok := scItemOf(db, f)
				if !ok {
					return []string{"Change that item."}
				}
				if f["what"] == "serviced" {
					return []string{fmt.Sprintf("Record that %s has just been serviced.", it.Code), "Its condition becomes good and the service clock starts again."}
				}
				word := scEditWords[f["what"]]
				now := scCurrent(db, it, f["what"])
				if now == "" {
					now = "empty"
				}
				nv := scNewValue(f)
				if f["what"] == "condition" {
					nv = scCondLabel(nv)
				}
				lines := []string{fmt.Sprintf("Change the %s of %s from “%s” to “%s”.", word, it.Code, now, nv), "The stock figures do not change."}
				if f["what"] == "name" {
					lines = []string{fmt.Sprintf("Rename %s: from “%s” to “%s”.", it.Code, now, nv),
						"Its code, its count and its whole history stay as they are; only the name changes."}
					if it.Kind == invModel.KindTracked {
						var others int64
						db.Model(&invModel.Item{}).Where("LOWER(name) = ? AND active = ? AND id <> ?", strings.ToLower(it.Name), true, it.ID).Count(&others)
						if others > 0 {
							lines = append(lines, fmt.Sprintf("Only this one is renamed; the other %d called “%s” keep that name.", others, it.Name))
						}
					}
				}
				if f["what"] == "location" {
					var n int64
					db.Model(&invModel.Location{}).Where("LOWER(name) = ?", strings.ToLower(strings.TrimSpace(f["value"]))).Count(&n)
					if n == 0 {
						lines = append(lines, "Note: “"+f["value"]+"” is a new storage place. It will be created.")
					}
				}
				if f["what"] == "min_level" && f["value"] == "0" {
					lines = append(lines, "Note: 0 means I will never warn you that it is running low.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				it, ok := scItemOf(db, f)
				if !ok {
					return result{}, errors.New("that item was not found")
				}
				var req invUsecase.UpdateItemRequest
				v := f["value"]
				switch f["what"] {
				case "name":
					req.Name = &v
				case "min_level":
					n, _ := scInt(v, 0, 100000)
					req.MinLevel = &n
				case "service_days":
					n, _ := scInt(v, 0, 100000)
					req.ServiceEveryDays = &n
				case "location":
					req.Location = &v
				case "category":
					req.Category = &v
				case "serial":
					req.Serial = &v
				case "notes":
					req.Notes = &v
				case "tags":
					req.Tags = &v
				case "condition":
					c := f["cond"]
					req.Condition = &c
				case "serviced":
					req.Serviced = true
				default:
					return result{}, errors.New("I do not know what to change")
				}
				if _, err := invUsecase.UpdateItem(actor, it.ID, req); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The details of " + it.Code + " are updated."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				it, ok := scItemOf(db, f)
				if !ok {
					return []string{"Problem: I cannot find that item any more."}
				}
				if f["what"] == "serviced" {
					if it.Condition != invModel.CondGood || it.LastServicedAt == nil {
						return []string{"Problem: the item does not show as serviced."}
					}
					return []string{it.Code + " shows as serviced and in good condition."}
				}
				now := scCurrent(db, it, f["what"])
				want := scNewValue(f)
				if f["what"] == "condition" {
					want = scCondLabel(want)
				}
				if !strings.EqualFold(strings.TrimSpace(now), strings.TrimSpace(want)) {
					return []string{fmt.Sprintf("Problem: the %s of %s shows “%s”, not “%s”.", scEditWords[f["what"]], it.Code, now, want)}
				}
				return []string{fmt.Sprintf("The %s of %s is now “%s”.", scEditWords[f["what"]], it.Code, now)}
			},
		},
		{
			ID: "inv2-count-item", Title: "Correct the count of one item", Who: guardianWho,
			Keywords: []string{"correct the count", "correct the count of", "fix the count", "recount an item", "recount the", "adjust the count", "adjust the stock of", "the count is wrong"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				// "update vests to 20", "there are 30 vests now", "set vest count to 20 because we counted again"
				if s, ok := readSetCount(db, text); ok {
					it, err := scResolveItem(db, s.Match.Label)
					if err != nil {
						return []string{err.Error()}
					}
					if it.Kind != invModel.KindTracked {
						f["item"], f["counted"] = it.Code, strconv.Itoa(s.Count)
						said := []string{"Item: " + it.Code, fmt.Sprintf("Counted: %d", s.Count)}
						if s.Reason != "" {
							f["reason"] = s.Reason
							said = append(said, "Reason: "+s.Reason)
						}
						return said
					}
				}
				said := scItemPre(db, text, f)
				toks := strings.Fields(normalise(text))
				if m, ok := findItemIn(activeItems(db), toks); ok && !m.Code {
					if q := quantityNear(toks, m); q > 0 {
						f["counted"] = strconv.Itoa(q)
						said = append(said, fmt.Sprintf("Counted: %d", q))
					}
				}
				return said
			},
			Fields: []fieldDef{
				countItemField(),
				{Key: "counted", Kind: model.KindText, Prompt: "How many are in the store now? (count what is on the shelf; things out with people are not counted here)",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						n, ok := scInt(v, 0, 1000000)
						if !ok {
							if t, ok2 := tokenNumber(strings.ToLower(strings.TrimSpace(v))); ok2 && t >= 0 {
								return strconv.Itoa(t), nil
							}
							return "", errors.New("Please give the number counted, 0 or more.")
						}
						return strconv.Itoa(n), nil
					}},
				countReasonField(),
			},
			Summary: func(db *gorm.DB, f fields) []string {
				it, ok := scItemOf(db, f)
				if !ok {
					return []string{"Correct the count of that item."}
				}
				have := scOnHand(db, it.ID)
				counted, _ := strconv.Atoi(f["counted"])
				delta := counted - have
				if delta == 0 {
					return []string{fmt.Sprintf("The store already shows %d %s, the same as your count. Nothing would change.", have, it.Name)}
				}
				lines := []string{fmt.Sprintf("Correct the count of %s: the books say %d, you counted %d, so I record %+d. Reason: %s", it.Code, have, counted, delta, reasonOf(f, defaultCountReason)),
					"It is a new line in the ledger; nothing is overwritten, and it can be undone in the first 10 minutes."}
				big := delta
				if big < 0 {
					big = -big
				}
				if big >= 10 && (have == 0 || big*2 >= have) {
					lines = append(lines, "Warning: that is a big difference. Please count once more before you confirm.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				it, ok := scItemOf(db, f)
				if !ok {
					return result{}, errors.New("that item was not found")
				}
				counted, _ := strconv.Atoi(f["counted"])
				res, err := invUsecase.SetCount(actor, it.ID, counted, reasonOf(f, defaultCountReason))
				if err != nil {
					return result{}, err
				}
				if res.MoveID == 0 {
					return result{Messages: []string{fmt.Sprintf("The books already show %d %s, so nothing was changed.", counted, it.Name)}}, nil
				}
				return result{Messages: []string{"Done. " + res.Message, "It can be undone for 10 minutes."},
					Follow: []model.Option{undoOption()}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				it, ok := scItemOf(db, f)
				if !ok {
					return []string{"Problem: I cannot find that item any more."}
				}
				counted, _ := strconv.Atoi(f["counted"])
				if have := scOnHand(db, it.ID); have != counted {
					return []string{fmt.Sprintf("Problem: the books show %d %s, not the %d you counted.", have, it.Name, counted)}
				}
				return []string{fmt.Sprintf("The books now show %d %s.", counted, it.Name)}
			},
		},
		{
			ID: "inv2-undo-any", Title: "Undo a recent move by anyone (Admin)", Who: adminOnlyWho,
			Keywords: []string{"undo someone elses move", "undo someone elses action", "undo a move by", "undo another persons move", "undo any move", "undo the guardians move", "undo what the guardian did"},
			Fields: []fieldDef{
				{Key: "move", Kind: model.KindChoice, Prompt: "Which move? (only the last 10 minutes can be undone)", Options: scMoveOptions,
					Why: "Only the person who did it, or the Admin, can undo a move, and only in the first 10 minutes."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var m invModel.Move
				if id := secIDOf(f, "move"); id == 0 || db.First(&m, id).Error != nil {
					return []string{"Undo that move."}
				}
				lines := []string{"Undo: " + scMoveLabel(db, m) + ".", "The original line stays in the ledger; a new line with the opposite effect is added."}
				if m.GroupID != "" {
					var n int64
					db.Model(&invModel.Move{}).Where("group_id = ? AND undone_by IS NULL AND undo_of IS NULL", m.GroupID).Count(&n)
					if n > 1 {
						lines = append(lines, fmt.Sprintf("Warning: it was part of a bigger action (a kit or a whole roster), so all %d lines of it are undone together.", n))
					}
				}
				return append(lines, "It only works if the stock has not moved on since.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				res, err := invUsecase.Undo(actor, secIDOf(f, "move"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{res.Message}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				var m invModel.Move
				if db.First(&m, secIDOf(f, "move")).Error != nil {
					return []string{"Problem: I cannot find that move any more."}
				}
				if m.UndoneBy == nil {
					return []string{"Problem: the move is not marked as undone."}
				}
				return []string{"The move is marked as undone, and a reversing line was added to the ledger."}
			},
		},

		// ============================================================ look-ups
		{
			ID: "inv2-requests", Title: "Which equipment requests are waiting?", Who: guardianWho,
			Keywords: []string{"which requests are waiting", "show the equipment requests", "list the equipment requests", "who asked for equipment", "what equipment was requested", "show me the requests", "list the requests", "requests from operations"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				rs, err := invUsecase.ListRequests(actor, invModel.ReqRequested)
				if err != nil {
					return result{}, err
				}
				if len(rs) == 0 {
					return result{Messages: []string{"No equipment request is waiting."}}, nil
				}
				msgs := []string{fmt.Sprintf("%s waiting for your decision:", scCount(len(rs), "request is", "requests are"))}
				var follow []model.Option
				for i, r := range rs {
					if i >= 10 {
						msgs = append(msgs, fmt.Sprintf("…and %d more.", len(rs)-10))
						break
					}
					parts := make([]string, 0, len(r.Lines))
					for _, l := range r.Lines {
						p := fmt.Sprintf("%d %s", l.Quantity, l.Name)
						if l.Available < l.Quantity {
							p += fmt.Sprintf(" (only %d in the store)", l.Available)
						}
						parts = append(parts, p)
					}
					line := fmt.Sprintf("• #%d: %s asked for %s for %s", r.ID, r.RequesterName, strings.Join(parts, ", "), r.OperationName)
					if r.Note != "" {
						line += " (" + r.Note + ")"
					}
					msgs = append(msgs, line)
					if len(follow) < 3 {
						follow = append(follow, model.Option{Value: "req-" + idText(r.ID), Label: fmt.Sprintf("Decide request #%d", r.ID), Flow: "inv-decide", Fields: map[string]string{"request": idText(r.ID)}})
					}
				}
				return result{Messages: msgs, Follow: follow}, nil
			},
		},
		{
			ID: "inv2-kits", Title: "What kits do we have, and what is in them?", Who: guardianWho,
			Keywords: []string{"what kits do we have", "show the kits", "list the kits", "list kits", "what is in the kit", "what is in each kit", "kit contents", "which kits"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ks, err := invUsecase.ListKits(actor)
				if err != nil {
					return result{}, err
				}
				if len(ks) == 0 {
					return result{Messages: []string{"There is no kit yet. A kit is a set of things given together, like a vest, a radio and a torch."},
						Follow: []model.Option{{Value: "kit-new", Label: "Create a kit", Flow: "inv-kit-save"}}}, nil
				}
				msgs := []string{fmt.Sprintf("%s:", scCount(len(ks), "kit", "kits"))}
				var follow []model.Option
				for _, k := range ks {
					parts := make([]string, 0, len(k.Lines))
					for _, l := range k.Lines {
						parts = append(parts, fmt.Sprintf("%d %s", l.Quantity, l.Name))
					}
					line := "• " + k.Name
					if k.Role != "" {
						line += " (for the " + roleLabel(k.Role) + " team)"
					}
					if len(parts) == 0 {
						line += ": empty"
					} else {
						line += ": " + strings.Join(parts, ", ")
					}
					msgs = append(msgs, line)
					if len(follow) < 3 {
						follow = append(follow, model.Option{Value: "kit-" + idText(k.ID), Label: "Issue " + k.Name, Flow: "inv-kit-issue", Fields: map[string]string{"kit": k.Name}})
					}
				}
				return result{Messages: msgs, Follow: follow}, nil
			},
		},
	}
}
