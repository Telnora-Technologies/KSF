package usecase

// Phrase rules for the Secretary (Secretariat) and the Store-keeper (Guardian). The rules are written against the
// tidied sentence (see spoken in routing.go). Order matters: the rules that guard against a dangerous misroute
// (taking stock back is not adding stock, assigning an action is not reassigning one) come first. A rule whose flow
// is not allowed for the speaker is skipped, so a Member or a Gideon never reaches the Secretariat or the Store here.

import "strings"

const (
	questionWords = `\b(who|what|which|how many|how much|where|when|why|is there|are there|any)\b`
	storeWords    = `items?|store|stock|supplies|equipment|gear|stuff|things`
)

func notAdminActor(c *phraseCtx) bool { return !isAdmin(c.actor) }

// itemIn is HasItem that also understands "torches" for "torch" (the older matcher only adds or drops an s).
func itemIn(c *phraseCtx) bool {
	if c.HasItem() {
		return true
	}
	toks := make([]string, len(c.toks))
	for i, t := range c.toks {
		toks[i] = t
		for _, suf := range []string{"ches", "shes", "sses", "xes"} {
			if strings.HasSuffix(t, suf) {
				toks[i] = strings.TrimSuffix(t, "es")
			}
		}
	}
	_, ok := findItemIn(activeItems(c.db), toks)
	return ok
}

func mentionsStore(c *phraseCtx) bool {
	if itemIn(c) {
		return true
	}
	for _, t := range c.toks {
		switch t {
		case "items", "item", "store", "stock", "supplies", "equipment", "gear", "stuff", "things", "everything":
			return true
		}
	}
	return false
}

func init() {
	addPhraseRules(
		// ---------------------------------------------------------------- store: dangerous ones first
		// "remind people to return equipment" is a reminder, not a return
		rule(`\b(remind|chase|nag|nudge|follow up)\b.*\b(return|bring back|equipment|gear|radios?|kit)\b`, "inv-chase").
			veto(`\b(notice|memo|circular|invite|invitation|reply|replied|read|meeting)\b`),
		// a whole operation hands its things back
		rule(`\b(take back|collect|bring back|get back|pick up|receive back|brought back)\b|\b(has|have|had) returned\b`, "inv-return-op").
			veto(questionWords+`|\b(issue|give|send|lost|missing|remind|chase|notice|letter|minutes)\b|\bstill\b|\bnot back\b`).
			needs(func(c *phraseCtx) bool { return c.HasNamedOperation() && !c.HasPerson() && mentionsStore(c) }),
		// getting something back from a person is a return, never new stock
		rule(`\bcollect\b.*\bfrom\b|\b(receive|get|take) .*\bback\b.*\bfrom\b|\bback from\b`, "inv-return").
			veto(questionWords+`|\bhow\b`).
			needs(func(c *phraseCtx) bool { return c.HasPerson() && !c.HasNamedOperation() && mentionsStore(c) }),
		// a kit is handed out as a kit
		rule(`\b(issue|give|send|hand|hand out|give out)\b.*\bkit\b`, "inv-kit-issue").
			veto(`\b(create|make|new|save|build)\b|`+questionWords),
		// "equipment for Ops Rising" is a question about readiness, never a loss
		rule(`^(the )?(equipment|gear|kit|stuff|items) (for|of)\b`, "inv-readiness").
			veto(`\b(lost|missing|give|issue)\b`).
			needs(func(c *phraseCtx) bool { return c.HasNamedOperation() }),

		// ---------------------------------------------------------------- secretariat: actions
		rule(`\b(must|has to|have to|should|cannot|cant|can not|needs to) wait (for|till|until)\b|\bdepends on\b|\bblocked by\b|\bcannot start until\b`, "sec-block").
			veto(`\bmeeting\b.*\bwait\b`),
		rule(`^assign (an |the )?(action|task|job)\b`, "sec-add-action").veto(`\b(reassign|from|move)\b`),
		rule(`\b(give|assign|hand)\b.*\b(a job|job|work|a task|an action)\b|\bmake\b.*\bresponsible\b|\bput\b.*\bin charge of\b`, "sec-add-action").
			veto(`\b(reassign|move|transfer|from|finished|done|withdraw|drop|cancel)\b|`+questionWords).
			needs(func(c *phraseCtx) bool { return c.HasPerson() }),

		// who is behind / what never finishes
		rule(`\b(lagging|dragging|overdue)\b|\bnever finish\b|\bnot done what\b|\bdragging their feet\b`, "sec-who-behind", "sec-open-actions").
			veto(`\b(letters?|incidents?|shifts?|payments?|invoices?|rent|meeting|library|books?)\b`).
			needs(func(c *phraseCtx) bool { return strings.Contains(" "+c.norm+" ", " who ") || strings.Contains(c.norm, "people") }),
		rule(`\boverdue\b|\bnever finish\b`, "sec-open-actions", "sec-who-behind").
			veto(`\b(letters?|incidents?|shifts?|payments?|invoices?|rent|meeting|library|books?)\b`),

		// ---------------------------------------------------------------- secretariat: notices
		// "remind those who have not read the notice" must beat chase-replies
		rule(`\b(remind|chase|nudge|follow up)\b.*\b(read|seen)\b.*\b(notice|memo|circular)\b`, "sec-remind-unread").
			veto(`\b(invite|invitation|reply|replied|everyone)\b`), // "remind everyone who hasnt read the notice" is pinned to chase-replies by intel_test.go
		rule(`\b(send|post|put up|pin|issue)\b (an? |the )?(new )?notice\b|^notice (for|to)\b`, "sec-send-notice").
			veto(`\b(read|who|reply|replied|unread|remind|chase)\b`),
		rule(`\b(notify|inform)\b`, "sec-send-notice").
			veto(`\b(who|read|incident|shift|late|absent)\b|`+questionWords).
			needs(func(c *phraseCtx) bool {
				return !c.HasPerson() || strings.Contains(c.norm, "team leads") || strings.Contains(c.norm, "everyone") || strings.Contains(c.norm, "all members")
			}),

		// ---------------------------------------------------------------- secretariat: letters, find, files
		rule(`\bletter book\b|\bletter register\b|\benter\b.*\bletter\b`, "sec-log-letter").
			veto(`\b(draft|write|compose|prepare|withdraw)\b|`+questionWords),
		rule(`\b(file|folder|dossier) (of|for|on)\b`, "sec-op-file").
			veto(`\b(file|save|put|add)\b (a|the|this|that) `).
			needs(func(c *phraseCtx) bool { return c.HasNamedOperation() }),
		rule(`\b(find|look up|lookup|search for|search|locate|where is|where are)\b.*\b(letters?|minutes|memo|document|circular|records?)\b`, "sec-find").
			veto(`\b(write|draft|prepare|log|register|withdraw|waiting|reply|replied|answered)\b`),

		// ---------------------------------------------------------------- secretariat: minutes, meetings, desk
		rule(`\b(write|prepare|draft|take|compose|type up|put together|make)\b.*\bminutes\b`, "sec-minutes").
			veto(`\b(withdraw|find|look up|search|where|show|read|what|decid|agreed|remind)\b`),
		rule(`\b(organise|organize|fix|arrange|plan|set up|schedule)\b (an? |the |new |another )*meeting\b`, "sec-plan-meeting").
			veto(`\b(cancel|call off|minutes|held|decid|last|brief|prepare|attend)\b`),
		rule(`\bmorning brief(ing)?\b`, "sec-brief"),
		rule(`\bmost important\b.*\b(today|thing)\b|\bmost important thing\b`, "sec-priorities", "sec-brief"),

		// ---------------------------------------------------------------- secretariat: roll call and attendance
		rule(`\b(take|remove|drop) \w+ (off|from) (the )?(roll|roll call|attendance|register)\b`, "sec2-roll-remove"),
		rule(`^\w+ (is|was) (late|absent|present|excused)$|\bput \w+ as (late|absent|present|excused)\b`, "sec-roll-mark").
			needs(func(c *phraseCtx) bool { return c.HasPerson() }),
		rule(`\bhow many (people )?(came|attended|were there|showed up|turned up)\b`, "sec-attendance-of"),
		rule(`^i (will|am going to|ll) (come|attend)\b|^i will be (there|coming|present|late|absent)\b`, "sec-reply"),

		// ---------------------------------------------------------------- store: take stock in
		rule(`\b(i|we) (bought|purchased)\b|\bnew (delivery|stock|supply)\b|\bdelivery of\b`, "inv-add-stock").
			veto(`\b(when|where|what|why|how|did|will|is there|any)\b`),
		rule(`\b(put|keep|store|bring)\b.*\b\d+\b.*\bin(to)? the (store|stock)\b`, "inv-add-stock").
			veto(`\b(from|out|back)\b`).
			needs(func(c *phraseCtx) bool { return itemIn(c) }),
		rule(`\b(register|add|create|record) (a )?new item\b`, "inv-add-stock").veto(`\b(edit|change|update)\b`),
		rule(`^add (\d+|an?) [a-z ]+$`, "inv-add-stock").
			veto(`\b(to|for|from|in|into|as|on)\b`).
			needs(func(c *phraseCtx) bool { return itemIn(c) && !c.HasPerson() }),

		// ---------------------------------------------------------------- store: hand out
		rule(`\b(give|send|hand|supply|issue)\b.*\bto\b`, "inv-issue-op").
			veto(questionWords+`|\b(back|from|return|returned|lost|missing|kit|remind|chase)\b`).
			needs(func(c *phraseCtx) bool { return itemIn(c) && c.HasNamedOperation() && !c.HasPerson() }),
		rule(`\b(give|hand|lend|get me|should collect|should take|should carry|send)\b`, "inv-issue").
			veto(questionWords+`|\b(back|from|return|returned|lost|missing|kit|remind|chase|notice|action|task)\b`).
			needs(func(c *phraseCtx) bool { return itemIn(c) && c.HasPerson() && !c.HasNamedOperation() }),

		// ---------------------------------------------------------------- store: lost, spoilt
		rule(`\b(go|goes|going) missing\b|\bmissing often\b|\bkeeps? (going )?missing\b`, "inv-patterns"),
		rule(`\b(lost|lose|loses|losing|missing|misplaced|stolen|cannot find|cant find)\b`, "inv-lost").
			veto(questionWords+`|\bnot back\b|\b(often|always|keeps?|patterns?)\b`).
			needs(func(c *phraseCtx) bool { return itemIn(c) }),
		rule(`\b(condemn|condemned|spoilt|spoiled|rotten|beyond repair)\b|\bremove\b.*\bfrom (the )?stock\b`, "inv-writeoff").
			veto(questionWords).
			needs(func(c *phraseCtx) bool { return itemIn(c) }),

		// ---------------------------------------------------------------- store: how much, how long, ready
		rule(`\bwhat needs?\b.*\battention\b.*\b(store|stock)\b|\b(store|stock)\b.*\bneeds? (my )?attention\b`, "inv-low"),
		rule(`\b(almost|nearly) (finished|finish|done|out|empty)\b|\brunning (out|short)\b|\bis finishing\b`, "inv-low").
			veto(`\b(task|tasks|action|actions|job|work|letter|minutes)\b`).
			needs(mentionsStore),
		rule(`\bwhat (should|must|do) (i|we) (buy|order|restock|purchase)\b|\bwhat to (buy|order|restock)\b|\bneed to (buy|restock|order)\b`, "inv-low", "inv-forecast"),
		rule(`\bwhat (remain|remains|is left|left)\b|\bhow much (remain|remains|is left|left)\b`, "inv-stock", "inv-low").
			needs(mentionsStore),
		rule(`\bbalance\b`, "inv-stock").
			veto(`\b(bank|account|money|fund|funds|payment|salary)\b`).
			needs(func(c *phraseCtx) bool { return itemIn(c) }),
		rule(`\bdo we still have\b|\bdo we have (any )?\w+$`, "inv-stock").
			veto(`\b(enough|for|a|an|meeting|letter)\b `).
			needs(func(c *phraseCtx) bool { return itemIn(c) }),
		rule(`\b(will|would)\b.*\b(last|be enough)\b|\bhow long (will|would)\b.*\blast\b`, "inv-forecast").
			veto(`\b(meeting|service|rain|event)\b|`+`\b(who|which)\b`).
			needs(mentionsStore),
		rule(`\b(is|are)\b.*\bready\b`, "inv-readiness").
			veto(`\b(meeting|team|people|he|she|they|minutes|letter)\b`).
			needs(func(c *phraseCtx) bool { return notAdminActor(c) && c.HasNamedOperation() }),

		// ---------------------------------------------------------------- store: where, who has, history, still out
		rule(`\bwhere (is|be|are)\b`, "inv-where").
			veto(`\b(letter|minutes|meeting|operation|notice|memo|file)\b`).
			needs(func(c *phraseCtx) bool { return itemIn(c) && !c.HasPerson() }),
		rule(`\bwho (is )?(holding|carrying|using|took|collected|borrowed|has taken|got)\b`, "inv-who-has").
			needs(func(c *phraseCtx) bool { return itemIn(c) }),
		rule(`\bwho still (has|have|holds)\b`, "inv-who-has", "inv-chase").
			needs(mentionsStore),
		rule(`\bwhat does \w+ have\b|\bwhat \w+ has\b|\bshow me what \w+ has\b`, "inv-who-has").
			veto(`\b(task|tasks|action|actions|work|job|jobs|today|decided)\b`).
			needs(func(c *phraseCtx) bool { return notAdminActor(c) && c.HasPerson() }),
		rule(`\bwhat happened to\b|\bmovements? of\b`, "inv-history").
			needs(func(c *phraseCtx) bool { return itemIn(c) }),
		rule(`\b(still out|not yet back|yet to come back)\b|\bnot back\b`, "inv-collect-status", "inv-chase").
			veto(`\b(chase|remind|nag|follow up|send|notice)\b`).
			needs(func(c *phraseCtx) bool { return c.HasNamedOperation() && mentionsStore(c) || c.HasNamedOperation() && strings.Contains(c.norm, "still out") }),
		rule(`\b(are|is) not back\b|\b(has|have)nt come back\b|\bnot yet back\b|\bnot returned\b`, "inv-who-has", "inv-collect-status", "inv-chase").
			veto(`\b(chase|remind|nag|follow up|send|notice|who|which)\b`).
			needs(mentionsStore),

		// ---------------------------------------------------------------- store: requests, needs
		rule(`^(any|are there any|do we have any|show( me)?( the)?) (new |open )?requests?$`, "inv2-requests"),
		rule(`\bneeds? \d+\b`, "inv-need-rule").
			veto(`\b(who|what|which|how|if|when|why)\b`).
			needs(func(c *phraseCtx) bool { return c.HasNamedOperation() && itemIn(c) && !c.HasPerson() }),
		rule(`\bset (how much|how many|what)\b.*\bneeds?\b|\bset the (need|requirement)`, "inv-need-rule").
			needs(func(c *phraseCtx) bool { return c.HasNamedOperation() }),
	)
}
