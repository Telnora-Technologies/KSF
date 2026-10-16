package model

// Tutor targets for the Finance lessons (the Faithful Steward). Only a person who holds the Finance role is ever shown a
// lesson that uses them (see catalog_finance.go), but the registry itself is just a list of ids. Marked on the website with
// data-tour="<id>" (web/src/pages/finance/*) and on the phone with <TourTarget id="<id>"> (frontend/src/features/finance/*).
// Screen is a logical key (see web/src/components/tutor/extra_finance.ts and frontend/src/features/tutor/extra_finance.ts).
//
// Risky: a button that writes money or a note. A lesson only ever uses it with kind "understand": the person is never asked to
// press it. A button that only opens a form is not risky, because the real save is a different button.
// Screen "" means the same id is marked on more than one screen (the Home shortcut and the page's own button).

func init() {
	Targets = append(Targets,
		// ---- Home (the dashboard)
		Target{ID: "fin.balances", Label: "Balances", Screen: "dashboard", Platforms: bothPlatforms, Where: "Finance home, the Balances section (one card per account)"},
		Target{ID: "fin.receipts_card", Label: "Receipts to chase", Screen: "dashboard", Platforms: bothPlatforms, Where: "Finance home, the Receipts to chase number (opens the list of payments with no receipt photo)"},
		Target{ID: "fin.add_money_button", Label: "Add money in", Screen: "", Platforms: bothPlatforms, Where: "Finance home big green button AND the Money in page button (only opens the form; nothing is saved)"},
		Target{ID: "fin.record_payment_button", Label: "Record a payment", Screen: "", Platforms: bothPlatforms, Risky: true, Where: "Finance home big button AND the Payments page button (opens the payment form)"},
		// ---- Accounts
		Target{ID: "fin.accounts_list", Label: "Your accounts", Screen: "fin-accounts", Platforms: bothPlatforms, Where: "Accounts screen, the list of accounts"},
		// ---- Money in
		Target{ID: "fin.moneyin_amount", Label: "Amount", Screen: "fin-money-in", Platforms: bothPlatforms, Where: "Add money in form, the Amount box"},
		Target{ID: "fin.moneyin_category", Label: "What kind of income is it?", Screen: "fin-money-in", Platforms: bothPlatforms, Where: "Add money in form, the What kind of income is it? choice"},
		Target{ID: "fin.moneyin_save", Label: "Review and save", Screen: "fin-money-in", Platforms: bothPlatforms, Risky: true, Where: "Add money in form, the Review and save button (leads to the Yes, record it question that writes the money)"},
		Target{ID: "fin.receipt_number", Label: "Receipt number", Screen: "fin-money-in", Platforms: bothPlatforms, Where: "Money in list, the receipt number on the first line that has one"},
		// ---- Payments
		Target{ID: "fin.payment_receipt_photo", Label: "Receipt photo", Screen: "fin-payments", Platforms: bothPlatforms, Where: "Record a payment form, the Receipt photo part"},
		Target{ID: "fin.payment_save", Label: "Review and save (payment)", Screen: "fin-payments", Platforms: bothPlatforms, Risky: true, Where: "Record a payment form, the Review and save button (leads to the Yes, record it question that writes the payment)"},
		// ---- Ledger
		Target{ID: "fin.ledger_filters", Label: "Ledger filters", Screen: "fin-ledger", Platforms: bothPlatforms, Where: "Ledger screen, the search box and the filter choices at the top"},
		Target{ID: "fin.ledger_reverse", Label: "Reverse", Screen: "fin-ledger", Platforms: bothPlatforms, Risky: true, Where: "Ledger screen, the Reverse button of the first line (opens the reason box that adds a reversal line)"},
		// ---- Budgets
		Target{ID: "fin.budget_bars", Label: "Budget bars", Screen: "fin-budgets", Platforms: bothPlatforms, Where: "Budgets screen, the list of budgets with their bars (planned, spent, left)"},
		Target{ID: "fin.church_releases_tab", Label: "Church releases", Screen: "fin-budgets", Platforms: bothPlatforms, Where: "Budgets screen, the Church releases tab"},
		// ---- Reports
		Target{ID: "fin.reports_tabs", Label: "Report tabs", Screen: "fin-reports", Platforms: bothPlatforms, Where: "Reports screen, the row of tabs (Monthly statement, Report for Koinonia Global, By category, Audit pack, Months)"},
		Target{ID: "fin.close_month_button", Label: "Close this month", Screen: "fin-reports", Platforms: bothPlatforms, Risky: true, Where: "Reports, Months tab, the Close this month button of a month that is over (opens the checklist; closing locks the month)"},
		// ---- Advances
		Target{ID: "fin.advances_list", Label: "Advances", Screen: "fin-advances", Platforms: bothPlatforms, Where: "Advances screen, the list of advances"},
		Target{ID: "fin.give_advance_button", Label: "Give an advance", Screen: "", Platforms: bothPlatforms, Risky: true, Where: "Finance home button AND the Advances page button (opens the form that gives cash to a person)"},
		Target{ID: "fin.accept_report", Label: "Accept the report", Screen: "fin-advances", Platforms: bothPlatforms, Risky: true, Where: "An open advance whose report is waiting, the Accept the report button (settles the advance)"},
		// ---- Reconciliation
		Target{ID: "fin.count_cash", Label: "Count the cash", Screen: "fin-reconcile", Platforms: bothPlatforms, Where: "Reconciliation screen, the Count the cash tab (shows the cash count; nothing is saved by opening it)"},
		Target{ID: "fin.bank_check", Label: "Check the bank", Screen: "fin-reconcile", Platforms: bothPlatforms, Where: "Reconciliation screen, the Bank check tab (statement against the ledger; the check never writes to the ledger)"},
		// ---- Warnings
		Target{ID: "fin.warnings_list", Label: "Warnings", Screen: "fin-warnings", Platforms: bothPlatforms, Where: "Warnings screen, the list of warnings (the first one if there is any)"},
		Target{ID: "fin.warning_understood", Label: "Understood", Screen: "fin-warnings", Platforms: bothPlatforms, Risky: true, Where: "A warning, the Understood button (opens a box for your note and marks the warning understood)"},
		Target{ID: "fin.afford_tool", Label: "Can we afford this?", Screen: "fin-warnings", Platforms: bothPlatforms, Where: "Warnings screen, the Can we afford this? tab (a check that writes nothing)"},
		// ---- Documents
		Target{ID: "fin.documents_list", Label: "Documents", Screen: "fin-documents", Platforms: bothPlatforms, Where: "Documents screen, the list of receipts, vouchers and slips"},
		Target{ID: "fin.issue_document", Label: "Issue a document", Screen: "", Platforms: bothPlatforms, Risky: true, Where: "Any Official receipt / Payment voucher / Advance slip button, and Issue another copy in Documents (issues the document and gives it its number)"},
		Target{ID: "fin.confirm_link", Label: "Get confirm link", Screen: "fin-documents", Platforms: bothPlatforms, Risky: true, Where: "Documents, the Get confirm link button on a payment voucher or advance slip (makes a private link for the person paid and takes back the older one)"},
		// ---- Seat (the protected Finance seat)
		Target{ID: "fin.seat_holders", Label: "Who holds the seat", Screen: "fin-seat", Platforms: bothPlatforms, Where: "Seat screen, the card that shows who holds the Finance seat"},
		Target{ID: "fin.seat_code", Label: "My seat code", Screen: "fin-seat", Platforms: bothPlatforms, Where: "Seat screen, the Change my seat code card"},
		Target{ID: "fin.seat_pending", Label: "Seat changes waiting", Screen: "fin-seat", Platforms: bothPlatforms, Where: "Seat screen, the list of seat changes waiting for the holders (also when it is empty)"},
		Target{ID: "fin.seat_test_email", Label: "Send a test email", Screen: "fin-seat", Platforms: bothPlatforms, Where: "Seat screen, the Alert emails card with the Send a test email button (sends one harmless test message to the owner's private addresses)"},
		Target{ID: "fin.seat_handover", Label: "Hand over my seat", Screen: "fin-seat", Platforms: bothPlatforms, Risky: true, Where: "Seat screen, the Hand over my seat card (empties your seat at once after the seat code)"},
		// ---- Settings
		Target{ID: "fin.receipt_rules", Label: "Receipt rules", Screen: "fin-setup", Platforms: bothPlatforms, Where: "Categories & rules screen, the receipt rules (days to bring a receipt, the amount that needs one)"},
	)
}
