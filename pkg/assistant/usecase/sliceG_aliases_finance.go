package usecase

// Plain words for the Finance lessons (pkg/tutor/model/catalog_finance.go), and the phrase rules that let a Finance holder ask for them
// ("teach me how to give an advance", "walk me through the month close").
//
// OWNER RULE: the Admin and everyone else must see nothing about Finance. So these lessons are invisible to the sentence reader for
// anybody who does not hold the role: tutorLessonIn (the reader every other rule uses) skips Finance lessons altogether, and the
// only reader that can name one, tutorLessonInAs(..., true), is called only for a holder. A non-holder who says "teach me how to
// record a payment" therefore never reaches a Finance lesson, and is never told one exists.

import (
	tutorModel "github.com/ksf-service/pkg/tutor/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
)

// tutorHoldsFinance says whether this person holds the Finance role.
func tutorHoldsFinance(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_FINANCE)
}

// tutorLessonFor finds the lesson a sentence names, for the person who said it (Finance lessons only for a Finance holder).
func tutorLessonFor(c *phraseCtx) string {
	return tutorLessonInAs(c.norm, tutorHoldsFinance(c.actor))
}

func init() {
	tutorAliases["fin-desk"] = []string{"finance desk", "my finance desk", "the finance desk", "finance home", "finance dashboard", "finance overview",
		"finance basics", "finance tour", "money dashboard", "balances", "what needs me", "finace desk", "finance dsk"}
	tutorAliases["fin-money-in"] = []string{"record money", "record money in", "money in", "add money in", "receive money", "received money",
		"record income", "record a donation", "record an offering", "give a receipt", "receipt number", "record money that comes in",
		"recrod money", "recod money in", "recrod money in", "add mony in", "record mony"}
	tutorAliases["fin-payment"] = []string{"record a payment", "record payment", "recording a payment", "make a payment", "pay someone", "paying someone",
		"pay a person", "payment", "payments", "receipt photo", "keep the receipt", "recrod a payment", "record a paymnt", "recod a payment", "pay somone",
		"record a peyment"}
	tutorAliases["fin-advance"] = []string{"give an advance", "give advance", "giving an advance", "advance", "advances", "cash advance", "give someone an advance",
		"accept an advance report", "retire an advance", "get an advance back", "give an advanse", "give an advnace", "giv an advance", "advanse"}
	tutorAliases["fin-reversal"] = []string{"reverse", "reversal", "reversals", "reverse a payment", "reverse a line", "fix a mistake", "fix mistakes",
		"fix a wrong payment", "correct a mistake", "undo a payment", "revers a payment", "reversl", "reveres a payment", "fix a mistke"}
	tutorAliases["fin-budgets"] = []string{"budget", "budgets", "church allocation", "the church allocation", "church releases", "church release",
		"allocation", "allocations", "set a budget", "budjet", "budgts", "church alocation"}
	tutorAliases["fin-count-and-bank"] = []string{"count the cash", "cash count", "count cash", "check the bank", "bank check", "reconcile",
		"reconciliation", "reconcile the bank", "bank statement", "cound the cash", "count the cahs", "bank chek", "reconsile"}
	tutorAliases["fin-month-close"] = []string{"close the month", "month close", "close a month", "month end", "close month", "report for koinonia global",
		"koinonia report", "church report", "the month close", "monthly report", "clos the month", "close the mont", "the report for koinonia global"}
	tutorAliases["fin-warnings"] = []string{"warnings", "warning", "finance warnings", "what warnings mean", "can we afford this", "can we afford",
		"afford", "wrnings", "warnins", "can we aford this"}
	tutorAliases["fin-documents"] = []string{"documents", "document", "receipts vouchers and slips", "vouchers", "voucher", "official receipt",
		"advance slip", "payment voucher", "slips", "print a receipt", "docments", "vouchers and slips", "voucher and slips"}
	tutorAliases["fin-seat"] = []string{"your finance seat", "finance seat", "the finance seat", "my seat", "seat code", "my seat code", "the seat", "seat", "protected seat",
		"finance seat lesson", "hand over my seat", "seat changes", "fynance seat", "seet code"}
	tutorAliases["fin-assistant"] = []string{"use the assistant for money", "assistant for money", "talk to the assistant about money", "money assistant",
		"tell the assistant about money", "money with the assistant", "finance assistant", "assistant for finance"}

	// These sit in FRONT of every older rule (the Finance flows have rules for the same words, e.g. "give an advance"), and fire only when the
	// sentence asks to be taught (or to start a lesson) AND names a Finance lesson AND the person holds the Finance role. For anybody else
	// the rule is skipped and the sentence goes on exactly as before.
	named := func(c *phraseCtx) bool {
		return tutorHoldsFinance(c.actor) && tutorModel.IsFinanceLessonID(tutorLessonInAs(c.norm, true))
	}
	front := []phraseRule{
		rule(tutorTeachLead+`(?:teach me|teach us|show me how|show me around|walk me through|take me through|train me|help me learn|i want to learn|i need to learn|i wanna learn|lesson on|lesson about|lesson for|tutorial on|tutorial for|tutorial about)\b`, "tutor-start").
			veto(`\bwho\b|\bhow (?:many|much)\b`).needs(named),
		rule(`\b(?:start|begin|open|do|take|launch|run|play)\b.*\b(?:lesson|tutorial|training)\b`, "tutor-start").
			veto(`\bwho\b|\bhow (?:many|much)\b`).needs(named),
	}
	phraseRules = append(front, phraseRules...)
}
