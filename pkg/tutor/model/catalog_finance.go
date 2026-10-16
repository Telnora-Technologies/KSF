package model

// Lessons for the Finance role (the Faithful Steward). OWNER RULE: only the people who hold the Finance role ever see, start or
// are counted on these lessons. The Admin and everyone else see nothing: not the titles, not who finished them. The audience
// is the single value guideModel.AudienceFinance (which the Guide gives only to holders of the role), and the tutor use case,
// the Admin report, the history list and the Assistant all leave Finance lessons out for everyone else (see IsFinanceLesson).
//
// The same rules as catalog.go: the real words on the real screens, the one verb "tap", and any button that writes money or a
// note (Record a payment, Give an advance, Reverse, Close this month, Accept the report, I understand, an Official receipt button)
// is a step of kind "understand". The lessons never show real amounts: they point at the real screens only.

import guideModel "github.com/ksf-service/pkg/guide/model"

const catFinance = "Finance"

// IsFinanceLesson says whether a lesson belongs to the Finance role (and so must be hidden from everyone else).
func IsFinanceLesson(l Lesson) bool {
	for _, a := range l.Audience {
		if a == guideModel.AudienceFinance {
			return true
		}
	}
	return false
}

// IsFinanceLessonID is IsFinanceLesson for a lesson id (false when there is no such lesson).
func IsFinanceLessonID(id string) bool {
	for _, l := range Lessons {
		if l.ID == id {
			return IsFinanceLesson(l)
		}
	}
	return false
}

// FinanceLessonIDs lists the ids of every Finance lesson.
func FinanceLessonIDs() []string {
	var out []string
	for _, l := range Lessons {
		if IsFinanceLesson(l) {
			out = append(out, l.ID)
		}
	}
	return out
}

func init() {
	fin := []string{guideModel.AudienceFinance}

	Lessons = append(Lessons,
		Lesson{
			ID: "fin-desk", Title: "Your Finance desk", Category: catFinance,
			Summary: "Find your balances, what needs you, and the buttons you will use most.",
			Minutes: 4, Audience: fin,
			Steps: []Step{
				{ID: "home", Kind: KindScreen, Screen: "dashboard",
					Text: "This is your Finance home. All the department's money starts here. You are one of the only two people who can see these screens."},
				{ID: "balances", Kind: KindLook, Target: "fin.balances", Screen: "dashboard",
					Text: "Balances shows one card for each account, such as Cash on hand or the bank. Each number is added up from the ledger lines, so nobody can type over it."},
				{ID: "chase", Kind: KindLook, Target: "fin.receipts_card", Screen: "dashboard",
					Text: "Receipts to chase counts the payments that still have no receipt photo. Tap it later to see them, oldest first."},
				{ID: "addmoney", Kind: KindLook, Target: "fin.add_money_button", Screen: "dashboard",
					Text: "The big green button is “Add money in”. Use it when money arrives. It only opens a form; nothing is saved until you confirm."},
				{ID: "pay", Kind: KindUnderstand, Target: "fin.record_payment_button", Screen: "dashboard",
					Text: "“Record a payment” is for money you pay out. We do not tap it in a lesson, because saving a payment writes it into the books."},
				{ID: "menu", Kind: KindLook, Screen: "dashboard",
					Text: "The menu lists every Finance page: Warnings, Money in, Payments, Advances, Ledger, Documents, Accounts, Budgets, Reconciliation, Reports and more. The next lessons visit them."},
			},
			Quiz: []Question{
				{Text: "Where does a balance come from?", Choices: []string{"It is added up from every ledger line", "You type it in each morning", "Someone else sets it for you"}, Correct: 0,
					Explanation: "A balance is always added up from the lines in the ledger, so it cannot be typed over."},
				{Text: "Who can see the Finance screens?", Choices: []string{"Only the people who hold the Finance role", "Every team lead", "Anyone who asks"}, Correct: 0,
					Explanation: "Only the (at most two) people who hold the Finance role can open Finance. Nobody else can see it."},
			},
		},
		Lesson{
			ID: "fin-money-in", Title: "Record money that comes in and give a receipt", Category: catFinance,
			Summary: "Add money that was given, and hand over its receipt number.",
			Minutes: 5, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-money-in",
					Text: "Open “Money in” from the menu. Every naira that came in is listed here, each line with its own receipt number."},
				{ID: "add", Kind: KindTap, Target: "fin.add_money_button", Screen: "fin-money-in",
					Text: "Tap “Add money in”. A form opens. Nothing is saved yet.", Hint: "It is the green button at the top of the Money in page."},
				{ID: "amount", Kind: KindLook, Target: "fin.moneyin_amount", Screen: "fin-money-in",
					Text: "Type the amount the way you say it, such as 15k or 15,000. Look at it twice. A wrong amount that is saved can only be fixed with a reversal."},
				{ID: "kind", Kind: KindLook, Target: "fin.moneyin_category", Screen: "fin-money-in",
					Text: "Choose what kind of income it is, for example an offering, a donation or a church release. This decides where it appears in your reports."},
				{ID: "save", Kind: KindUnderstand, Target: "fin.moneyin_save", Screen: "fin-money-in",
					Text: "“Review and save” shows a summary and asks you to confirm. Saving makes the receipt number. We do not tap it in a lesson, so close the form when you are done."},
				{ID: "receipt", Kind: KindLook, Target: "fin.receipt_number", Screen: "fin-money-in",
					Text: "After saving, the money has a receipt number. Give that number to the person who gave the money. You can also print an official receipt from the same line."},
			},
			Quiz: []Question{
				{Text: "What do you give to the person who gave the money?", Choices: []string{"The receipt number", "Nothing, they do not need it", "A copy of the ledger"}, Correct: 0,
					Explanation: "Each line of money in gets its own receipt number to hand to the giver."},
				{Text: "You saved a wrong amount. What now?", Choices: []string{"Reverse the line with a reason and record it again", "Edit the amount", "Delete the line"}, Correct: 0,
					Explanation: "Nothing can be edited or deleted. A mistake is fixed with a reversal that keeps your reason."},
			},
		},
		Lesson{
			ID: "fin-payment", Title: "Pay someone and keep the receipt", Category: catFinance,
			Summary: "Record a payment, add its receipt photo and chase missing receipts.",
			Minutes: 5, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-payments",
					Text: "Open “Payments” from the menu. This is money paid out. A payment with no receipt photo is marked so you can chase it."},
				{ID: "button", Kind: KindUnderstand, Target: "fin.record_payment_button", Screen: "fin-payments",
					Text: "“Record a payment” opens the form: who was paid, how much, from which account and what it was for. We do not tap it in a lesson."},
				{ID: "photo", Kind: KindLook, Target: "fin.payment_receipt_photo", Screen: "fin-payments",
					Text: "The form has a Receipt photo part. Add the photo of the receipt there. If you do not have it yet, save the payment and add the photo later."},
				{ID: "save", Kind: KindUnderstand, Target: "fin.payment_save", Screen: "fin-payments",
					Text: "“Review and save” warns you if the same payment looks already made, if the amount is far above usual, or if the account would go below zero. Then you confirm."},
				{ID: "chase", Kind: KindScreen, Screen: "fin-receipts",
					Text: "Now open “Receipts to chase”. It lists the payments that still have no receipt photo, oldest first."},
				{ID: "late", Kind: KindLook, Screen: "fin-receipts",
					Text: "Add each photo as soon as you have it. A payment whose receipt is late shows up here and in your Warnings."},
			},
			Quiz: []Question{
				{Text: "You have no receipt yet. What happens when you save the payment?", Choices: []string{"It is saved and marked Receipt missing until you add the photo", "It cannot be saved", "It is deleted after a day"}, Correct: 0,
					Explanation: "The payment is saved and marked, so you can chase the receipt. Add the photo later."},
				{Text: "Where do you find payments still waiting for a receipt?", Choices: []string{"Receipts to chase", "Nowhere, you must remember", "Only in the Audit trail"}, Correct: 0,
					Explanation: "Receipts to chase lists every payment with no receipt photo, oldest first."},
			},
		},
		Lesson{
			ID: "fin-advance", Title: "Give an advance and get it back", Category: catFinance,
			Summary: "How you record an advance, record the person's report for them, and accept or send it back.",
			Minutes: 6, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-advances",
					Text: "Open “Advances”. An advance is cash a person holds for the work, until it is accounted for: what they spent, and the rest handed back. You record all of it."},
				{ID: "give", Kind: KindUnderstand, Target: "fin.give_advance_button", Screen: "fin-advances",
					Text: "“Give an advance” opens the form: the person, the amount, what it is for and the due day. We do not tap it in a lesson, because it writes the advance."},
				{ID: "list", Kind: KindLook, Target: "fin.advances_list", Screen: "fin-advances",
					Text: "Each advance on the list shows where it is: open, report waiting, or settled."},
				{ID: "confirm", Kind: KindLook, Screen: "fin-advances",
					Text: "Record the advance when you hand the cash over. It is recorded as handed over in person, so it is open at once. The person is not asked to confirm anything."},
				{ID: "report", Kind: KindLook, Screen: "fin-advances",
					Text: "When the person tells you what they spent, with receipt photos if they have them, and what they hand back, you record their report for them with “Record their report for them”."},
				{ID: "accept", Kind: KindUnderstand, Target: "fin.accept_report", Screen: "fin-advances",
					Text: "When a report is waiting you accept it, or send it back with a note. If it does not add up you must write a reason to accept it. Accepting settles the advance, so we do not tap it."},
				{ID: "remind", Kind: KindLook, Screen: "fin-advances",
					Text: "The person gets no notice and no reminder. An advance still open after its due day shows on your own Warnings list as overdue, so you follow it up yourself."},
			},
			Quiz: []Question{
				{Text: "Who records what the person spent and handed back?", Choices: []string{"You, the Steward, for them", "The person, in their own app", "Nobody"}, Correct: 0,
					Explanation: "Advances are recorded by the Steward only. You record the report for the person, then accept it or send it back."},
				{Text: "A report does not add up. What can you do?", Choices: []string{"Send it back with a note, or accept it with a reason", "Delete the advance", "Change the amounts yourself"}, Correct: 0,
					Explanation: "You can send it back for the rest, or accept it and write the reason. Nothing is deleted or edited."},
			},
		},
		Lesson{
			ID: "fin-reversal", Title: "Fix a mistake: reversals, never deletes", Category: catFinance,
			Summary: "Find a line in the ledger and put it right without ever deleting it.",
			Minutes: 4, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-ledger",
					Text: "Open “Ledger”. It lists every line of money, newest first. Nothing in it can be edited or deleted."},
				{ID: "filters", Kind: KindLook, Target: "fin.ledger_filters", Screen: "fin-ledger",
					Text: "To find a line, search a name or use the choices: account, category, project, month or kind of line. “Clear the filters” brings the whole list back."},
				{ID: "reverse", Kind: KindUnderstand, Target: "fin.ledger_reverse", Screen: "fin-ledger",
					Text: "“Reverse” sits on a line. It deletes nothing: it adds a matching line with your reason, and the first line stays, marked as reversed. We do not tap it in a lesson."},
				{ID: "reason", Kind: KindLook, Screen: "fin-ledger",
					Text: "You write a reason of at least 3 letters, such as “Entered by mistake” or “Wrong amount”. The reason is kept for ever."},
				{ID: "again", Kind: KindLook, Screen: "fin-ledger",
					Text: "After a reversal, record the right payment or money in again as a new line. The books then show both the mistake and the fix."},
			},
			Quiz: []Question{
				{Text: "What does Reverse do?", Choices: []string{"Adds a matching line with your reason and keeps the first line", "Deletes the line", "Edits the amount"}, Correct: 0,
					Explanation: "A reversal is a new line. The first line stays, marked as reversed."},
				{Text: "Can a line ever be deleted?", Choices: []string{"No, nothing in the books is ever deleted", "Yes, if it is today's line", "Yes, if it is small"}, Correct: 0,
					Explanation: "Nothing is deleted. That is what keeps the books honest."},
			},
		},
		Lesson{
			ID: "fin-budgets", Title: "Budgets and the church allocation", Category: catFinance,
			Summary: "Read a budget bar, change a budget with a reason, and record what the church released.",
			Minutes: 5, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-budgets",
					Text: "Open “Budgets”. A budget is what you planned to spend on a kind of spending or a project for a month."},
				{ID: "bars", Kind: KindLook, Target: "fin.budget_bars", Screen: "fin-budgets",
					Text: "Each budget has a bar: what was planned, what is spent and what is left. Choose the month at the top. “Add a budget” sets a new one."},
				{ID: "change", Kind: KindLook, Screen: "fin-budgets",
					Text: "Changing a budget asks for a reason, such as “The church released more”. Every change is kept in the budget's history."},
				{ID: "church", Kind: KindTap, Target: "fin.church_releases_tab", Screen: "fin-budgets",
					Text: "Tap “Church releases”. These are the amounts Koinonia Global releases to the department.", Hint: "It is the second tab under the page title."},
				{ID: "release", Kind: KindLook, Screen: "fin-budgets",
					Text: "Record a release when the church says it released money. When the money really arrives, mark that it arrived, and it goes into your account."},
				{ID: "kept", Kind: KindLook, Screen: "fin-budgets",
					Text: "Some money is given only for one kind of spending or one project. A payment that uses it the wrong way gets a warning."},
			},
			Quiz: []Question{
				{Text: "What does a budget bar show?", Choices: []string{"What was planned, what is spent and what is left", "Only what was spent", "The bank balance"}, Correct: 0,
					Explanation: "The bar shows the plan, the spending and what remains for that month."},
				{Text: "The church tells you it released money. What do you do?", Choices: []string{"Record the release, and mark it when the money arrives", "Nothing until the Admin says", "Add it to a budget bar by hand"}, Correct: 0,
					Explanation: "Record the release under Church releases, then mark that it arrived when the money is really in."},
			},
		},
		Lesson{
			ID: "fin-count-and-bank", Title: "Count the cash and check the bank", Category: catFinance,
			Summary: "Compare the cash in your hand and the bank statement with the books.",
			Minutes: 5, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-reconcile",
					Text: "Open “Reconciliation”. It checks that the books agree with the cash in your hand and with the bank."},
				{ID: "cash", Kind: KindTap, Target: "fin.count_cash", Screen: "fin-reconcile",
					Text: "Tap “Count the cash”. You count the notes and coins you really hold and type the total. The books say what it should be.", Hint: "It is the first tab on the page."},
				{ID: "diff", Kind: KindLook, Screen: "fin-reconcile",
					Text: "If the count is different you must write why. The difference is recorded as one adjustment line. Nothing is edited."},
				{ID: "bank", Kind: KindTap, Target: "fin.bank_check", Screen: "fin-reconcile",
					Text: "Now tap “Bank check”. Here you type the balance printed on the bank statement and its date.", Hint: "It is the second tab."},
				{ID: "match", Kind: KindLook, Screen: "fin-reconcile",
					Text: "You can also list the statement lines. KSF shows which ones match the ledger and which are left on each side."},
				{ID: "never", Kind: KindLook, Screen: "fin-reconcile",
					Text: "A bank check never changes the books. If something is missing, you record it yourself in the usual way."},
			},
			Quiz: []Question{
				{Text: "Your cash count is different from the books. What must you do?", Choices: []string{"Write the reason for the difference", "Change the balance", "Nothing, it fixes itself"}, Correct: 0,
					Explanation: "A difference needs a reason, and it is recorded as one adjustment line."},
				{Text: "Does a bank check change the ledger?", Choices: []string{"No, it only compares", "Yes, it fixes the lines that differ", "Yes, it adds the bank lines"}, Correct: 0,
					Explanation: "The bank check only compares the statement with the books. You record anything missing yourself."},
			},
		},
		Lesson{
			ID: "fin-month-close", Title: "Close the month and the report for Koinonia Global", Category: catFinance,
			Summary: "Read the monthly reports, send the church its report, and close a month that is over.",
			Minutes: 5, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-reports",
					Text: "Open “Reports”. This is the account for the church, month by month."},
				{ID: "tabs", Kind: KindLook, Target: "fin.reports_tabs", Screen: "fin-reports",
					Text: "The tabs are: Monthly statement, Report for Koinonia Global, By category, Audit pack and Months."},
				{ID: "church", Kind: KindLook, Screen: "fin-reports",
					Text: "The Report for Koinonia Global is the account the church receives. Choose the month, read it, then print it or save it."},
				{ID: "close", Kind: KindUnderstand, Target: "fin.close_month_button", Screen: "fin-reports",
					Text: "In Months, a month that is over has “Close this month”. A checklist shows what is still open. Closing locks the month so no money can be dated into it. We do not tap it in a lesson."},
				{ID: "ready", Kind: KindLook, Screen: "fin-reports",
					Text: "Before you close: add the missing receipts, do the cash count and the bank check, and read your warnings. If something is still open, the list is kept when you close."},
			},
			Quiz: []Question{
				{Text: "What does closing a month do?", Choices: []string{"Locks it so no money can be dated into it", "Deletes the month's lines", "Sends the report to the Admin"}, Correct: 0,
					Explanation: "Closing locks the month. Nothing can be dated into it any more."},
				{Text: "When can you close a month?", Choices: []string{"After the month has ended", "On the first day of the month", "Never, only the church can"}, Correct: 0,
					Explanation: "A month can be closed only after it has ended."},
			},
		},
		Lesson{
			ID: "fin-warnings", Title: "Warnings: what they mean and what to do", Category: catFinance,
			Summary: "Read a warning, mark it understood with a note, and use the Can we afford this? check.",
			Minutes: 5, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-warnings",
					Text: "Open “Warnings”. These are private to you. Nobody else is shown them."},
				{ID: "list", Kind: KindLook, Target: "fin.warnings_list", Screen: "fin-warnings",
					Text: "Each warning says why it came, with its numbers: for example a budget used up fast, a payment that looks like a repeat, or a receipt that is late."},
				{ID: "understood", Kind: KindUnderstand, Target: "fin.warning_understood", Screen: "fin-warnings",
					Text: "“Understood” closes a warning and keeps the note you write. It records your decision, so we do not tap it in a lesson."},
				{ID: "afford", Kind: KindTap, Target: "fin.afford_tool", Screen: "fin-warnings",
					Text: "Tap “Can we afford this?”. You can ask before you pay.", Hint: "It is a tab at the top of the Warnings page."},
				{ID: "use", Kind: KindLook, Screen: "fin-warnings",
					Text: "Give the amount, the kind of spending and the account. It tells you the balance afterwards and what is left in the budget. It writes nothing."},
			},
			Quiz: []Question{
				{Text: "Who sees your warnings?", Choices: []string{"Only you, the people who hold the Finance role", "The Admin", "All team leads"}, Correct: 0,
					Explanation: "Warnings are private to the Finance role."},
				{Text: "Does “Can we afford this?” save anything?", Choices: []string{"No, it only answers", "Yes, it records a payment", "Yes, it changes the budget"}, Correct: 0,
					Explanation: "It is only a check. Nothing is written."},
			},
		},
		Lesson{
			ID: "fin-documents", Title: "Receipts, vouchers and slips (documents)", Category: catFinance,
			Summary: "Find an issued document, print it again, and know what a duplicate is.",
			Minutes: 4, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-documents",
					Text: "Open “Documents”. It lists every official receipt, payment voucher and advance slip that was issued, newest first."},
				{ID: "list", Kind: KindLook, Target: "fin.documents_list", Screen: "fin-documents",
					Text: "Search by a name or a number, or choose the kind of document and the days. Tap a document to open it."},
				{ID: "issue", Kind: KindUnderstand, Target: "fin.issue_document", Screen: "fin-documents",
					Text: "Buttons such as “Official receipt”, “Payment voucher” or “Issue another copy” issue a document and give it its number. We do not tap one in a lesson."},
				{ID: "again", Kind: KindLook, Screen: "fin-documents",
					Text: "“Print again” opens the same document and issues nothing new. “Issue another copy” makes a new copy that is clearly marked DUPLICATE."},
				{ID: "words", Kind: KindLook, Screen: "fin-documents",
					Text: "Each document shows the amount in words as well as in figures. A document for a line that was later reversed is marked CANCELLED."},
				{ID: "confirm", Kind: KindUnderstand, Target: "fin.confirm_link", Screen: "fin-documents",
					Text: "“Get confirm link” makes a private link for a voucher or advance slip. You send it yourself and the person taps Yes on their own phone. We do not tap it in a lesson."},
			},
			Quiz: []Question{
				{Text: "You need another copy of a receipt. What does KSF do?", Choices: []string{"Issues a new copy marked DUPLICATE", "Changes the first one", "Refuses"}, Correct: 0,
					Explanation: "Another copy is allowed, and it is clearly marked DUPLICATE and recorded."},
				{Text: "Does Print again issue a new number?", Choices: []string{"No, it opens the same document", "Yes, every time", "Only on Fridays"}, Correct: 0,
					Explanation: "Print again opens the document that was already issued."},
			},
		},
		Lesson{
			ID: "fin-assistant", Title: "Use the Assistant for money", Category: catFinance,
			Summary: "Say what happened in your own words, correct it, and say Yes only when it is right.",
			Minutes: 4, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "assistant",
					Text: "Open the Assistant. For money you can simply say or type what happened, the way you would tell a friend."},
				{ID: "say", Kind: KindLook, Target: "assistant.input", Screen: "assistant",
					Text: "Try sentences like “received 50k from Mrs Ade”, “paid Musa 15k for fuel” or “give Kemi an advance of 50k, due Friday”. Typing mistakes are fine."},
				{ID: "summary", Kind: KindLook, Target: "assistant.reply", Screen: "assistant",
					Text: "The Assistant answers with a short summary: who, how much, which account and which day. Read it carefully before you go on."},
				{ID: "fix", Kind: KindLook, Screen: "assistant",
					Text: "If something is wrong, just say it: “no, 60k” or “into the bank”. The summary changes. Nothing has been saved yet."},
				{ID: "yes", Kind: KindUnderstand, Target: "assistant.yes_button", Screen: "assistant",
					Text: "Nothing is written until you tap “Yes” under the summary. Tap it only when every word of the summary is right."},
				{ID: "ask", Kind: KindLook, Screen: "assistant",
					Text: "You can also ask questions, such as “how much is in the bank?”. Questions write nothing."},
			},
			Quiz: []Question{
				{Text: "When does the Assistant write the payment into the books?", Choices: []string{"Only after you tap Yes under the summary", "As soon as you finish typing", "At midnight"}, Correct: 0,
					Explanation: "Nothing is written until you say Yes to the summary."},
				{Text: "The summary has the wrong amount. What do you do?", Choices: []string{"Say the right amount, like “no, 60k”", "Tap Yes and fix it later", "Close the Assistant"}, Correct: 0,
					Explanation: "Correct it by saying it. The summary changes and nothing is saved until you say Yes."},
			},
		},
		Lesson{
			ID: "fin-seat", Title: "Your Finance seat", Category: catFinance,
			Summary: "Keep your seat safe: your seat code, your phone, and answering seat changes.",
			Minutes: 4, Audience: fin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "fin-seat",
					Text: "Open “Seat” from the menu. Only two people can hold the Finance seat. The Admin cannot give it, take it or use it."},
				{ID: "holders", Kind: KindLook, Target: "fin.seat_holders", Screen: "fin-seat",
					Text: "This card shows who holds the seat now. Finance opens only on the phone or browser you registered for it."},
				{ID: "code", Kind: KindLook, Target: "fin.seat_code", Screen: "fin-seat",
					Text: "Your seat code is yours alone: 6 to 12 characters. You type it to approve a seat change, to use Finance on a new phone, or to hand over your seat. Nobody can see it."},
				{ID: "pending", Kind: KindLook, Target: "fin.seat_pending", Screen: "fin-seat",
					Text: "When the Admin asks to add or remove a holder, it waits here. Nothing changes until the holders approve. Each answer needs your seat code and runs out after 7 days."},
				{ID: "email", Kind: KindLook, Target: "fin.seat_test_email", Screen: "fin-seat",
					Text: "Alert emails go to the owner's private addresses. Tap “Send a test email” to check they work. It is harmless and holds no money details."},
				{ID: "handover", Kind: KindUnderstand, Target: "fin.seat_handover", Screen: "fin-seat",
					Text: "“Hand over my seat” empties your seat at once. We do not tap it in a lesson. Use it only when you really want to leave."},
			},
			Quiz: []Question{
				{Text: "Who can change who holds the Finance seat?", Choices: []string{"The Finance holders, by approving", "The Admin alone", "Any team lead"}, Correct: 0,
					Explanation: "The Admin can only ask. The holders approve with their seat codes."},
				{Text: "You open Finance on a new phone. What do you need?", Choices: []string{"Your seat code", "Nothing, it just opens", "Ask the Admin to reset it"}, Correct: 0,
					Explanation: "Finance opens only on your registered phone. A new phone needs your seat code."},
			},
		},
	)
}
