package usecase

// Phrase-routing rules for the Finance Assistant (the Faithful Steward). Every rule here is for flows only the
// Finance holders may use, so for anybody else nothing starts (the wall in routing_0_finance_wall.go answers them).
// (Owner decision 2026-10-15: there is no money answer for anybody else any more; "my advance" is now plain money
// talk, which the wall refuses.)
//
// This file only names flow ids; it never touches the Finance books.

import (
	"regexp"
	"strings"
)

const (
	finQuestionStart = `^(how much|how many|what|whats|which|who|when|why|where|is|are|was|were|did|have|has|do|does|any|anything)\b`
	finHowTo         = `^(how do i|how can i|how to|how would i|how should i|how could i|show me how|teach me how|what are the steps|where do i|where can i|how does one)\b`
)

// marked amount in the sentence as typed: N15,000, 15k, 2m, "fifteen thousand naira"
func hasMarkedAmount(c *phraseCtx) bool {
	m, ok := findMoney(c.raw, false)
	return ok && m.Marked && m.Problem == ""
}

func hasAnyAmount(c *phraseCtx) bool {
	m, ok := findMoney(c.raw, false)
	return ok && m.Problem == ""
}

func holderAnd(conds ...func(c *phraseCtx) bool) func(c *phraseCtx) bool {
	return func(c *phraseCtx) bool {
		if !phraseHolder(c) {
			return false
		}
		for _, f := range conds {
			if !f(c) {
				return false
			}
		}
		return true
	}
}

func personAndReturn(c *phraseCtx) bool {
	return c.HasPerson() && regexp.MustCompile(`\b(returned|return|handed back|gave back|brought back|retired|retire|accounted|settled|spent)\b`).MatchString(c.norm)
}

func monthOrWords(c *phraseCtx) bool {
	return readPeriod(c.raw).OK || strings.Contains(c.norm, "month") || strings.Contains(c.norm, "books")
}

func init() {
	holder := holderAnd()
	addPhraseRules(
		// ---- how to do something: the Guide (its Finance topics) answers, not an action
		stopRule(finHowTo+`.*\b(pay|payment|payments|advance|advances|expense|budget|reverse|count|cash|income|receipt|receipts|allocation|ledger|close|month|money|retire|finance|warning|warnings|report|account|category|project|transfer|seat|steward|handover|hand over)\b`).needs(holder),

		// ---- the protected seat: two answers, two pointers to the Seat screen (the seat code is never taken in chat)
		rule(`\b(hand over|handover|hand off|step down|stepping down|give up|resign|resigning|vacate|surrender|release)\b.*\b(my |the )?(finance )?(seat|steward ?ship|stewardship)\b|\bleave (my |the )?(finance )?seat\b|\bhand over my seat\b|\bi (want|wish|would like|need) to (step down|resign|leave the seat|hand over)\b`, "fin-seat-handover").
			veto(finHowTo).needs(holder),
		rule(`\b(approve|approving|accept|agree to|confirm|sign off on|refuse|decline|reject)\b.*\b(the |a |that |this )?(seat )?(change|proposal|request)\b.*|\bapprove the change\b|\bapprove (the )?(new )?(holder|steward)\b|\bapprove (the )?seat\b`, "fin-seat-approve").
			veto(finHowTo+`|\b(budget|payment|advance|expense|receipt|leave|letter|incident|operation|equipment)\b`).needs(holderAnd(func(c *phraseCtx) bool {
			return regexp.MustCompile(`\b(seat|holder|steward|proposal|the change|that change|this change|my approval)\b`).MatchString(c.norm)
		})),
		rule(`\b(any|are there|is there|what|which|show|list|check|see|open|view)\b.*\bseat (changes?|requests?|proposals?|approvals?)\b|\bseat (changes?|requests?|proposals?) (waiting|pending|open)\b|\bproposals? (waiting|pending)\b|\bwaiting for my approval\b|\bany (changes?|proposals?) waiting\b|\bany seat changes\b`, "fin-seat-waiting").
			veto(finHowTo).needs(holder),
		rule(`\bwho (holds|has|is holding|have|are holding|sits on|is on|are on|is in|are in|occupies)\b.*\b(the |our )?(finance )?(seat|steward ?ship)\b|\bwho (holds|has|is holding) (the )?finance( role)?\b|\bwho (are|is) (the )?(finance )?(holders?|stewards?)\b|\bwho is the (finance )?steward\b|\bwho are the stewards\b|\bwho else (holds|has) (the )?(finance )?seat\b|\bwho holds the seat\b`, "fin-seat-who").
			veto(`\badvances?\b|`+finHowTo).needs(holder),

		// ---- reverse
		rule(`\b(reverse|reversal|void|revert)\b|\b(undo|cancel|take back)\b.*\b(payment|payments|expense|entry|income|transfer|advance|receipt|last one|last payment)\b`, "fin-reverse").
			veto(finQuestionStart+`|`+finHowTo).needs(holder),

		// ---- look-ups (questions), the specific before the general
		rule(`\b(what needs me|what do i need to do today|what should i do today|anything for me today|what.?s waiting for me|what is waiting for me|finance (summary|today)|steward summary|how are the books|anything in finance|what is on my plate)\b`, "fin-summary").needs(holder),
		rule(`\bwhat can i (ask|do|say) (about|with) (money|the books|finance)\b|\bfinance help\b|\bwhat can you do (with|about|for) (money|the books|finance)\b|\bhelp with (money|the books|finance)\b`, "fin-help").needs(holder),
		rule(`\b(church|koinonia)( global)? (allocation|release|money)\b.*\b(used|spent|left|remaining|how much|status|pace)\b|\bhow much of the (church )?(allocation|release)\b|\ballocation (used|usage|left|status|so far)\b`, "fin-allocation-used").
			veto(`\b(released|has arrived|arrived|received)\b`).needs(holder),
		rule(`\b(can|could) (we|i) afford\b|\bare we able to afford\b|\bdo we have enough (money |cash )?(for|to)\b|\bwill (the money|it) cover\b|\bcan we pay for\b|\bcan (we|i) pay\b|\bis (it|that) affordable\b`, "fin-afford").needs(holder),
		rule(`\bforecast\b|\bwill (the|our)\b.*\bbudget (last|run out|hold)\b|\bat this pace\b|\bwhen (will|does)\b.*\bbudget run out\b|\bbudget run out\b|\bruns? out of\b.*\bbudget\b|\bwill we run out\b`, "fin-forecast").needs(holder),
		rule(`\bbefore (closing|i close|we close|i can close)\b|\bwhat (must|do|should|can) i do before\b.*\bclos|\bclose (checklist|list)\b|\bready to close\b|\bcan (i|we) close\b|\bwhat is stopping me closing\b|\bcloseable\b`, "fin-before-close").needs(holder),
		rule(`\b(report|account|statement)\b.*\b(church|koinonia)\b|\b(church|koinonia)\b.*\b(report|account|statement)\b|\bgive me the report\b|\bfinance report\b|\bthe report for\b|\bprint the report\b|\bchurch report\b`, "fin-church-report").
			veto(finHowTo).needs(holder),
		rule(`\bwhy (did|have|has|is|was|do|does)\b.*\b(flag|flagged|warn|warned|warning|raise|raised|alert|alerted|red)\b|\bwhy (the )?(warning|flag|alert)\b|\bwhy flag\b|\bwhy did you (warn|flag)\b|\bexplain (the |that |this )?(warning|flag)\b|\bwhat does (the |that |this )?(warning|flag) mean\b|\bwhy is that a problem\b`, "fin-why").needs(holder),
		rule(`\b(any|show|list|see|open|what|my|check|read)\b.*\b(warnings?|flags?|alerts?)\b|\bwarnings\b|\bwhat did you flag\b|\bwhat.?s flagged\b|\bwhat have you flagged\b`, "fin-warnings").
			veto(`\b(understood|understand|noted|acknowledge|dismiss|fine|ok|okay|why|explain|run|rerun|refresh|re|turn|switch|set|change)\b|`+finHowTo).needs(holder),
		rule(`\bwho (holds|has|is holding|owes|have|are holding)\b.*\badvances?\b|\badvances? (held|outstanding|open|owed|list|holders)\b|\bwhat do we owe\b|\bwho owes (us|finance)\b|\bopen advances\b|\boutstanding advances\b|\b(list|show|see|view) (me )?(the |all |all the |open )?advances\b|\bunretired\b|\bwho (has not|hasnt|have not|havent) (retired|accounted)\b|\bwho is holding (money|cash)\b|\bwhat (is|are) \w+ (holding|owing)\b.*\badvances?\b|\badvances? (does|is) \w+ (hold|holding|owe)\b|\bwhat advance\b.*\b(hold|holding|has)\b`, "fin-held").
			veto(`\b(give|gave|issue|record|returned|spent)\b`).needs(holder),
		rule(`\bwhat (is|are) \w+ (holding|owing|carrying)\b|\bwhat does \w+ (hold|owe)\b`, "inv-who-has", "fin-held").
			veto(`\b(kit|items?|equipment|radios?|vests?|torch)\b`).needs(holderAnd(func(c *phraseCtx) bool { return c.HasPerson() && !c.HasItem() })),
		rule(`\bwhat (is|are|s)\b.*\b(overdue|late)\b|\bwhat.?s (overdue|late)\b|\boverdue (items|things|advances|receipts)\b|\bwhat is late\b|\banything overdue\b|\bany overdue\b|\bwhich advances are (late|overdue)\b|\bwho is late\b.*\badvance`, "fin-overdue").
			veto(`\b(actions?|tasks?|letters?|checks? in|check ins?|returns?|equipment|vests?|radios?)\b`).needs(holder),
		rule(`\breceipts?\b.*\b(missing|outstanding|chase|late|due|owed|pending|not brought|still)\b|\bmissing receipts?\b|\bwhich receipts\b|\bwho has not brought\b.*\breceipt|\bpayments? (with no|without|have no|has no|lack|lacking) (a |any )?receipts?\b|\breceipts? to chase\b`, "fin-receipts").needs(holder),
		rule(`\b(did|have) (we|i) (pay|paid)\b|\b(last|latest|recent|previous)( \d+)? payments?\b|\bpayments? (to|for|made to)\b.*\b(show|list|last)\b|\b(show|list) (me )?(all )?(the )?payments?\b|\bwhat did we pay\b|\bwhen did we (last )?pay\b|\bhow often (do|did) we pay\b|\bpayment history\b|\bwhat have we paid\b|\bwhen (was|did)\b.*\blast paid\b`, "fin-payments-to").
			veto(`\b(reverse|undo|void)\b`).needs(holder),
		rule(`\bhow (is|was|are|did)\b.*\b(looking|going|doing|do|go)\b|\bmonth (summary|so far|status)\b|\bsummary (of|for) (the )?month\b|\bhow (is|was) (the )?(month|october|november|december|january|february|march|april|may|june|july|august|september)\b|\bmonth in review\b`, "fin-month").
			veto(`\b(team|people|roster|operation|today|incident|incidents|checkin|check ins?)\b`).needs(holderAnd(monthOrWords)),
		rule(`\bhow much (came in|have we (received|raised|collected|got)|did we (receive|raise|collect|get))\b|\bhow much (money )?(came|has come) in\b|\btotal (income|raised|received)\b|\bincome (this|last|for|in)\b|\bwhat came in\b|\bhow much (did|have) we (earned|make|made)\b`, "fin-spent").needs(holder),
		rule(`\bhow much( money| cash)? (have|did|has|do|had) (we|i|you)( \w+)? (spent|spend|paid|pay)\b|\bhow much (was|is|has been) spent\b|\bwhat (has|have) been (spent|paid)\b|\bwhat (have|did) we spend\b|\btotal (spent|spending|expenses)\b|\b(spending|expenses?) (this|last|for|in|so far)\b|\bhow much (are|were) we spending\b|\bwhat.?s our spending\b|\bspend on\b.*\b(this|last) month\b`, "fin-spent").
			veto(`\b(left|remaining)\b`).needs(holder),
		rule(`\b(what|how much)\b.*\b(left|remaining|remains|is left)\b|\bbudget (left|remaining|status|check)\b|\bhow.?s the\b.*\bbudget\b|\bhow is the\b.*\bbudget\b|\bhow much (budget )?is left\b|\bwhat is left in\b|\bhow much of the\b.*\bbudget\b|\bbudgets?\b.*\b(left|remaining|used|status|this month)\b|\bshow (me )?(the )?budgets?\b|\bwhat.?s the budget\b|\bwhat is the budget\b`, "fin-budget-left").
			veto(`\b(set|change|raise|reduce|lower|increase|update|make)\b`).needs(holder),
		rule(`\b(how much|what)\b.*\b(do we have|have we got|we have|we hold|do we hold|is there|is left in|is in)\b|\bwhat.?s (our|the) (balance|cash)\b|\b(balance|balances)\b|\bwhat do we have\b|\bhow much (money |cash )?(we|do we|have we) (get|have|got)\b|\bhow much cash\b|\bcash balance\b|\bbank balance\b|\bhow much (is|do we have) in\b|\bhow much money\b|\bhow rich\b|\bwhat are we holding\b|\bhow much (are|is) (we|the department) (worth|holding)\b|\bshow (me )?(the )?(accounts|balances)\b`, "fin-balance").
			veto(`\b(spent|spend|owe|budget|allocation|advance|advances|cost|set|change)\b`).needs(holder),

		// ---- actions
		rule(`\b(i |we )?counted\b|\bcash count\b|\bcount (the |my |our )?(cash|money|petty cash|box|till)\b|\bcount of (the )?(cash|petty)\b|\b(petty )?cash count\b|\brecord (a |the )?count\b`, "fin-count").
			veto(finQuestionStart+`|`+finHowTo+`|\b(people|attendance|members|vests|radios|stock)\b`).needs(holder),
		rule(`\bclose\b.*\b(month|books|period|january|february|march|april|may|june|july|august|september|october|november|december)\b|\bclose (the |our )?(books|month)\b|\bmonth.?end close\b|\block (the )?(month|books)\b|\bclose (last|this) month\b`, "fin-close").
			veto(finQuestionStart+`|`+finHowTo+`|\b(operation|incident|case|meeting|ticket)\b`).needs(holder),
		rule(`\b(set|change|update|raise|increase|reduce|lower|cut|adjust|make|put|fix)\b.*\bbudget\b|\bnew budget\b|\bbudget (for|of|to)\b.*\d|\b(set|add) a budget\b`, "fin-budget").
			veto(finQuestionStart+`|`+finHowTo+`|\b(meeting|event)\b.*\b(a|an)\b budget`).needs(holder),
		rule(`\b(church|koinonia)\b.*\b(released|release|allocated|allocation|sent|gave|approved|promised|disbursed)\b|\ballocation\b.*\b(arrived|received|came|landed|released)\b|\brecord (the |an? )?(church )?allocation\b|\bnew allocation\b|\ballocation from (the )?church\b`, "fin-allocation").
			veto(finQuestionStart+`|`+finHowTo+`|\b(warning|warnings|flag|flagged|alert|understood)\b`).needs(holder),
		rule(`\b(add|create|new|open|start|set up|setup|make)\b.*\b(account|category|project|fund)\b`, "fin-setup").
			veto(finQuestionStart+`|`+finHowTo+`|\b(user|username|password|login|person|member|staff|officer|zone|team|roster|operation)\b`).
			needs(holderAnd(func(c *phraseCtx) bool {
				return regexp.MustCompile(`\b(called|named|bank|cash|petty|fund|category|project|income|spending)\b`).MatchString(c.norm)
			})),
		rule(`\b(understood|understand|noted|acknowledge|acknowledged|dismiss|fine|ok|okay)\b.*\b(warning|flag|alert)\b|\bmark\b.*\b(warning|flag|alert)\b|\b(warning|flag)\b.*\b(understood|fine|ok|okay|noted)\b|\bthat.?s fine\b.*\b(warning|flag)\b`, "fin-understood").
			veto(finQuestionStart+`|`+finHowTo).needs(holder),
		rule(`\brun (the |all |my )?(checks|warnings)\b|\bcheck the books\b|\brefresh (the |my )?warnings\b|\bre.?run (the )?checks\b|\brun the finance checks\b|\bcheck everything\b`, "fin-run").
			veto(finHowTo).needs(holder),
		rule(`\b(retire|retired|retires|retiring|retirement)\b|\b(account(ed)? for|settled|returned|handed back|gave back|brought back)\b.*\badvances?\b|\badvances?\b.*\b(retired|retire|returned|settled|accounted|spent|handed back|gave back|brought back)\b`, "fin-retire").
			veto(finQuestionStart+`|`+finHowTo+`|\b(my advance)\b|\b(give|gave|giving|issue|issued)\b.*\badvance`).needs(holder),
		rule(`\b(returned|return|handed back|gave back|brought back|refunded)\b`, "fin-retire").
			veto(finQuestionStart+`|`+finHowTo+`|\b(equipment|vests?|radios?|torch|kit|items?|badge|book|keys?)\b`).needs(holderAnd(personAndReturn, hasAnyAmount)),
		rule(`\b(spent|used)\b.*\b(all|everything|it all|the lot)\b|\b(returned|gave back|handed back|brought back)\b.*\b(everything|all|it all|the lot)\b|\bspent nothing\b|\bdid not spend\b|\bdidnt spend\b`, "fin-retire").
			veto(finQuestionStart+`|`+finHowTo).needs(holderAnd(personHoldsAdvance)),
		rule(`\b(spent|used)\b`, "fin-retire").
			veto(finQuestionStart+`|`+finHowTo).needs(holderAnd(hasAnyAmount, personHoldsAdvance)),
		rule(`\badvances?\b|\b(give|gave|giving)\b.*\b(float|imprest|to hold)\b|\bloan(ed)?\b.*\bto\b`, "fin-advance").
			veto(finQuestionStart+`|`+finHowTo+`|\b(my advance|advance notice|in advance|advance booking|advance the)\b`).needs(holder),
		rule(`\b(transfer|transferred|move|moved|shift|deposit|deposited|withdraw|withdrew|bank in|pay in|paid in|put)\b`, "fin-transfer").
			veto(finQuestionStart+`|`+finHowTo+`|\b(person|people|team|roster|zone|operation|kemi|user)\b`).
			needs(holderAnd(hasAnyAmount, func(c *phraseCtx) bool {
				return regexp.MustCompile(`\b(bank|cash|petty|account|fund|kitty|purse)\b`).MatchString(c.norm)
			})),
		rule(`\b(received|receive|receiving|got|collected|donation|donated|donate|donating|offering|offerings|tithe|tithes|contribution|contributions|came in|raised|brought in|sent us|gave us)\b|\brecord (some |a )?(money|income|donation|offering|gift)\b|\bmoney in\b|\bnew income\b`, "fin-income").
			veto(finQuestionStart+`|`+finHowTo+`|\b(paid|pay|spent|bought|advance)\b`).needs(holderAnd(hasAnyAmount)),
		rule(`\brecord (a |an |the )?(money in|income)\b|\bmoney in\b`, "fin-income").veto(finQuestionStart+`|`+finHowTo).needs(holder),
		rule(`\b(give|gave|send|sent|hand|handed|pay|paid)\b`, "fin-pay").
			veto(finQuestionStart+`|`+finHowTo+`|\b(advance|vests?|radios?|torch|torches|equipment|notice|broadcast|letter|message|reply)\b`).needs(holderAnd(hasMarkedAmount)),
		rule(`\b(paid|pay|pays|paying|spent|spend|bought|buy|settled|settle)\b|\b(record|log|enter|add|post|make|new)\b.*\b(payment|expense|expenditure)\b|\bexpense of\b|\bnew payment\b|\bpayment (of|to)\b`, "fin-pay").
			veto(finQuestionStart+`|`+finHowTo+`|\b(advance|attention|respect|a visit|tribute)\b`).needs(holder),
	)
}
