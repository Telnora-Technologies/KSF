package usecase

// The Guardian's Assistant, 2026-10-16: update the count of an item ("update vests to 20", "there are 30 vests now"),
// retire an item ("delete radio 001": the system never erases anything, so it is hidden from the lists and its
// history stays) and bring it back. Rule-based, no AI. Guardian and Admin only. Every action shows its summary and
// waits for Yes, and calls the same server functions as the screens (SetCount, RetireItem, RestoreItem).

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

const (
	defaultCountReason  = "Updated through the Assistant"
	defaultRetireReason = "Retired through the Assistant"
)

func init() {
	flows = append(flows, fixCountFlows()...)
}

// ---------------------------------------------------------------- reading the sentence

var scReasonRe = regexp.MustCompile(`(?i)(?:\bbecause(?:\s+of)?\b|\breason(?:\s+is|\s*:)?|\bcos\b|\bcoz\b|\bcuz\b|\bsince\b)\s*[:\-]?\s*(.+?)[\s.!?]*$`)

// splitReason separates "update vests to 20 because we counted again" into the sentence and the reason.
func splitReason(raw string) (main, reason string) {
	loc := scReasonRe.FindStringSubmatchIndex(raw)
	if loc == nil {
		return raw, ""
	}
	r := strings.Join(strings.Fields(raw[loc[2]:loc[3]]), " ")
	if len([]rune(r)) < 3 {
		return raw[:loc[0]], ""
	}
	if rr := []rune(r); len(rr) > 240 {
		r = string(rr[:240])
	}
	return raw[:loc[0]], r
}

// reasonOf is the reason the person gave, or the plain default when they chose "no special reason".
func reasonOf(f fields, def string) string {
	if r := answered(f, "reason"); strings.TrimSpace(r) != "" {
		return r
	}
	return def
}

var (
	countLooseVerbs  = map[string]bool{"fix": true, "correct": true, "adjust": true}
	countStrictVerbs = map[string]bool{"set": true, "update": true, "change": true, "amend": true}
	countWords       = map[string]bool{"count": true, "cuont": true, "conut": true, "number": true, "numbr": true, "nmber": true, "quantity": true, "qty": true, "stock": true, "total": true, "amount": true}
	markerWords      = map[string]bool{"to": true, "at": true, "be": true, "is": true, "are": true, "have": true, "has": true, "now": true, "equals": true, "eq": true}
	questionStarts   = map[string]bool{"is": true, "are": true, "do": true, "does": true, "how": true, "what": true, "where": true, "who": true, "which": true, "can": true, "could": true, "will": true, "when": true, "why": true}
)

// countVerbKind tells whether a word is a verb of "change the count" (typos forgiven): "loose" verbs (fix, correct,
// adjust) may be followed by the bare number ("fix vest count 40"); "strict" ones need a "to" ("update vests to 20").
func countVerbKind(tok string) string {
	if countLooseVerbs[tok] {
		return "loose"
	}
	if countStrictVerbs[tok] {
		return "strict"
	}
	if len([]rune(tok)) >= 5 {
		for v := range countStrictVerbs {
			if len(v) >= 5 && tok[0] == v[0] && levenshtein(tok, v) <= 2 {
				return "strict"
			}
		}
		for v := range countLooseVerbs {
			if len(v) >= 5 && tok[0] == v[0] && levenshtein(tok, v) <= 2 {
				return "loose"
			}
		}
	}
	return ""
}

type countSaid struct {
	Match  invMatch
	Count  int
	Reason string
}

// readSetCount reads "update radio 001 to 50", "set vest count to 20", "change the number of radios to 12",
// "there are 30 vests now", "fix vest count 40" (and the same with typos). It needs a store item and one number that
// is not part of the item's own name or code. It does not start on questions ("are there 30 vests now?").
func readSetCount(db *gorm.DB, raw string) (countSaid, bool) {
	main, reason := splitReason(raw)
	toks := strings.Fields(spoken(normalise(main)))
	if len(toks) < 3 || questionStarts[toks[0]] {
		return countSaid{}, false
	}
	m, ok := findItemIn(activeItems(db), toks)
	if !ok {
		return countSaid{}, false
	}
	verb, hasCountWord, hasNow, hasBe := "", false, false, false
	for i, t := range toks {
		if i >= m.Start && i < m.Start+m.Len {
			continue
		}
		if k := countVerbKind(t); k != "" && (verb == "" || k == "loose") {
			verb = k
		}
		if countWords[t] {
			hasCountWord = true
		}
		if t == "now" {
			hasNow = true
		}
		if t == "are" || t == "is" || t == "have" || t == "has" {
			hasBe = true
		}
	}
	// the number: right after a marker word ("to 50", "are 30"), else the last number outside the item's name
	count, markered := -1, false
	for i, t := range toks {
		if (i >= m.Start && i < m.Start+m.Len) || t == "a" || t == "an" {
			continue
		}
		n, isNum := tokenNumber(t)
		if !isNum {
			continue
		}
		after := i > 0 && (markerWords[toks[i-1]] || (toks[i-1] == "be" && i > 1 && markerWords[toks[i-2]]))
		if after {
			count, markered = n, true
		} else if !markered {
			count = n
		}
	}
	if count < 0 || count > invUsecase.MaxCount {
		return countSaid{}, false
	}
	switch {
	case verb == "strict" && (markered || hasCountWord):
	case verb == "loose":
	case verb == "" && hasNow && hasBe && markered:
	default:
		return countSaid{}, false
	}
	return countSaid{Match: m, Count: count, Reason: reason}, true
}

// countVeto: words that make "set ... to ..." about something else.
var countVeto = regexp.MustCompile(`\b(rename|name|names|minimum|min|reorder|warning level|shelf|storage place|place|serial|tag|tags|category|section|condition|serviced|service|notes?|location|roster|users?|teams?|operations?|zone|person|people|incident|incidents|password|pin|venue|issue|issued|give|gave|lend|return|returned|lost|write off|writeoff|hand|collected|took|stock take|stocktake)\b`)

func guardianSays(c *phraseCtx) bool { return invUsecase.IsGuardian(c.actor) }

// resolvedKind: the kind of the item a count sentence names ("" when it is not one item).
func resolvedKind(db *gorm.DB, m invMatch) (invModel.Item, error) {
	return scResolveItem(db, m.Label)
}

func countSentence(c *phraseCtx, wantTracked bool) bool {
	if !guardianSays(c) || countVeto.MatchString(c.norm) {
		return false
	}
	s, ok := readSetCount(c.db, c.raw)
	if !ok || c.HasPerson() || c.HasNamedOperation() {
		return false
	}
	it, err := resolvedKind(c.db, s.Match)
	if err != nil { // several items with this name: the count flow asks which one
		return !wantTracked
	}
	return (it.Kind == invModel.KindTracked) == wantTracked
}

// ---------------------------------------------------------------- retire sentences

var retireVerbRe = regexp.MustCompile(`\b(delete|remove|retire|hide|deactivate|get rid of|take off|take out)\b`)
var retireOnlyVerbRe = regexp.MustCompile(`\b(delete|retire|hide|deactivate)\b`)
var writeOffCue = regexp.MustCompile(`\b(spoilt|spoiled|spoil|damaged|broken|worn|destroyed|expired|ruined|torn|burnt|burned|stolen|missing|lost|waste|wasted|dispose|disposed|rotten|faulty)\b`)
var retireVeto = regexp.MustCompile(`\b(person|people|users?|teams?|roster|operations?|zone|venue|gideon|incident|incidents|password|pin|account|message|broadcast|notice|letter|meeting|kit|kits|request|requests|from kemi)\b`)

// readRetire reads "delete radio 001", "delete the vests", "remove item X from the store", "retire the torch because...".
// It needs a store item and no other number ("remove 5 vests from the store" is a write-off, not this).
func readRetire(db *gorm.DB, raw string) (invMatch, string, bool) {
	main, reason := splitReason(raw)
	toks := strings.Fields(spoken(normalise(main)))
	for i, t := range toks { // "deleet", "remvoe", "retyre": forgive a slip in the verb
		if len([]rune(t)) < 5 {
			continue
		}
		for _, v := range []string{"delete", "remove", "retire", "deactivate"} {
			if t != v && t[0] == v[0] && levenshtein(t, v) <= retireSlip(t) {
				toks[i] = v
			}
		}
	}
	n := strings.Join(toks, " ")
	if !retireVerbRe.MatchString(n) || retireVeto.MatchString(n) {
		return invMatch{}, "", false
	}
	// "the torches are spoilt, remove them from stock" is a write-off; only the plain words delete / retire / hide mean this
	if writeOffCue.MatchString(n) && !retireOnlyVerbRe.MatchString(n) {
		return invMatch{}, "", false
	}
	if len(toks) > 0 && questionStarts[toks[0]] {
		return invMatch{}, "", false
	}
	m, ok := findItemIn(activeItems(db), toks)
	if !ok {
		return invMatch{}, "", false
	}
	for i, t := range toks {
		if i >= m.Start && i < m.Start+m.Len {
			continue
		}
		if t == "a" || t == "an" {
			continue
		}
		if _, isNum := tokenNumber(t); isNum {
			return invMatch{}, "", false
		}
	}
	return m, reason, true
}

// retireSentence is for the delete guard: the Guardian saying "delete radio 001" is a retire, not a delete.
func retireSentence(db *gorm.DB, actor userModel.Users, text string) bool {
	if !invUsecase.IsGuardian(actor) {
		return false
	}
	_, _, ok := readRetire(db, text)
	return ok
}

// ---------------------------------------------------------------- retired items

func retiredItems(db *gorm.DB) []invModel.Item {
	var items []invModel.Item
	if db.Migrator().HasTable("inventory_items") {
		db.Where("active = ? AND id IN (?)", false,
			db.Table("inventory_moves").Select("item_id").Where("note LIKE ?", invModel.RetiredNotePrefix+"%")).Find(&items)
	}
	return items
}

// resolveRetired finds one retired item from what was typed (its code, or its name when only one has it).
func resolveRetired(db *gorm.DB, v string) (invModel.Item, error) {
	items := retiredItems(db)
	if len(items) == 0 {
		return invModel.Item{}, errors.New("No item is retired, so there is nothing to bring back.")
	}
	toks := strings.Fields(normalise(v))
	m, ok := findItemIn(items, toks)
	if !ok {
		names := make([]string, 0, len(items))
		for _, it := range items {
			names = append(names, it.Code)
			if len(names) == 8 {
				break
			}
		}
		return invModel.Item{}, fmt.Errorf("I do not see “%s” among the retired items. Retired: %s.", strings.TrimSpace(v), strings.Join(names, ", "))
	}
	var hits []invModel.Item
	for _, it := range items {
		if strings.EqualFold(it.Code, m.Label) || (!m.Code && strings.EqualFold(it.Name, m.Label)) {
			hits = append(hits, it)
		}
	}
	if len(hits) == 1 {
		return hits[0], nil
	}
	if len(hits) > 1 {
		codes := make([]string, 0, len(hits))
		for _, it := range hits {
			codes = append(codes, it.Code)
		}
		return invModel.Item{}, fmt.Errorf("Several retired items are called “%s”. Type the exact one, for example: %s.", m.Label, strings.Join(codes, ", "))
	}
	return invModel.Item{}, errors.New("I could not tell which retired item you mean.")
}

func itemByCode(db *gorm.DB, code string) (invModel.Item, bool) {
	var it invModel.Item
	code = strings.TrimSpace(code)
	if code == "" || db.Where("LOWER(code) = ?", strings.ToLower(code)).First(&it).Error != nil {
		return it, false
	}
	return it, true
}

// ---------------------------------------------------------------- field helpers

func trackedExplain(code string) string {
	return fmt.Sprintf("%s is one single piece with its own code, so it is either in the store or not. A number cannot change that. To change it, say: take back %s, %s is lost, or write off %s.", code, code, code, code)
}

// countItemField is the "which item" question of the count flow: a numbered piece is explained, not counted.
func countItemField() fieldDef {
	fd := scItemField("Which item did you count? Type its name, like Vest, or its exact code.")
	fd.Check = func(db *gorm.DB, v string, f fields) (string, error) {
		it, err := scResolveItem(db, v)
		if err != nil {
			return "", err
		}
		if it.Kind == invModel.KindTracked {
			return "", errors.New(trackedExplain(it.Code))
		}
		return it.Code, nil
	}
	return fd
}

func countReasonField() fieldDef {
	return fieldDef{Key: "reason", Kind: model.KindText, Prompt: "Why? For example: counted again. (Or tap the button if there is no special reason.)", Optional: true,
		SkipLabel: "No special reason", Check: checkName(240, "reason"),
		Why: "The change is written in the history with your reason. The old figure is never overwritten."}
}

func retireItemField() fieldDef {
	return fieldDef{Key: "item", Kind: model.KindText, Prompt: "Which item do you want to retire? Type its name, like Vest, or its exact code, like Radio 3.",
		Why: "Retiring hides an item from the lists. I look it up by its exact code or name so I never hide the wrong one.",
		Check: func(db *gorm.DB, v string, f fields) (string, error) {
			it, err := scResolveItem(db, v)
			if err != nil {
				return "", err
			}
			if blocked := retireBlocked(db, it); blocked != "" {
				return "", errors.New(blocked)
			}
			return it.Code, nil
		}}
}

// retireBlocked is the plain sentence that stops a retire (someone holds it, or it is in a waiting request).
func retireBlocked(db *gorm.DB, it invModel.Item) string {
	r, err := invUsecase.RetireInfo(db, it.ID)
	if err != nil {
		return err.Error()
	}
	return r.Blocked
}

func retireConfirmText(db *gorm.DB, it invModel.Item) string {
	r, err := invUsecase.RetireInfo(db, it.ID)
	if err != nil {
		return ""
	}
	return r.Confirm
}

// ---------------------------------------------------------------- the flows

func fixCountFlows() []flowDef {
	return []flowDef{
		{
			ID: "inv-count-single", Title: "Why a numbered piece cannot be counted", Who: guardianWho,
			Keywords: []string{"change the count of a numbered piece"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if s, ok := readSetCount(db, text); ok {
					if it, err := resolvedKind(db, s.Match); err == nil {
						f["item"] = it.Code
					}
				}
				return nil
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				code := f["item"]
				if code == "" {
					return result{Messages: []string{"A numbered piece (like Radio 3) is one single piece with its own code, so a number cannot change it."}}, nil
				}
				return result{
					Messages: []string{trackedExplain(code), "What do you want to do with it?"},
					Follow: []model.Option{
						{Value: "single-back", Label: "Take it back", Flow: "inv-return", Fields: map[string]string{"item": code}},
						{Value: "single-lost", Label: "Record it as lost", Flow: "inv-lost", Fields: map[string]string{"item": code}},
						{Value: "single-off", Label: "Write it off", Flow: "inv-writeoff", Fields: map[string]string{"item": code}},
					},
				}, nil
			},
		},
		{
			ID: "inv-retire", Title: "Retire an item (hide it from the store)", Who: guardianWho,
			Keywords: []string{"retire an item", "retire the item", "delete an item", "delete the item", "remove an item from the store", "remove the item from the store", "hide an item", "hide the item", "deactivate an item"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				m, reason, ok := readRetire(db, text)
				if !ok {
					return nil
				}
				var said []string
				it, err := scResolveItem(db, m.Label)
				if err != nil {
					return []string{err.Error()}
				}
				if blocked := retireBlocked(db, it); blocked != "" {
					return []string{blocked}
				}
				f["item"] = it.Code
				said = append(said, "Item: "+it.Code)
				if reason != "" {
					f["reason"] = reason
					said = append(said, "Reason: "+reason)
				}
				return []string{"I understood: " + strings.Join(said, "; ") + ". I never erase anything: retiring hides the item, and its history stays."}
			},
			Fields: []fieldDef{
				retireItemField(),
				{Key: "reason", Kind: model.KindText, Prompt: "Why is it being retired? For example: broken beyond repair. (Or tap the button if there is no special reason.)", Optional: true,
					SkipLabel: "No special reason", Check: checkName(230, "reason"),
					Why: "The reason is written in the item's history."},
				// how many are in the store now (worked out quietly), and the second question when there are some
				{Key: "stock_n", Kind: model.KindText, Silent: true, Auto: func(db *gorm.DB, f fields) (string, bool) {
					it, ok := itemByCode(db, f["item"])
					if !ok {
						return "", false
					}
					r, err := invUsecase.RetireInfo(db, it.ID)
					if err != nil {
						return "", false
					}
					return strconv.Itoa(r.InStore), true
				}},
				{Key: "stock_ok", Kind: model.KindYesNo, Why: "Hiding an item with stock in the store takes that stock off the lists. It is kept in the history and comes back if you bring the item back.",
					When: func(f fields) bool { return f["stock_n"] != "" && f["stock_n"] != "0" },
					PromptFor: func(db *gorm.DB, f fields) string {
						if it, ok := itemByCode(db, f["item"]); ok {
							if c := retireConfirmText(db, it); c != "" {
								return c
							}
						}
						return "The store still has some. Retire it anyway?"
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				it, ok := itemByCode(db, f["item"])
				if !ok {
					return []string{"Retire that item."}
				}
				lines := []string{fmt.Sprintf("Retire %s. Reason: %s.", itemLabelOf(it), reasonOf(f, defaultRetireReason)),
					"This takes it off the lists. Nothing is erased; the history stays.",
					"You can bring it back later, for example by saying: bring back " + strings.ToLower(it.Code) + "."}
				if f["stock_ok"] == "no" {
					return []string{"You said no, so nothing will be changed. Tap Yes only to close this."}
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				it, ok := itemByCode(db, f["item"])
				if !ok {
					return result{}, errors.New("that item was not found")
				}
				if f["stock_ok"] == "no" {
					return result{Messages: []string{"OK. Nothing was changed."}}, nil
				}
				res, err := invUsecase.RetireItem(actor, it.ID, reasonOf(f, defaultRetireReason), f["stock_ok"] == "yes")
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + res.Message}, Follow: []model.Option{{Value: "bring-back", Label: "Bring it back", Flow: "inv-restore", Fields: map[string]string{"item": it.Code}}}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				it, ok := itemByCode(db, f["item"])
				if !ok {
					return []string{"Problem: I cannot find that item any more."}
				}
				if it.Active {
					return []string{"Problem: the item still shows on the lists."}
				}
				return []string{it.Code + " is off the lists, and its history is still there."}
			},
		},
		{
			ID: "inv-restore", Title: "Bring a retired item back", Who: guardianWho,
			Keywords: []string{"bring back an item", "bring back the item", "restore an item", "restore the item", "unretire an item", "unretire the item", "bring back a retired item", "bring back retired"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if it, err := resolveRetired(db, text); err == nil {
					f["item"] = it.Code
					return []string{"Item: " + it.Code}
				}
				return nil
			},
			Fields: []fieldDef{
				{Key: "item", Kind: model.KindText, Prompt: "Which retired item? Type its name, like Vest, or its exact code.",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						it, err := resolveRetired(db, v)
						if err != nil {
							return "", err
						}
						return it.Code, nil
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				it, ok := itemByCode(db, f["item"])
				if !ok {
					return []string{"Bring that item back."}
				}
				lines := []string{fmt.Sprintf("Bring %s back on the lists.", itemLabelOf(it))}
				if c := retiredStock(db, it.ID); c > 0 {
					lines = append(lines, fmt.Sprintf("It comes back with the %d that were in the store when it was retired.", c))
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				it, ok := itemByCode(db, f["item"])
				if !ok {
					return result{}, errors.New("that item was not found")
				}
				res, err := invUsecase.RestoreItem(actor, it.ID)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + res.Message}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				it, ok := itemByCode(db, f["item"])
				if !ok || !it.Active {
					return []string{"Problem: the item is still off the lists."}
				}
				return []string{it.Code + " is back on the lists."}
			},
		},
		{
			ID: "inv-retired-list", Title: "Which items are retired?", Who: guardianWho,
			Keywords: []string{"retired items", "show retired items", "list retired items", "which items are retired", "what is retired", "hidden items", "show hidden items"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				list, err := invUsecase.ListRetired(actor)
				if err != nil {
					return result{}, err
				}
				if len(list) == 0 {
					return result{Messages: []string{"No item is retired. Everything is on the lists."}}, nil
				}
				msgs := []string{fmt.Sprintf("%s retired (hidden from the store, history kept):", scCount(len(list), "item is", "items are"))}
				var follow []model.Option
				for i, r := range list {
					if i >= 10 {
						msgs = append(msgs, fmt.Sprintf("…and %d more.", len(list)-10))
						break
					}
					line := "• " + itemLabelOf(r.Item) + ", retired " + scDay(r.RetiredAt) + ". Reason: " + r.Reason + "."
					if r.Hidden > 0 {
						line += fmt.Sprintf(" %d were in the store.", r.Hidden)
					}
					msgs = append(msgs, line)
					if len(follow) < 3 {
						follow = append(follow, model.Option{Value: "back-" + idText(r.ID), Label: "Bring back " + r.Code, Flow: "inv-restore", Fields: map[string]string{"item": r.Code}})
					}
				}
				return result{Messages: msgs, Follow: follow}, nil
			},
		},
	}
}

func itemLabelOf(it invModel.Item) string {
	if it.Name == "" || strings.EqualFold(it.Name, it.Code) {
		return it.Code
	}
	if it.Renamed || !strings.HasPrefix(strings.ToLower(it.Code), strings.ToLower(it.Name)) {
		return it.Name + " (" + it.Code + ")"
	}
	return it.Code
}

func retiredStock(db *gorm.DB, itemID uint) int {
	var m invModel.Move
	if db.Where("item_id = ? AND kind = ? AND note LIKE ?", itemID, invModel.MoveAdjust, invModel.RetiredNotePrefix+"%").Order("id DESC").First(&m).Error != nil {
		return 0
	}
	return -m.StoreDelta
}

func init() {
	addPhraseRules(
		// ---- update the count of one item. A numbered piece (Radio 3) is explained, a counted item goes to the count flow.
		rule(`.`, "inv-count-single").needs(func(c *phraseCtx) bool { return countSentence(c, true) }),
		rule(`.`, "inv2-count-item").needs(func(c *phraseCtx) bool { return countSentence(c, false) }),

		// ---- retire (the Guardian's "delete"): hide the item, keep the history
		rule(`.`, "inv-retire").
			needs(func(c *phraseCtx) bool {
				if !guardianSays(c) || c.HasPerson() || c.HasNamedOperation() {
					return false
				}
				_, _, ok := readRetire(c.db, c.raw)
				return ok
			}),

		// ---- bring a retired item back
		rule(`\b(bring back|restore|unretire|un retire|reinstate|put back|unhide|undelete|un delete|bring it back)\b|\bput\b.*\bback\b`, "inv-restore").
			needs(func(c *phraseCtx) bool {
				if !guardianSays(c) || c.HasNamedOperation() {
					return false
				}
				_, err := resolveRetired(c.db, c.raw)
				return err == nil
			}),

		// ---- which items are retired
		rule(`\b(retired|hidden|deleted|removed)\b.*\b(items?|stock|things|equipment|gear)\b|\b(items?|stock|things|equipment|gear)\b.*\b(retired|hidden|deleted)\b`, "inv-retired-list").
			veto(`\b(operation|user|users|team|person|people)\b`).
			needs(guardianSays),
	)
}

// retireSlip: how many letters a typed verb may be off ("deleet" is two letters from "delete"; short words must be exact).
func retireSlip(tok string) int {
	if len([]rune(tok)) >= 6 {
		return 2
	}
	return 1
}
