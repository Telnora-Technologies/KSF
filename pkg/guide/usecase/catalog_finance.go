package usecase

// Guides for the Finance role (the Faithful Steward). Only the people who hold the role see them: not the Admin, not
// a Gideon, nobody else. Written in the real words of the Assistant's sentences. There is no approval step and no
// request: the Steward decides, and the record (append-only, nothing deleted) is what keeps everyone honest.

import "github.com/ksf-service/pkg/guide/model"

const catFinance = "Finance"

var forFinance = []string{model.AudienceFinance}

func init() {
	catalog = append(catalog, financeGuides...)
}

var financeGuides = []guideTopic{
	{Topic: model.Topic{
		ID: "fin-money-in", Title: "How do I record money that came in?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"money in", "record income", "received money", "donation", "offering", "church allocation arrived", "receipt number", "who gave", "income"},
		Intro:    "Every naira that comes in is written down with where it came from, and gets the next printable receipt number.",
		Steps: []string{
			"Tell the Assistant, for example: “received 50k from Mrs Ade” or “the church released 500k for Q4 and it is in the bank”.",
			"Check the summary: who it came from, the amount, the kind of money, the account and the day. Fix anything by saying, for example, “no, 60k” or “into the bank”.",
			"Tap Yes. You are given the receipt number (like KSF-2026-0004).",
			"Or open Finance, then Money in, fill the form and save.",
		},
		Tip: "Say amounts the way you speak: 15k, N15,000, fifteen thousand, two and half million. If I am not sure what you meant, I ask “Did you mean N15,000?”.",
	}},
	{Topic: model.Topic{
		ID: "fin-payment", Title: "How do I record a payment?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"payment", "pay", "paid", "expense", "spent", "record a payment", "pay someone", "receipt", "receipt photo", "which account", "category"},
		Intro:    "A payment names who was paid, how much, from which account, and what it was for.",
		Steps: []string{
			"Tell the Assistant: “paid Musa 15k for fuel”. It suggests the category from earlier payments to the same person, and the account you used last time (or Cash on hand).",
			"Read the summary. It warns you if the same payment looks already made (“You paid Musa N15,000 on Tuesday. Same again?”), if the amount is far above the usual, or if the account would go below zero.",
			"Tap Yes. The payment is saved and you are told by which day the receipt photo is due.",
			"Add the receipt photo from the Payments screen when you have it.",
		},
		Tip: "A payment can never be edited or deleted. If it was wrong, reverse it with a reason.",
	}},
	{Topic: model.Topic{
		ID: "fin-advance", Title: "How do I give someone an advance, and how do they account for it?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"advance", "give advance", "retire", "retirement", "account for", "float", "cash advance", "spent and returned", "hand back", "overdue advance"},
		Intro:    "An advance is cash a person holds until it is accounted for: what they spent, and the rest handed back. You, the Steward, record all of it.",
		Steps: []string{
			"Record it when you hand the cash over. Say, for example: “give Kemi an advance of 50k for the outreach, due Friday”. It is recorded as handed over in person, so it is open at once and the person is not asked to confirm anything.",
			"When the person tells you what they spent and what they hand back, record their report for them. Say: “Kemi spent 12k and returned 8k”, or open the advance and tap “Record their report for them”.",
			"If it adds up, tap Yes. If it does not, I tell you by how much, and you can accept it with a reason (it is booked as Unaccounted) or send it back with a note and record it again.",
		},
		Tip: "The person gets no notice and no reminder. An advance still open after its due day shows on your own Warnings list as overdue, so you can follow it up. The slip they sign comes from Documents.",
	}},
	{Topic: model.Topic{
		ID: "fin-reverse", Title: "I made a mistake. How do I put it right?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"mistake", "wrong", "reverse", "undo", "correct", "wrong amount", "wrong person", "entered twice", "duplicate", "cancel a payment"},
		Steps: []string{
			"Say, for example: “reverse the last payment, it was entered twice”, “reverse the 15k to Musa” or “reverse #123”.",
			"Read which entry I found, then tap Yes. A reversal is a new line with your reason, dated today; the original stays in the books.",
			"Then record the right payment or income again.",
		},
		Tip: "Nothing is ever deleted. A reversal can be made once and cannot itself be reversed. Reversing one half of a transfer reverses both.",
	}},
	{Topic: model.Topic{
		ID: "fin-count", Title: "How do I count the cash?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"count", "cash count", "counted", "petty cash", "difference", "box", "till", "reconcile", "bank check", "statement"},
		Steps: []string{
			"Count the notes, then tell the Assistant: “I counted 125,000 in cash”.",
			"If it matches the books, tap Yes. If it differs, I say by how much and ask for a short reason, which is kept.",
			"The difference is written as one adjustment line. The books are never edited.",
			"For the bank, open Finance, then Bank check, and enter the statement balance.",
		},
		Tip: "Count at the end of every month before you close it.",
	}},
	{Topic: model.Topic{
		ID: "fin-budget", Title: "How do I set a budget, and see what is left?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"budget", "set a budget", "change a budget", "what is left", "forecast", "run out", "over budget", "afford", "can we afford"},
		Steps: []string{
			"Say: “set the transport budget to 80k” (for this month), or “set the welfare budget for 2026 to 600k”.",
			"To change one that exists, I ask for the reason and keep the old amount, the new amount and the reason.",
			"Ask: “what is left in welfare”, “forecast for transport”, or “can we afford 200k for transport”.",
		},
		Tip: "The forecast says on which day a budget runs out at the current pace, and by how many days early.",
	}},
	{Topic: model.Topic{
		ID: "fin-close", Title: "How do I close a month?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"close month", "close the month", "month end", "lock", "checklist", "before closing", "close september", "close october"},
		Steps: []string{
			"Ask first: “what do I need to do before closing October”. I list the receipts missing, open advances, reports waiting, bank checks, budgets over and cash counts.",
			"When you are ready, say “close October”. I read the checklist again, and you tap Yes.",
			"A month can be closed only after it has ended. After closing, nothing can be added to it and it cannot be opened again.",
			"A later correction is a reversal dated into the open month.",
		},
		Tip: "Closing is never refused because of the checklist: the choice is yours, and the open items are recorded.",
	}},
	{Topic: model.Topic{
		ID: "fin-warnings", Title: "What are the warnings, and what do I do with them?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"warning", "warnings", "flag", "flagged", "why did you flag", "understood", "alert", "duplicate payment", "unusual amount", "budget burn", "cash runway"},
		Intro:    "The checks look at the books for you and say why with the exact numbers. They are private to you.",
		Steps: []string{
			"Ask: “any warnings”. Each one says what it saw.",
			"Ask: “why did you flag that” to see the reasons and the numbers behind it.",
			"If it is fine, say “mark the duplicate warning understood, the church approved it”. Your note is kept. It comes back only if the problem gets worse.",
			"Say “run the checks now” to refresh the list.",
		},
		Tip: "You can switch a check off or change its limits in the Finance settings.",
	}},
	{Topic: model.Topic{
		ID: "fin-church-report", Title: "How do I get the report for Koinonia Global?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"church report", "koinonia", "report for the church", "monthly account", "audit pack", "print the report", "export", "csv"},
		Steps: []string{
			"Ask: “give me the report for the church for October”. I give you the headline numbers.",
			"Open Finance, then Reports, then “Report for Koinonia Global”. Pick the month, quarter or year.",
			"Print it, or save it as a file. The audit pack lists every line for a period.",
		},
		Tip: "You hand the report over yourself. Nobody else can see it, and the app never sends it anywhere.",
	}},
	{Topic: model.Topic{
		ID: "fin-documents", Title: "How do I give out a receipt, a payment voucher or an advance slip?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"receipt", "official receipt", "payment voucher", "voucher", "advance slip", "print a receipt", "reprint", "duplicate", "copy", "pdf", "documents", "cancelled receipt", "give out a receipt"},
		Intro:    "Three official papers can be made from the books: a receipt for money received, a payment voucher for money paid out, and an advance slip for cash handed to a person. Each has its own number.",
		Steps: []string{
			"Tell the Assistant, for example: “give me the receipt for Pastor John 50k”, “voucher for the fuel payment to Musa” or “advance slip for Kemi”. Or open Finance, then Documents.",
			"Check the summary. The first time a paper is issued it is the ORIGINAL. Every later time it is a DUPLICATE, and the paper itself says “DUPLICATE - copy 2” and so on.",
			"Tap Yes. The issue is recorded with your name. Open Finance, then Documents, to print the PDF or save it.",
			"To see how often one was given out, ask: “how many copies of receipt KSF-2026-0004 have been issued”.",
		},
		Tip: "If the entry was reversed, the paper says CANCELLED with the reason. Numbers are never given twice and never changed.",
	}},
	{Topic: model.Topic{
		ID: "fin-confirm-link", Title: "How do I let the person I paid confirm from their own phone?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"confirm link", "confirmation link", "confirm by link", "payee confirm", "did they confirm", "not confirmed", "unconfirmed", "link for the voucher", "send a link", "confirm online"},
		Intro:    "A person you paid usually has no app. You can make a private link for a payment voucher or an advance slip and send it to them yourself. They open it on their own phone, read what was paid, type their name and tap Yes.",
		Steps: []string{
			"Open Finance, then Documents. Find the voucher or advance slip and tap “Get confirm link”.",
			"Tap Copy link or Share, and send it yourself by WhatsApp, SMS or email. The app never sends it. It works for 14 days.",
			"The person opens it, sees what was paid, types their full name and taps “Yes, I received it”. Or they tap “This is not right” and may write a note.",
			"You are told here in the app, and the answer shows on the document and on the printed paper. To ask me: “did Musa confirm” or “which vouchers are not confirmed”.",
		},
		Tip: "The link cannot be shown again after you close it. Make a new one if it is lost; the old one then stops working. Only Finance can ever see the answers.",
	}},
	{Topic: model.Topic{
		ID: "fin-seat", Title: "What is my Finance seat, and how do I keep it safe?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"seat", "seat code", "finance seat", "hand over my seat", "step down", "new phone", "registered phone", "approve a seat change", "remove the other holder", "protected seat", "who holds the seat"},
		Intro:    "Only two people can hold the Finance seat. The Admin cannot give it, take it or use it. Changes need the holders' approval, and you confirm with your own seat code.",
		Steps: []string{
			"Open Finance, then Seat. The first time, choose your seat code (6 to 12 characters). Nobody else can see it, and I never ask for it in chat.",
			"Finance opens only on your registered phone or browser. On a new one, open Seat and type your seat code to move Finance there.",
			"When the Admin asks to add or remove a holder, it shows under Seat. Press Approve (seat code needed) or Refuse. It runs out after 7 days.",
			"To check that the owner's alert emails work, open Seat and press Send a test email. It tells you in plain words if it went out.",
			"To leave, press Hand over my seat. If the other holder has gone, press Remove and give a reason.",
		},
		Tip: "Five wrong seat codes in a row lock it for 15 minutes. The owner is told about every seat change, new phone and lock, outside the app. If no holder can act, the owner has a server step to empty the seat.",
	}},
	{Topic: model.Topic{
		ID: "fin-assistant", Title: "What can I tell the Assistant about money?", Category: catFinance, Audience: forFinance,
		Keywords: []string{"assistant", "sentences", "what can i say", "voice", "ask the assistant", "examples", "money wording", "15k"},
		Intro:    "Say it in your own words. I show what I will do and wait for Yes. Nobody else can use any of this.",
		Steps: []string{
			"Do: “paid Musa 15k for fuel”, “received 50k from Mrs Ade”, “move 40k from cash to the bank”, “give Kemi an advance of 50k”, “Kemi spent 12k and returned 8k”.",
			"Correct: “no, 25k”, “change it to the bank”, “make it welfare not transport”, “why?”.",
			"Ask: “how much do we have”, “how much have we spent on transport this month”, “what is left in welfare”, “who holds advances”, “what is overdue”, “last 10 payments to Musa”, “how is October looking”.",
			"Several at once: “pay Musa 20k for fuel and give Kemi an advance of 50k”. I show all of them and one Yes does them in order.",
		},
		Tip: "Amounts can be 15k, N15,000, 15000, fifteen thousand, two and half million, even with small spelling slips. If I am unsure I ask.",
	}},
}
