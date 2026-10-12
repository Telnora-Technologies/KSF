package usecase

// Search the way people talk: "something to light the venue" finds torches and generators, "things for crowd
// control" finds barriers and whistles. Rules only (no AI): the words of the item (name, code, category and
// the tags the Guardian adds), plus a built-in list of everyday phrases that point at kinds of item, and a
// forgiving match for typos.

import (
	"sort"
	"strings"
	"unicode"

	"github.com/ksf-service/pkg/inventory/model"
)

// phrases: a word or phrase people use -> words that appear in item names, categories or tags.
var phrases = map[string][]string{
	"light":         {"torch", "lamp", "floodlight", "generator", "lighting", "flashlight"},
	"lights":        {"torch", "lamp", "floodlight", "generator", "lighting", "flashlight"},
	"dark":          {"torch", "lamp", "floodlight", "generator", "lighting"},
	"night":         {"torch", "lamp", "floodlight", "generator", "lighting"},
	"power":         {"generator", "extension", "battery", "charger"},
	"electricity":   {"generator", "extension", "battery", "charger"},
	"talk":          {"radio", "walkie", "headset", "megaphone", "communication"},
	"communication": {"radio", "walkie", "headset", "megaphone", "phone"},
	"call":          {"radio", "walkie", "headset", "phone"},
	"shout":         {"megaphone", "loudhailer", "whistle"},
	"loud":          {"megaphone", "loudhailer", "whistle"},
	"crowd":         {"barrier", "barricade", "cone", "rope", "whistle", "baton", "crowd control"},
	"crowd control": {"barrier", "barricade", "cone", "rope", "whistle", "baton", "crowd control"},
	"block":         {"barrier", "barricade", "cone", "rope"},
	"wear":          {"vest", "uniform", "jacket", "cap", "boot", "raincoat", "shirt", "belt", "clothing"},
	"clothes":       {"vest", "uniform", "jacket", "cap", "boot", "raincoat", "shirt", "belt", "clothing"},
	"rain":          {"raincoat", "tent", "canopy", "tarp", "jacket"},
	"shade":         {"tent", "canopy", "tarp", "shelter"},
	"sit":           {"chair", "table", "tent", "shelter"},
	"injury":        {"first aid", "stretcher", "bandage", "medical"},
	"hurt":          {"first aid", "stretcher", "bandage", "medical"},
	"medical":       {"first aid", "stretcher", "bandage", "medical"},
	"identify":      {"badge", "lanyard", "tag", "pass", "card", "identification"},
	"id":            {"badge", "lanyard", "tag", "pass", "card", "identification"},
	"drive":         {"vehicle", "car", "bus", "motorbike", "bike", "vehicles"},
	"transport":     {"vehicle", "car", "bus", "motorbike", "bike", "vehicles"},
}

func words(s string) []string {
	var out []string
	var b strings.Builder
	flush := func() {
		if b.Len() > 0 {
			out = append(out, b.String())
			b.Reset()
		}
	}
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		} else {
			flush()
		}
	}
	flush()
	return out
}

var stopWords = map[string]bool{"a": true, "an": true, "the": true, "some": true, "something": true, "things": true, "thing": true, "for": true,
	"to": true, "of": true, "we": true, "need": true, "want": true, "find": true, "any": true, "do": true, "you": true, "have": true, "i": true,
	"show": true, "me": true, "with": true, "that": true, "can": true, "use": true, "get": true, "items": true, "item": true, "what": true, "is": true, "there": true, "on": true, "in": true, "venue": true}

func lev(a, b string) int {
	ra, rb := []rune(a), []rune(b)
	prev := make([]int, len(rb)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(ra); i++ {
		cur := make([]int, len(rb)+1)
		cur[0] = i
		for j := 1; j <= len(rb); j++ {
			cost := 1
			if ra[i-1] == rb[j-1] {
				cost = 0
			}
			cur[j] = min3(prev[j]+1, cur[j-1]+1, prev[j-1]+cost)
		}
		prev = cur
	}
	return prev[len(rb)]
}

func min3(a, b, c int) int {
	m := a
	if b < m {
		m = b
	}
	if c < m {
		m = c
	}
	return m
}

// sameWord: equal, or a plural, or a one-letter typo of a word of 5 or more letters.
func sameWord(a, b string) bool {
	if a == b || a+"s" == b || a == b+"s" {
		return true
	}
	// a one-letter typo of a word of 4 or more letters (the first letter must match, so "vest" is not "rest")
	ra, rb := []rune(a), []rune(b)
	if len(ra) >= 4 && len(rb) >= 4 && ra[0] == rb[0] {
		return lev(a, b) <= 1
	}
	return false
}

// itemWords is every searchable word of an item.
func itemWords(it model.Item) []string {
	var w []string
	w = append(w, words(it.Name)...)
	w = append(w, words(it.Code)...)
	w = append(w, words(it.Category)...)
	w = append(w, words(it.Tags)...)
	return w
}

func filterBySearch(items []model.Item, text string) []model.Item {
	scored := searchScores(items, text)
	out := make([]model.Item, 0, len(scored))
	for _, s := range scored {
		out = append(out, s.item)
	}
	return out
}

type scoredItem struct {
	item  model.Item
	score int
}

func searchScores(items []model.Item, text string) []scoredItem {
	raw := words(text)
	var terms []string
	for _, t := range raw {
		if !stopWords[t] {
			terms = append(terms, t)
		}
	}
	if len(terms) == 0 {
		out := make([]scoredItem, 0, len(items))
		for _, it := range items {
			out = append(out, scoredItem{it, 1})
		}
		return out
	}
	// whole phrase first ("crowd control"), then single words
	expanded := map[string]bool{}
	joined := strings.Join(terms, " ")
	for p, targets := range phrases {
		if strings.Contains(p, " ") && strings.Contains(joined, p) {
			for _, t := range targets {
				expanded[t] = true
			}
		}
	}
	for _, t := range terms {
		if targets, ok := phrases[t]; ok {
			for _, x := range targets {
				expanded[x] = true
			}
		}
	}
	var out []scoredItem
	for _, it := range items {
		iw := itemWords(it)
		haystack := strings.ToLower(it.Name + " " + it.Code + " " + it.Category + " " + it.Tags)
		score := 0
		for _, t := range terms {
			for _, w := range iw {
				if sameWord(t, w) {
					score += 5
					break
				}
			}
			if strings.Contains(haystack, t) && len(t) >= 3 {
				score += 2
			}
		}
		for x := range expanded {
			if strings.Contains(haystack, x) {
				score += 3
			}
		}
		if score > 0 {
			out = append(out, scoredItem{it, score})
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].score > out[j].score })
	return out
}
