package usecase

// Phrase-routing rules and the sentence reader for renaming a store item: "rename the vests to high visibility vests",
// "call radio 14 handset 14", "change the name of the torch to head torch". These win over the older routers (which
// would take "radio 14" for a question about where it is). A sentence only counts when it names a real item AND gives a
// new name, so "call Kemi", "call the vests back" or "where is radio 14" go where they always went.

import (
	"regexp"
	"strings"

	invModel "github.com/ksf-service/pkg/inventory/model"
	"gorm.io/gorm"
)

var (
	renameToRe   = regexp.MustCompile(`(?i)\brename\s+(?:the\s+|a\s+|an\s+|our\s+|my\s+)?(.+?)\s+(?:to|into|as)\s+(.+)$`)
	renameNameRe = regexp.MustCompile(`(?i)\b(?:change|edit|update|set|amend)\s+(?:the\s+)?name\s+(?:of|for)\s+(?:the\s+|a\s+|an\s+|our\s+|my\s+)?(.+?)\s+(?:to|into|as)\s+(.+)$`)
	renameCallRe = regexp.MustCompile(`(?i)\b(?:rename|call|name|relabel|label)\s+(?:the\s+|a\s+|an\s+|our\s+|my\s+)?(.+)$`)
	renameTrail  = regexp.MustCompile(`(?i)[\s.!?]*(?:\s+please|\s+abeg|\s+now)?[\s.!?]*$`)
)

// itemPhrase resolves words that should be exactly one item (a code like "radio 14", or a name like "vests"). It returns
// the item's code only when one item is meant.
func itemPhrase(db *gorm.DB, items []invModel.Item, words []string) (string, bool) {
	toks := strings.Fields(normalise(strings.Join(words, " ")))
	if len(toks) == 0 {
		return "", false
	}
	m, ok := findItemIn(items, toks)
	if !ok || m.Start != 0 || m.Len != len(toks) {
		return "", false
	}
	it, err := scResolveItem(db, m.Label)
	if err != nil {
		return "", false
	}
	return it.Code, true
}

// splitRename reads a rename sentence: the code of the item and the new name (with the person's own letters).
func splitRename(db *gorm.DB, text string) (code, newName string, ok bool) {
	t := strings.TrimSpace(text)
	items := activeItems(db)
	if len(items) == 0 {
		return "", "", false
	}
	clean := func(s string) string {
		s = renameTrail.ReplaceAllString(s, "")
		s = strings.Trim(strings.TrimSpace(s), "\"'“”‘’")
		return strings.Join(strings.Fields(s), " ")
	}
	for _, re := range []*regexp.Regexp{renameNameRe, renameToRe} {
		if m := re.FindStringSubmatch(t); m != nil {
			if c, found := itemPhrase(db, items, strings.Fields(m[1])); found {
				if nn := clean(m[2]); nn != "" {
					return c, nn, true
				}
			}
		}
	}
	m := renameCallRe.FindStringSubmatch(t)
	if m == nil {
		return "", "", false
	}
	words := strings.Fields(clean(m[1]))
	// "call radio 14 handset 14": a code that is typed first wins, then the longest name
	best, bestK, bestIsCode := "", 0, false
	for k := 1; k < len(words); k++ {
		c, found := itemPhrase(db, items, words[:k])
		if !found {
			continue
		}
		isCode := strings.EqualFold(c, strings.Join(words[:k], " "))
		if bestK == 0 || (isCode && !bestIsCode) || (isCode == bestIsCode && k > bestK) {
			best, bestK, bestIsCode = c, k, isCode
		}
	}
	if bestK == 0 {
		return "", "", false
	}
	nn := strings.TrimSpace(strings.Join(words[bestK:], " "))
	nn = strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(nn, "to "), "as "))
	if nn == "" {
		return "", "", false
	}
	return best, nn, true
}

func init() {
	addPhraseRules(
		rule(`\b(rename|call|name|relabel|label|change the name of|edit the name of|update the name of|set the name of|amend the name of)\b`, "inv2-edit-item").
			veto(`\b(person|people|user|users|team|teams|roster|zone|venue|gideon|operation|operations|incident|password|pin|account)\b`).
			needs(func(c *phraseCtx) bool { _, _, ok := splitRename(c.db, c.norm); return ok }),
	)
}
