package usecase

// Spellings people really type for the money words, folded into the plain words the Finance rules are written in.
// (Whole words only; see spokenWords in routing.go.)

func init() {
	for typo, word := range map[string]string{
		"payed": "paid", "paymnt": "payment", "paymant": "payment", "pament": "payment", "paymet": "payment", "paiment": "payment", "payments": "payments",
		"recieved": "received", "recived": "received", "receved": "received", "recieve": "receive", "recieving": "receiving", "recive": "receive",
		"advnace": "advance", "advnce": "advance", "advnc": "advance", "advanse": "advance", "adavnce": "advance", "advence": "advance", "advanc": "advance", "advances": "advances",
		"budjet": "budget", "bugdet": "budget", "budgt": "budget", "buget": "budget", "budjets": "budgets",
		"balanse": "balance", "balence": "balance", "balans": "balance", "ballance": "balance",
		"transfar": "transfer", "tranfer": "transfer", "trasfer": "transfer", "transer": "transfer", "transfr": "transfer",
		"withdrawl": "withdrawal", "witdraw": "withdraw", "withdrew": "withdraw", "deposite": "deposit", "depositted": "deposited", "depost": "deposit",
		"expence": "expense", "expences": "expenses", "expens": "expense", "expences,": "expenses",
		"recepit": "receipt", "receit": "receipt", "recipt": "receipt", "recipts": "receipts", "recepits": "receipts",
		"allocaton": "allocation", "alocation": "allocation", "alocate": "allocate", "allocashun": "allocation",
		"reverce": "reverse", "revers": "reverse", "reveres": "reverse", "reversal": "reverse",
		"retier": "retire", "retaire": "retire", "retird": "retired", "retirment": "retirement",
		"acount": "account", "accout": "account", "acounts": "accounts", "accont": "account",
		"catgory": "category", "categry": "category", "catagory": "category", "projet": "project", "proyect": "project",
		"warnig": "warning", "warnigs": "warnings", "wrning": "warning", "warnning": "warning",
		"spnt": "spent", "spnet": "spent", "spend": "spend", "fule": "fuel", "feul": "fuel",
		"naria": "naira", "nara": "naira", "nira": "naira",
		"offerin": "offering", "donashun": "donation", "donasion": "donation", "donaton": "donation",
		"overdu": "overdue", "overdew": "overdue", "forcast": "forecast", "forecost": "forecast",
		"summry": "summary", "sumary": "summary", "ledgar": "ledger", "leger": "ledger",
		"whoo": "who", "stepard": "steward", "stewad": "steward", "proposel": "proposal", "propsal": "proposal", "handovr": "handover",
	} {
		if _, exists := spokenWords[typo]; !exists && typo != word {
			spokenWords[typo] = word
		}
	}
}
