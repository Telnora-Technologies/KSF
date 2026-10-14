package usecase

// The Finance Assistant: the official documents (receipt for money received, payment voucher for money paid out,
// advance slip for cash handed to a person). Finance holders only, like every other fin- flow.
//
//   fin-doc         issue a document ("give me the receipt for pastor john 50k", "reprint receipt KSF-2026-0004").
//                   Issuing is a recorded act (the first is the ORIGINAL, every later one a DUPLICATE and says so on
//                   the paper), so it shows a summary and waits for "Yes" like every other action.
//   fin-doc-show    look at a document and how often it was issued ("show me last receipt"). Changes nothing.
//   fin-doc-copies  "how many copies of receipt KSF-2026-0004 have been issued". Changes nothing.
//
// The PDF itself is opened in Finance > Documents (the Assistant says where); this file only decides WHICH entry
// is meant and records the issue through the Finance server (the Finance use case), which makes the same checks again.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	fieldTitles["doc_kind"] = "Document"
	fieldTitles["doc_ref"] = "Which one"
	for typo, word := range map[string]string{
		"vaucher": "voucher", "vouchar": "voucher", "vocher": "voucher", "voucer": "voucher", "vouche": "voucher", "voucha": "voucher", "vouchers": "vouchers",
		"slp": "slip", "sllip": "slip", "reciet": "receipt", "receip": "receipt", "receits": "receipts", "reciepts": "receipts", "reciept": "receipt",
		"reprit": "reprint", "reprnt": "reprint", "reprin": "reprint", "prnt": "print", "pirnt": "print",
		"duplcate": "duplicate", "dupliate": "duplicate", "duplicat": "duplicate", "dupicate": "duplicate",
	} {
		if _, exists := spokenWords[typo]; !exists && typo != word {
			spokenWords[typo] = word
		}
	}
}

var (
	docNumberRe   = regexp.MustCompile(`(?i)\b(ksf|pv|as)[\s-]*(20\d\d)[\s-]*(\d{1,5})\b`)
	docVoucherRe  = regexp.MustCompile(`\b(payment vouchers?|vouchers?)\b`)
	docSlipRe     = regexp.MustCompile(`\b(advance slips?|slips?)\b`)
	docReceiptRe  = regexp.MustCompile(`\breceipts?\b`)
	docHashRe     = regexp.MustCompile(`(?:^|\s)#\s?(\d{1,9})\b`)
	docFillerWord = toSet("give", "gave", "me", "us", "the", "a", "an", "print", "printed", "reprint", "issue", "reissue", "issued", "get", "need", "want", "i", "we", "please", "for", "of", "to", "by",
		"from", "on", "in", "at", "with", "and", "my", "our", "this", "that", "one", "it", "copy", "copies", "another", "duplicate", "second", "again", "receipt", "receipts", "voucher",
		"vouchers", "slip", "slips", "advance", "payment", "payments", "paid", "pay", "official", "document", "documents", "show", "see", "view", "open", "check", "look", "display",
		"download", "prepare", "make", "send", "last", "latest", "recent", "previous", "newest", "most", "kobo", "naira", "only", "how", "many", "times", "been", "have", "has", "are",
		"is", "was", "what", "which", "whats", "can", "could", "would", "kindly", "details", "status", "number", "no", "re", "generate", "produce", "also", "now", "just", "then", "bring", "find")
)

func docKindWord(kind string) string {
	switch kind {
	case "receipt":
		return "receipt"
	case "voucher":
		return "payment voucher"
	}
	return "advance slip"
}

// docKindFrom reads which document the words mean ("" when they do not say).
func docKindFrom(text string) string {
	if m := docNumberRe.FindStringSubmatch(text); m != nil {
		switch strings.ToLower(m[1]) {
		case "ksf":
			return "receipt"
		case "pv":
			return "voucher"
		}
		return "advance"
	}
	n := spoken(normalise(text))
	switch {
	case docVoucherRe.MatchString(n):
		return "voucher"
	case docSlipRe.MatchString(n):
		return "advance"
	case docReceiptRe.MatchString(n):
		return "receipt"
	}
	return ""
}

// docRef is what a sentence said about WHICH entry it means.
type docRef struct {
	number string // KSF-2026-0004 / PV-2026-0001 / AS-2026-0002
	hashID uint   // #12
	last   bool
	want   int64 // an amount in kobo, 0 when none was said
	words  []string
	amount string // the amount as it was typed, to rebuild the reference text
}

func parseDocRef(text string) docRef {
	var r docRef
	rest := text
	if loc := docNumberRe.FindStringSubmatchIndex(rest); loc != nil {
		seq, _ := strconv.Atoi(rest[loc[6]:loc[7]])
		r.number = fmt.Sprintf("%s-%s-%04d", strings.ToUpper(rest[loc[2]:loc[3]]), rest[loc[4]:loc[5]], seq)
		rest = strings.Join(strings.Fields(rest[:loc[0]]+" "+rest[loc[1]:]), " ")
	}
	if m := docHashRe.FindStringSubmatch(rest); m != nil {
		n, _ := strconv.ParseUint(m[1], 10, 32)
		r.hashID = uint(n)
		rest = strings.Join(strings.Fields(docHashRe.ReplaceAllString(rest, " ")), " ")
	}
	rest = dateWordsRe.ReplaceAllString(rest, " ")
	if m, ok := findMoney(rest, false); ok && m.Problem == "" && m.Kobo > 0 && (m.Marked || m.Kobo >= 10000) {
		r.want, r.amount = m.Kobo, m.Text
		rest = stripSpan(rest, m)
	}
	n := spoken(normalise(rest))
	r.last = lastWordRe.MatchString(n)
	for _, t := range strings.Fields(n) {
		if !docFillerWord[t] {
			r.words = append(r.words, t)
		}
	}
	return r
}

func (r docRef) empty() bool {
	return r.number == "" && r.hashID == 0 && !r.last && r.want == 0 && len(r.words) == 0
}

// text rebuilds the reference so Check can read it again.
func (r docRef) text() string {
	switch {
	case r.number != "":
		return r.number
	case r.hashID != 0:
		return "#" + strconv.Itoa(int(r.hashID))
	}
	var parts []string
	if r.last {
		parts = append(parts, "last")
	}
	parts = append(parts, r.words...)
	if r.amount != "" {
		parts = append(parts, r.amount)
	}
	return strings.Join(parts, " ")
}

type docCand struct {
	ID    uint
	Brief string
}

func tokenMatches(tok string, words []string) bool {
	for _, w := range words {
		if w == tok || fuzzyEq(w, tok) || (len(tok) >= 3 && strings.HasPrefix(w, tok)) {
			return true
		}
	}
	return false
}

func allTokensMatch(tokens []string, hay string) bool {
	words := strings.Fields(normalise(hay))
	for _, t := range tokens {
		if !tokenMatches(t, words) {
			return false
		}
	}
	return true
}

// docCandidates lists the entries a reference could mean, newest first.
func docCandidates(act userModel.Users, kind string, r docRef) ([]docCand, error) {
	var out []docCand
	switch kind {
	case "receipt", "voucher":
		lk := "income"
		if kind == "voucher" {
			lk = "expense"
		}
		page, err := finUsecase.ListLedger(act, finUsecase.LedgerFilter{Kind: lk, Limit: 200})
		if err != nil {
			return nil, err
		}
		for _, e := range page.Items {
			if e.Reversed {
				continue
			}
			if r.want > 0 && e.AmountKobo != r.want {
				continue
			}
			if !allTokensMatch(r.words, e.Counterparty+" "+e.CategoryName+" "+e.Note+" "+e.Reference+" "+e.ProjectName) {
				continue
			}
			who := strings.TrimSpace(e.Counterparty)
			brief := fmt.Sprintf("#%d %s ", e.ID, e.Amount)
			if kind == "receipt" {
				brief = fmt.Sprintf("%s (#%d) %s from %s", e.ReceiptNumber, e.ID, e.Amount, who)
			} else {
				brief += "to " + who
			}
			out = append(out, docCand{ID: e.ID, Brief: brief + " on " + prettyDay(e.OccurredOn)})
		}
	default:
		list, err := finUsecase.ListAdvances(act, finUsecase.AdvanceFilter{})
		if err != nil {
			return nil, err
		}
		for _, a := range list {
			if a.Status == "cancelled" {
				continue
			}
			if r.want > 0 && a.AmountKobo != r.want {
				continue
			}
			if !allTokensMatch(r.words, a.PersonName+" "+a.Purpose+" "+a.Note) {
				continue
			}
			out = append(out, docCand{ID: a.ID, Brief: fmt.Sprintf("#%d %s advance to %s on %s", a.ID, a.Amount, a.PersonName, prettyDay(a.GivenOn))})
		}
	}
	return out, nil
}

// findDocSubject works out which entry the words mean. The kind may be corrected by a printed number.
func findDocSubject(act userModel.Users, kind, ref string) (string, uint, error) {
	r := parseDocRef(ref)
	if r.empty() {
		return kind, 0, errors.New("Tell me which one: its number like KSF-2026-0004, “the last receipt”, or who it was for, like “Pastor John 50k”.")
	}
	if r.number != "" {
		found, ok, err := finUsecase.FindDocumentByNumber(act, r.number)
		if err != nil {
			return kind, 0, err
		}
		if !ok {
			if strings.HasPrefix(r.number, "KSF-") {
				return kind, 0, fmt.Errorf("I cannot find a receipt numbered %s.", r.number)
			}
			return kind, 0, fmt.Errorf("I cannot find a document numbered %s. Payment vouchers and advance slips only get their number when they are first issued.", r.number)
		}
		if kind != "" && kind != found.Kind {
			return kind, 0, fmt.Errorf("%s is %s, not %s.", r.number, withArticle(docKindWord(found.Kind)), withArticle(docKindWord(kind)))
		}
		return found.Kind, found.SubjectID, nil
	}
	if kind == "" {
		return kind, 0, errors.New("Is it a receipt, a payment voucher or an advance slip?")
	}
	if r.hashID != 0 {
		if _, err := finUsecase.PreviewDocument(act, kind, r.hashID); err != nil {
			return kind, 0, err
		}
		return kind, r.hashID, nil
	}
	cands, err := docCandidates(act, kind, r)
	if err != nil {
		return kind, 0, err
	}
	if len(cands) == 0 {
		return kind, 0, fmt.Errorf("I could not find %s like that. Say its number (like KSF-2026-0004 or #12), or “the last %s”.", withArticle(docKindWord(kind)), docKindWord(kind))
	}
	if len(cands) > 1 && !r.last {
		var lines []string
		for i, c := range cands {
			if i >= 4 {
				break
			}
			lines = append(lines, c.Brief)
		}
		return kind, 0, fmt.Errorf("More than one %s fits: %s. Say the number of the one you mean, like #%d.", docKindWord(kind), strings.Join(lines, "; "), cands[0].ID)
	}
	return kind, cands[0].ID, nil
}

func withArticle(w string) string {
	if w != "" && strings.ContainsRune("aeiou", rune(w[0])) {
		return "an " + w
	}
	return "a " + w
}

// ---------------------------------------------------------------- the questions

func docKindField() fieldDef {
	return fieldDef{
		Key: "doc_kind", Kind: model.KindChoice, Prompt: "Which document: a receipt (money received), a payment voucher (money paid out) or an advance slip (cash given to a person)?",
		Why: "The three papers are made from different entries, so I must know which one you want.",
		Options: func(*gorm.DB, fields) []model.Option {
			return []model.Option{{Value: "receipt", Label: "Receipt"}, {Value: "voucher", Label: "Payment voucher"}, {Value: "advance", Label: "Advance slip"}}
		},
		Match: noMatch,
		Resolve: func(db *gorm.DB, f fields, typed string) (string, bool) {
			if k := docKindFrom(typed); k != "" {
				return k, true
			}
			return "", false
		},
	}
}

func docRefField() fieldDef {
	return fieldDef{
		Key: "doc_ref", Kind: model.KindText, Prompt: "Which one? Say its number like KSF-2026-0004, “the last receipt”, or who it was for, like “Pastor John 50k”.",
		Why: "I must be sure which entry the paper is made from. Papers are never made from a guess.",
		Check: func(db *gorm.DB, v string, f fields) (string, error) {
			kind, id, err := findDocSubject(finActor(db, f), f["doc_kind"], v)
			if err != nil {
				return "", err
			}
			if f["doc_kind"] == "" {
				f["doc_kind"] = kind // a printed number says which kind it is
			}
			return "#" + strconv.Itoa(int(id)), nil
		},
	}
}

func docFields() []fieldDef { return []fieldDef{docKindField(), docRefField()} }

func preDoc(flowID string) func(db *gorm.DB, text string, f fields) []string {
	return func(db *gorm.DB, text string, f fields) []string {
		fl := findFlow(flowID)
		var said []string
		if kind := docKindFrom(text); kind != "" {
			finSet(db, fl, f, "doc_kind", kind, true, true)
		}
		if r := parseDocRef(text); !r.empty() {
			if good, msg := finSet(db, fl, f, "doc_ref", r.text(), false, true); !good && msg != "" {
				said = append(said, msg)
			}
		}
		return said
	}
}

func docSubject(f fields) (string, uint) {
	id, _ := entryRefID(f["doc_ref"])
	return f["doc_kind"], id
}

func partyWord(kind string) string {
	switch kind {
	case "receipt":
		return "from"
	}
	return "to"
}

// ---------------------------------------------------------------- the flows

func financeDocFlows() []flowDef {
	return []flowDef{docIssueFlow(), docShowLookup(), docCopiesLookup()}
}

func copiesWords(n int) string {
	switch n {
	case 0:
		return "It has not been issued yet."
	case 1:
		return "It has been issued once (the original)."
	case 2:
		return "It has been issued twice: the original and 1 duplicate."
	}
	return fmt.Sprintf("It has been issued %d times: the original and %d duplicates.", n, n-1)
}

func docLine(v finUsecase.DocView) string {
	num := "(not numbered yet)"
	if v.Number != nil {
		num = *v.Number
	}
	return fmt.Sprintf("%s %s: %s %s %s, dated %s", strings.ToUpper(docKindWord(v.Kind)[:1])+docKindWord(v.Kind)[1:], num, v.Amount, partyWord(v.Kind), v.PartyName, prettyDay(v.Date))
}

func docIssueFlow() flowDef {
	fl := flowDef{
		ID: "fin-doc", Title: "Give out a receipt, voucher or advance slip", Who: financeWho,
		Keywords: []string{"print a receipt", "reprint a receipt", "payment voucher", "advance slip", "give me the receipt"},
		Fields:   docFields(),
		Pre:      preDoc("fin-doc"),
	}
	fl.Summary = func(db *gorm.DB, f fields) []string {
		kind, id := docSubject(f)
		v, err := finUsecase.PreviewDocument(finActor(db, f), kind, id)
		if err != nil {
			return []string{"I cannot read that entry: " + err.Error()}
		}
		lines := []string{"Issue " + docLine(v) + "."}
		if v.Number == nil {
			lines = append(lines, "It gets the next "+map[string]string{"voucher": "PV", "advance": "AS"}[kind]+" number when it is issued.")
		}
		switch v.Status {
		case "original":
			lines = append(lines, "This is the first time, so it is the ORIGINAL.")
		case "duplicate":
			lines = append(lines, fmt.Sprintf("It was issued %d time(s) before, so this will be marked DUPLICATE - copy %d on the paper.", v.CopiesIssued, v.CopyNo))
		case "cancelled":
			lines = append(lines, "That entry was reversed ("+v.Reversed.Reason+", "+prettyDay(v.Reversed.Date)+"), so the paper will say CANCELLED. Check you really want it.")
		}
		return append(lines, "The issue is recorded in Finance with your name. Nothing in the books changes.")
	}
	fl.Execute = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
		kind, id := docSubject(f)
		v, err := finUsecase.IssueDocument(actor, kind, id, "")
		if err != nil {
			return result{}, err
		}
		f["done_copy"] = strconv.Itoa(v.CopyNo)
		f["done_number"] = ""
		if v.Number != nil {
			f["done_number"] = *v.Number
		}
		how := "It is the ORIGINAL."
		switch v.Status {
		case "duplicate":
			how = fmt.Sprintf("It is a DUPLICATE (copy %d), and the paper says so.", v.CopyNo)
		case "cancelled":
			how = "It is marked CANCELLED, because the entry was reversed."
		}
		return result{Messages: []string{
			fmt.Sprintf("Issued %s %s (%s %s %s). %s", docKindWord(kind), f["done_number"], v.Amount, partyWord(kind), v.PartyName, how),
			"Open Finance > Documents to print it.",
		}}, nil
	}
	fl.Verify = func(db *gorm.DB, actor userModel.Users, f fields) []string {
		kind, id := docSubject(f)
		v, err := finUsecase.PreviewDocument(actor, kind, id)
		if err != nil {
			return []string{"Problem: I cannot read that entry any more."}
		}
		want, _ := strconv.Atoi(f["done_copy"])
		if v.CopiesIssued < want {
			return []string{fmt.Sprintf("Problem: the record shows %d issue(s), I expected at least %d.", v.CopiesIssued, want)}
		}
		return []string{fmt.Sprintf("%s %s now shows %d issue(s) in the record.", docKindWord(kind), f["done_number"], v.CopiesIssued)}
	}
	fl.Explain = func(db *gorm.DB, f fields) []string {
		return []string{"The first time a paper is issued it is the original. Every later time it is a duplicate and the paper says DUPLICATE with its copy number, so a paper cannot be passed off twice.",
			"If the entry was reversed, the paper says CANCELLED with the reason. Numbers are never given twice and never changed.",
			"Issuing writes only to Finance's own trail (who and when). The books and the money do not change."}
	}
	return fl
}

func docShowLookup() flowDef {
	return flowDef{
		ID: "fin-doc-show", Title: "Look at a receipt, voucher or advance slip", Who: financeWho,
		Fields: docFields(),
		Pre:    preDoc("fin-doc-show"),
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			kind, id := docSubject(f)
			v, err := finUsecase.PreviewDocument(actor, kind, id)
			if err != nil {
				return result{}, err
			}
			msgs := []string{docLine(v) + ". " + copiesWords(v.CopiesIssued)}
			if v.Reversed != nil {
				msgs = append(msgs, "The entry was reversed ("+v.Reversed.Reason+", "+prettyDay(v.Reversed.Date)+"), so it would print as CANCELLED.")
			}
			msgs = append(msgs, "I only looked; nothing was issued. To print it, open Finance > Documents, or say “reprint it”.")
			return result{Messages: msgs}, nil
		},
	}
}

func docCopiesLookup() flowDef {
	return flowDef{
		ID: "fin-doc-copies", Title: "How many copies were issued", Who: financeWho,
		Fields: docFields(),
		Pre:    preDoc("fin-doc-copies"),
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			kind, id := docSubject(f)
			v, err := finUsecase.PreviewDocument(actor, kind, id)
			if err != nil {
				return result{}, err
			}
			num := "that " + docKindWord(kind)
			if v.Number != nil {
				num = docKindWord(kind) + " " + *v.Number
			}
			var msg string
			switch v.CopiesIssued {
			case 0:
				msg = "The " + num + " has not been issued yet."
			case 1:
				msg = "The " + num + " has been issued once (the original)."
			default:
				msg = fmt.Sprintf("The %s has been issued %d times: the original and %d duplicate(s).", num, v.CopiesIssued, v.CopiesIssued-1)
			}
			if len(v.IssuedByNames) > 0 {
				msg += " Issued by " + joinWords(v.IssuedByNames) + "."
			}
			return result{Messages: []string{msg}}, nil
		},
	}
}
