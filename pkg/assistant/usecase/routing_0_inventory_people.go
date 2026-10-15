package usecase

// Phrase-routing rules for the Hand-out desk by sentence (see sliceJ_handout.go): "kemi collected 2 radios and a
// vest", "give radio 14 and radio 15 to john", "mark kemi's radios returned", "kemi returned everything", "what is
// kemi holding". A rule only fires when the sentence names ONE person and real store items, so "issue 2 radios to
// Kemi and 2 torches to Tom" (two people) and "take back everything from Ops Rising" (an operation) go where they
// always went. Every rule is for a flow only the Guardian and the Admin may use: for anyone else nothing starts.

import (
	"github.com/ksf-service/pkg/assistant/model"
	"regexp"
	"strings"
)

var (
	peopleHoldsVeto = `\b(done|doing|task|tasks|action|actions|work|job|jobs|today|decided|said|sent|submitted|reported|incident|incidents|shift|shifts|attendance|checked|assigned|role|roles|team|permission|access|password|ordered|collecting)\b`
	peopleMoveVeto  = questionWords + `|\b(lost|missing|kit|remind|chase|notice|letter|stock|add|restock|ask|request|need|ordered)\b|\bto\b.*\bto\b`
	everythingWord  = regexp.MustCompile(`\b(everything|evrything|everythin|every thing|all)\b`)
)

// onePersonOnly: the sentence is about one person (a typo that leaves one candidate still counts), not an operation.
// Two or more people who share the first name that was said ("Kemi" when there are two Kemis) still count as ONE
// person who has to be chosen: the flow asks "Which Kemi?". Two different names ("Kemi and Tom") do not.
func onePersonOnly(c *phraseCtx) bool {
	return c.HasPerson() && (c.personOpts <= 1 || sharedFirstName(c.personHints) != "") && !c.HasNamedOperation()
}

// sharedFirstName: when every candidate has the same first name it returns that name ("Kemi"), else "".
func sharedFirstName(hints []model.Option) string {
	name := ""
	for _, h := range hints {
		f := strings.Fields(h.Label)
		if len(f) == 0 {
			return ""
		}
		if name != "" && !strings.EqualFold(name, f[0]) {
			return ""
		}
		name = f[0]
	}
	if len(hints) < 2 {
		return ""
	}
	return name
}

func distinctItemCount(c *phraseCtx) int {
	return len(itemsInSentence(activeItems(c.db), c.toks))
}

// personAsked: "what is Kemi holding" names a person and no item.
func personAsked(c *phraseCtx) bool {
	return c.HasPerson() && !itemIn(c) && !c.HasNamedOperation()
}

func init() {
	addPhraseRules(
		// ---- what is a person holding
		rule(`\bwhat\b.*\b(holding|holdin|carrying|carryin|carry|carries|holds|hold|collected|borrowed|taken)\b`, "inv-who-has").
			veto(peopleHoldsVeto).needs(personAsked),
		rule(`\bwhat (equipment|things|items|gear|stuff|kit|supplies)\b.*\b(has|have|does|is|did|with|hold)\b`, "inv-who-has").
			veto(peopleHoldsVeto).needs(personAsked),
		rule(`\bwhat does \w+ (have|hold)\b|\bwhat \w+ (has|have)\b|\bshow me what \w+ has\b`, "inv-who-has").
			veto(peopleHoldsVeto).needs(personAsked),
		rule(`\b(list|show|see)\b.*\b(equipment|gear|things|items|stuff)\b`, "inv-who-has").
			veto(peopleHoldsVeto + `|\b(requests?|kits?)\b`).needs(personAsked),

		// ---- several things handed to one person in one go
		rule(`\b(collected|collect|collects|took|take|takes|taken|picked up|pick up|borrowed|borrow|get|got|gets|gave|give|gives|giving|hand|handed|lend|lent|issue|issued|supply|supplied)\b`, "inv2-handout").
			veto(peopleMoveVeto+`|\b(back|return|returned|from|received)\b`).
			needs(func(c *phraseCtx) bool { return onePersonOnly(c) && distinctItemCount(c) >= 2 }),
		// one thing, said as "Kemi collected a radio": the single-item hand-out already does it
		rule(`\b(collected|took|borrowed|picked up)\b`, "inv-issue").
			veto(peopleMoveVeto+`|\b(back|return|returned|from|received)\b`).
			needs(func(c *phraseCtx) bool { return onePersonOnly(c) && distinctItemCount(c) == 1 }),

		// ---- several things (or everything) coming back from one person
		rule(`\b(returned|return|brought back|bring back|gave back|give back|handed back|hand back|took back|take back|got back|get back|collect back|collected back)\b|\bmark\b.*\b(returned|back)\b`, "inv2-takeback").
			veto(peopleMoveVeto+`|\b(issue|not|nt)\b`).
			needs(func(c *phraseCtx) bool {
				return onePersonOnly(c) && (distinctItemCount(c) >= 2 || (everythingWord.MatchString(c.norm) && !strings.Contains(c.norm, "all the way")))
			}),
		// one thing: "mark Kemi's radios returned"
		rule(`\bmark\b.*\b(returned|back)\b`, "inv-return").
			veto(peopleMoveVeto + `|\b(issue|not|nt)\b`).
			needs(func(c *phraseCtx) bool { return onePersonOnly(c) && distinctItemCount(c) == 1 }),
	)
}

// whichPersonLine is what the Assistant says above the buttons of several people it found: "Which Kemi? Tap the
// right one:" when they share the first name that was said, else the general line.
func whichPersonLine(hints []model.Option) string {
	if n := sharedFirstName(hints); n != "" {
		return "Which " + n + "? Tap the right one:"
	}
	return "I found these people. Tap the right one:"
}
