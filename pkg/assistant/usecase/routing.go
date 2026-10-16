package usecase

// Phrase routing: the first thing the Assistant tries when somebody says something in their own words.
//
// Everyday sentences ("add Kemi to Ops Rising", "wetin dey happen for parking", "who has read my broadcast") do not
// contain the words a flow's keyword list expects, and the older routers (keywords, intents, secretaryFirst,
// inventoryFirst) can take a sentence for the wrong task because it shares one word with it. This layer sits in front
// of them. It reads the sentence the way a person would: it tidies Nigerian English and common typos, notices whether
// the sentence names a PERSON, an OPERATION or a store ITEM, and then applies rules in order. The first rule that fits,
// for a flow this person is allowed to use, wins; if none fits, the older routers carry on exactly as before.
//
// A rule is: a pattern, the flows to try in order, optional "not" pattern, and an optional condition on what the
// sentence names. Rules live in routing_*.go files (one per area) and register themselves with addPhraseRules.
// Rules are only about WHERE a sentence goes; every action still shows its summary and waits for Yes.

import (
	"regexp"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// phraseCtx is what a rule's condition can ask about the sentence. Looking up names costs a query, so each answer
// is worked out only when a rule asks for it, and only once.
type phraseCtx struct {
	db    *gorm.DB
	actor userModel.Users
	norm  string
	toks  []string
	raw   string // the sentence as it was typed (amounts such as N15,000 are lost in the tidied form)

	person, op, item       *bool
	personOpts             int
	personHints            []model.Option
	opName                 string
}

func (c *phraseCtx) HasPerson() bool {
	if c.person == nil {
		consumed := map[string]bool{}
		id, opts := extractPerson(c.db, c.toks, c.norm, consumed)
		v := id != "" || len(opts) > 0
		c.person = &v
		c.personOpts = len(opts)
		c.personHints = opts
	}
	return *c.person
}

var genericOperationWords = map[string]bool{"operation": true, "operations": true, "event": true, "events": true, "programme": true, "program": true, "mission": true, "missions": true}

// HasOperation says whether the sentence names an operation (by its name) or says "the operation / the event".
func (c *phraseCtx) HasOperation() bool {
	if c.op == nil {
		v := false
		padded := " " + c.norm + " "
		var names []string
		c.db.Table("operations").Pluck("name", &names)
		for _, n := range names {
			nn := normalise(n)
			if nn != "" && strings.Contains(padded, " "+nn+" ") {
				v, c.opName = true, n
				break
			}
		}
		if !v {
			for _, t := range c.toks {
				if genericOperationWords[t] {
					v = true
					break
				}
			}
		}
		c.op = &v
	}
	return *c.op
}

// HasNamedOperation is true only when an operation is named, not just "the operation".
func (c *phraseCtx) HasNamedOperation() bool {
	c.HasOperation()
	return c.opName != ""
}

// HasItem says whether the sentence names a store item (vest, radio, torch...).
func (c *phraseCtx) HasItem() bool {
	if c.item == nil {
		_, ok := findItemIn(activeItems(c.db), c.toks)
		c.item = &ok
	}
	return *c.item
}

// phraseRule is one routing rule.
type phraseRule struct {
	re    *regexp.Regexp
	flows []string
	not   *regexp.Regexp
	when  func(c *phraseCtx) bool
}

var phraseRules []phraseRule

// addPhraseRules registers rules; they are tried in the order of registration (files sort by name, so routing_a*.go
// rules come before routing_b*.go rules). Within one file, put the more specific rule first.
func addPhraseRules(rules ...phraseRule) { phraseRules = append(phraseRules, rules...) }

// rule builds a rule from a pattern (already about the tidied sentence), the flows to try, and optional extras.
func rule(pattern string, flows ...string) phraseRule {
	return phraseRule{re: regexp.MustCompile(pattern), flows: flows}
}

func (r phraseRule) veto(pattern string) phraseRule {
	r.not = regexp.MustCompile(pattern)
	return r
}

func (r phraseRule) needs(cond func(c *phraseCtx) bool) phraseRule {
	r.when = cond
	return r
}

// everyday spellings and Nigerian English words, folded into the plain words the rules are written in.
var spokenWords = map[string]string{
	"wetin": "what", "wia": "where", "wheres": "where is", "whats": "what is", "whos": "who is", "hows": "how is",
	"dey": "is", "don": "has", "wahala": "problem", "wahalas": "problems", "abeg": "", "biko": "", "pls": "", "plz": "", "kindly": "",
	"sned": "send", "notis": "notice", "meting": "meeting", "mi": "my", "ad": "add", "checkin": "check in", "checkins": "check ins",
	"approv": "approve", "mesage": "message", "operaton": "operation", "opertion": "operation", "reciept": "receipt",
	"fone": "phone", "fones": "phones", "reste": "reset", "evryone": "everyone", "everybody": "everyone", "dem": "them", "pikin": "child", "sef": "",
}

// spoken tidies a normalised sentence for the rules.
func spoken(n string) string {
	toks := strings.Fields(n)
	out := make([]string, 0, len(toks))
	for _, t := range toks {
		if rep, ok := spokenWords[t]; ok {
			if rep != "" {
				out = append(out, rep)
			}
			continue
		}
		out = append(out, t)
	}
	s := strings.Join(out, " ")
	// whole words only ("someone donated" must not turn into "someonhasated")
	s = strings.ReplaceAll(" "+s+" ", " how far ", " how is ")
	s = strings.ReplaceAll(s, " make you ", " ")
	s = strings.ReplaceAll(s, " e don ", " has ")
	return strings.Join(strings.Fields(s), " ")
}

// phraseDecision routes a sentence by the registered rules. A rule with NO flows is a "stop" rule: the sentence is
// not a task at all (a how-to question, for example), so stop=true tells start() to skip the older routers and hand
// the person to the Guide. fl is nil when no rule fits (the older routers then carry on exactly as before).
func phraseDecision(db *gorm.DB, actor userModel.Users, text string) (fl *flowDef, stop bool) {
	n := spoken(normalise(text))
	if n == "" || len(phraseRules) == 0 {
		return nil, false
	}
	c := &phraseCtx{db: db, actor: actor, norm: n, toks: strings.Fields(n), raw: text}
	for _, r := range phraseRules {
		if !r.re.MatchString(n) || (r.not != nil && r.not.MatchString(n)) {
			continue
		}
		if r.when != nil && !r.when(c) {
			continue
		}
		if len(r.flows) == 0 {
			return nil, true
		}
		for _, id := range r.flows {
			f := findFlow(id)
			if f != nil && allowedFor(db, actor, f) {
				return f, false
			}
		}
	}
	return nil, false
}

// phraseFirst is phraseDecision for callers that only want the flow.
func phraseFirst(db *gorm.DB, actor userModel.Users, text string) *flowDef {
	fl, _ := phraseDecision(db, actor, text)
	return fl
}

// stopRule builds a rule that starts no task (the person is pointed to the Guide instead).
func stopRule(pattern string) phraseRule { return phraseRule{re: regexp.MustCompile(pattern)} }

// ---------------------------------------------------------------- the delete guard

var (
	deleteVerbs  = regexp.MustCompile(`\b(delete|wipe|erase|destroy|purge|wipe out|get rid of)\b`)
	deleteBroad  = regexp.MustCompile(`\b(everything|all|database|data|records|history|logs|accounts?|users?|incidents?|people|members?|files?)\b`)
	deleteTarget = regexp.MustCompile(`\b(broadcast|message|announcement)\b`)
)

// deleteGuard answers "delete ..." sentences that are not about an operation (those are offered as an archive by the
// operation flow) or a broadcast (offered as a recall). The Assistant never deletes: it says so, and says what it can do.
func deleteGuard(db *gorm.DB, actor userModel.Users, text string) (string, bool) {
	n := spoken(normalise(text))
	if !deleteVerbs.MatchString(n) {
		return "", false
	}
	if retireSentence(db, actor, text) { // the Guardian's "delete radio 001" is a retire: the item is hidden, nothing is erased
		return "", false
	}
	if msg, ok := financeDeleteAnswer(actor, n); ok { // nothing in the books is ever deleted: say how to put it right
		return msg, true
	}
	c := &phraseCtx{db: db, actor: actor, norm: n, toks: strings.Fields(n)}
	if deleteTarget.MatchString(n) { // "delete the broadcast" is a recall, handled by the broadcast rules
		return "", false
	}
	if c.HasOperation() && !deleteBroad.MatchString(n) { // "delete Harvest Night": the operation flow offers an archive
		return "", false
	}
	return "I never delete anything, because it cannot be undone. What I can do instead: archive an operation (it is hidden and keeps all its records), suspend a user, withdraw a letter or a record with a reason, or recall a broadcast nobody has read.", true
}
