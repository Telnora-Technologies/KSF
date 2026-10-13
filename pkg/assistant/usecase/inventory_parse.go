package usecase

// Reading inventory sentences: "issue 10 vests to Mia", "Mia returned 3 vests", "radio 14 to Ops Rising Sun",
// "where is radio 14", "how many vests are left". The Guardian types freely; this finds the thing and the
// number in the sentence (typos and plurals forgiven) and the flow it belongs to. No AI: rules over the real
// list of items.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	invModel "github.com/ksf-service/pkg/inventory/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

var numberWords = map[string]int{"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
	"eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40,
	"fifty": 50, "sixty": 60, "hundred": 100}

func tokenNumber(tok string) (int, bool) {
	if n, err := strconv.Atoi(tok); err == nil && n >= 0 {
		return n, true
	}
	n, ok := numberWords[tok]
	return n, ok
}

type invMatch struct {
	Label string // what to put in the "item" answer: a code like "Radio 14" or a name like "Vest"
	Name  string
	Kind  string
	Code  bool // a specific numbered item
	Start int  // token index where it was found
	Len   int
}

func activeItems(db *gorm.DB) []invModel.Item {
	var items []invModel.Item
	if db.Migrator().HasTable("inventory_items") {
		db.Where("active = ?", true).Find(&items)
	}
	return items
}

func invSame(a, b string) bool {
	if a == b || a+"s" == b || a == b+"s" || a+"es" == b || a == b+"es" { // radio/radios, torch/torches
		return true
	}
	ra, rb := []rune(a), []rune(b)
	return len(ra) >= 4 && len(rb) >= 4 && ra[0] == rb[0] && levenshtein(a, b) <= 1
}

// findItemIn looks for a thing of the store in the tokens: a numbered code first ("radio 14"), then a name.
func findItemIn(items []invModel.Item, toks []string) (invMatch, bool) {
	best := invMatch{Start: -1}
	for i := 0; i < len(toks); i++ {
		for n := 3; n >= 1; n-- {
			if i+n > len(toks) {
				continue
			}
			phrase := strings.Join(toks[i:i+n], " ")
			for _, it := range items {
				code := strings.ToLower(it.Code)
				name := strings.ToLower(it.Name)
				switch {
				case it.Kind == invModel.KindTracked && phrase == code:
					if best.Start < 0 || !best.Code || n > best.Len {
						best = invMatch{Label: it.Code, Name: it.Name, Kind: it.Kind, Code: true, Start: i, Len: n}
					}
				case n == len(strings.Fields(name)) && invSameWords(phrase, name):
					if best.Start < 0 || (!best.Code && n > best.Len) {
						best = invMatch{Label: it.Name, Name: it.Name, Kind: it.Kind, Start: i, Len: n}
					}
				}
			}
		}
	}
	return best, best.Start >= 0
}

func invSameWords(phrase, name string) bool {
	a, b := strings.Fields(phrase), strings.Fields(name)
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !invSame(a[i], b[i]) {
			return false
		}
	}
	return true
}

// quantityNear finds the number the sentence gives: the one just before the thing, else the first one that is
// not part of the thing's own code.
func quantityNear(toks []string, m invMatch) int {
	if m.Start > 0 {
		if n, ok := tokenNumber(toks[m.Start-1]); ok && n > 0 {
			return n
		}
	}
	for i, t := range toks {
		if i >= m.Start && i < m.Start+m.Len {
			continue
		}
		if n, ok := tokenNumber(t); ok && n > 0 && t != "a" && t != "an" {
			return n
		}
	}
	return 0
}

// itemAndQuantity is the Pre step of the item flows.
func itemAndQuantity(db *gorm.DB, text string, f fields) []string {
	toks := strings.Fields(normalise(text))
	m, ok := findItemIn(activeItems(db), toks)
	if !ok {
		return nil
	}
	f["item"] = m.Label
	var said []string
	if m.Code {
		f["quantity"] = "1"
		said = append(said, "Item: "+m.Label)
	} else {
		if q := quantityNear(toks, m); q > 0 {
			f["quantity"] = strconv.Itoa(q)
			said = append(said, fmt.Sprintf("Item: %d %s", q, m.Name))
		} else {
			said = append(said, "Item: "+m.Name)
		}
	}
	return []string{"I understood: " + strings.Join(said, "; ") + "."}
}

var addStop = map[string]bool{"to": true, "in": true, "at": true, "into": true, "for": true, "from": true, "the": true, "store": true,
	"stock": true, "please": true, "new": true, "more": true, "of": true}

// newThingFrom reads "add 50 vests" / "received 20 torches" for something the store does not have yet: the
// number, and the name made singular ("Vest").
func newThingFrom(text string) (int, string) {
	toks := strings.Fields(normalise(text))
	for i, t := range toks {
		n, ok := tokenNumber(t)
		if !ok || n < 1 || i+1 >= len(toks) {
			continue
		}
		var words []string
		for _, w := range toks[i+1:] {
			if addStop[w] {
				break
			}
			words = append(words, w)
			if len(words) == 3 {
				break
			}
		}
		if len(words) == 0 {
			continue
		}
		last := words[len(words)-1]
		if len(last) > 3 && strings.HasSuffix(last, "s") && !strings.HasSuffix(last, "ss") {
			words[len(words)-1] = strings.TrimSuffix(last, "s")
		}
		name := strings.Join(words, " ")
		return n, strings.ToUpper(name[:1]) + name[1:]
	}
	return 0, ""
}

// ---------------------------------------------------------------- picking the flow

var invAsk = regexp.MustCompile(`\b(how many|how much|do we have|left|in stock|in the store|stock of|are there)\b`)
var invWhere = regexp.MustCompile(`\b(where is|where are|wheres|where s|locate|find)\b`)
var invWho = regexp.MustCompile(`\b(who has|who have|who holds|who took|who is holding|who got|who borrowed)\b`)
var invForecast = regexp.MustCompile(`\b(run out|will it last|how long will|forecast|enough for|going to last)\b`)
var invHistory = regexp.MustCompile(`\b(history of|history for|who had|moves of)\b`)
var invAdd = regexp.MustCompile(`\b(add|received|receive|restock|delivered|we got|new stock)\b`)
var invNotStock = regexp.MustCompile(`\b(roster|user|users|team|teams|operation|operations|zone|person|people|gideon|officer|incident|password|account|pin|venue)\b`)
var invFindWords = regexp.MustCompile(`\b(something to|something for|things for|anything for|what can we use|what do we have for)\b`)

// inventoryFirst decides, for the Guardian and the Admin, whether a sentence is about the store and which
// flow it belongs to. It runs before the general matching so "where is radio 14" is not taken for "where is a
// person" and "how many vests" is not taken for "how many people".
func inventoryFirst(db *gorm.DB, actor userModel.Users, text string) *flowDef {
	if !invUsecase.IsGuardian(actor) {
		return nil
	}
	n := normalise(text)
	toks := strings.Fields(n)
	items := activeItems(db)
	_, hasItem := findItemIn(items, toks)
	pick := func(id string) *flowDef { return findFlow(id) }
	// "add 50 vests", "received 20 torches": adding stock (a number and no word of another kind of action)
	if invAdd.MatchString(n) && !invNotStock.MatchString(n) {
		for _, t := range toks {
			if q, ok := tokenNumber(t); ok && q > 0 && t != "a" && t != "an" {
				return pick("inv-add-stock")
			}
		}
	}
	switch {
	case invFindWords.MatchString(n):
		return pick("inv-stock")
	case hasItem && invHistory.MatchString(n):
		return pick("inv-history")
	case hasItem && invForecast.MatchString(n):
		return pick("inv-forecast")
	case hasItem && invWho.MatchString(n):
		return pick("inv-who-has")
	case hasItem && invWhere.MatchString(n):
		return pick("inv-where")
	case hasItem && invAsk.MatchString(n):
		return pick("inv-stock")
	}
	return nil
}

// stripFor removes the question words so what is left is the thing asked about ("how many vests are left").
func thingAsked(db *gorm.DB, text string) string {
	toks := strings.Fields(normalise(text))
	if m, ok := findItemIn(activeItems(db), toks); ok {
		return m.Label
	}
	return ""
}
