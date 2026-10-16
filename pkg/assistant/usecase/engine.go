package usecase

// The KSF Assistant's step engine. Each action (a "flow") is a list of questions. The engine asks the
// next unanswered one, validates every answer, then shows a summary and acts only after "Yes". The
// app keeps the answers and sends them back every time, so the server holds no conversation state and
// re-checks every answer again before it acts.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	insightsModel "github.com/ksf-service/pkg/insights/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

type fields = map[string]string

// fieldDef is one question of a flow.
type fieldDef struct {
	Key      string
	Kind     string
	Prompt   string
	Optional bool
	// SkipLabel is the label of the "skip" button of an optional question.
	SkipLabel string
	// Options lists the buttons of a choice question (and the quick buttons of a date question).
	Options func(db *gorm.DB, f fields) []model.Option
	// Check validates a value and returns its normal form (a date as 2026-10-12, a time as 08:00).
	Check func(db *gorm.DB, value string, f fields) (string, error)
	// When, if set, says whether this question applies given the answers so far.
	When func(f fields) bool
	// Default is the answer taken when a sentence did not mention this question (look-ups only): it
	// is not asked. Opened from the menu, with no sentence, the question is asked as usual.
	Default string
	// Match, if set, lists the choices a typed name is matched against (more than the buttons shown).
	Match func(db *gorm.DB, f fields) []model.Option
	// Silent questions are never asked: they are filled only from the sentence or from what the
	// conversation already settled (a team filter, for example).
	Silent bool
	// Why says, in plain words, why this question is asked (shown when the person taps "Why?").
	Why string
	// PromptFor, if set, writes the question from the answers so far (it replaces Prompt).
	PromptFor func(db *gorm.DB, f fields) string
	// Resolve, if set, reads a typed reply to a choice question that is not one of the buttons ("cash", "the
	// bank", "october") and returns the value of the choice it means.
	Resolve func(db *gorm.DB, f fields, typed string) (string, bool)
	// Auto, if set, fills an unanswered question quietly when the answer can be worked out from what is already
	// known (the usual account for a payee). It never runs again for a question the person chose to change.
	Auto func(db *gorm.DB, f fields) (string, bool)
}

// result is what an action reports when it has been carried out.
type result struct {
	Messages []string
	Secret   string
	Follow   []model.Option
	Charts   []insightsModel.Chart
}

// flowDef is one thing the Assistant can do or look up.
type flowDef struct {
	ID       string
	Title    string
	Keywords []string
	Fields   []fieldDef
	// Summary lines shown before an action is carried out (actions only).
	Summary func(db *gorm.DB, f fields) []string
	// Execute carries the action out (actions only).
	Execute func(db *gorm.DB, actor userModel.Users, f fields) (result, error)
	// Lookup answers a question without changing anything (look-ups only).
	Lookup func(db *gorm.DB, actor userModel.Users, f fields) (result, error)
	// Pre, if set, reads the typed sentence for answers the general reader does not know (a quantity and a
	// thing's name, for example) and fills them into f; it returns what it understood, to be shown.
	Pre func(db *gorm.DB, text string, f fields) []string
	// Who says which people may use this. Left empty it is Admin only, so a flow written for the
	// Admin can never be reached by anyone else by accident. The server checks it on every message.
	Who func(db *gorm.DB, actor userModel.Users) bool
	// Explain, if set, gives the reasons behind the summary (the facts and rules used), for "Why?".
	Explain func(db *gorm.DB, f fields) []string
	// Verify, if set, reads the record again after the action and returns what is really saved (lines
	// starting "Problem:" mean the saved record does not match what was asked). Actions only.
	Verify func(db *gorm.DB, actor userModel.Users, f fields) []string
	// Sensitive look-ups (where someone is, who someone is) are written to the audit log when used.
	Sensitive bool
}

var flows []flowDef

func findFlow(id string) *flowDef {
	for i := range flows {
		if flows[i].ID == id {
			return &flows[i]
		}
	}
	return nil
}

// allowedFor says whether this person may use the flow (Admin only unless the flow says otherwise).
func allowedFor(db *gorm.DB, actor userModel.Users, fl *flowDef) bool {
	if fl == nil {
		return false
	}
	if fl.Who == nil {
		return userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN)
	}
	return fl.Who(db, actor)
}

// flowsFor is the flows this person may use.
func flowsFor(db *gorm.DB, actor userModel.Users) []flowDef {
	out := make([]flowDef, 0, len(flows))
	for i := range flows {
		if allowedFor(db, actor, &flows[i]) {
			out = append(out, flows[i])
		}
	}
	return out
}

// ---------------------------------------------------------------- entry point

// Message handles one message from anyone signed in. What they are offered, and what the server
// lets them do, depends on their role (see flowDef.Who).
func Message(actor userModel.Users, in model.Request) (model.Response, error) {
	db := database.GetDB()
	in = tidyRequest(in)
	if tooFast(actor.ID) {
		return model.Response{}, errors.New("you are sending messages very fast: please wait a moment and try again")
	}
	f := cleanFields(in.Fields)
	withActor(f, actor)
	// Memory and banked plans are kept per person AND hat (see convoKey): nothing remembered under one hat is ever
	// used under another, and two devices on different hats do not wipe each other's.
	// Spoken or hurried words are tidied first (fillers, "comma", number words), so typing and speech behave alike.
	in.Answer = cleanSpoken(db, in.Flow, in.Answer)
	if resp, blocked := financeDeviceGate(db, actor, in); blocked {
		return resp, nil
	}
	if in.Flow == "" {
		return start(db, actor, in), nil
	}
	fl := findFlow(in.Flow)
	if fl == nil {
		return model.Response{}, errors.New("I do not know that action")
	}
	if !allowedFor(db, actor, fl) {
		// A refused try is written down: someone asked for something their role cannot do.
		auditFlow(fl.ID, actor, "assistant_refused", "asked the KSF Assistant for something their role cannot do: "+fl.Title)
		if isFinanceFlow(fl.ID) { // nobody outside Finance may learn that this exists
			return model.Response{}, errors.New("I do not know that action")
		}
		return model.Response{}, errors.New("that is not something your role can do")
	}
	return advance(db, actor, fl, f, in), nil
}

// withActor stamps who is asking into the answers on every message (overwriting anything the app sent),
// so a question's list of choices can be limited to that person's own operations. The server
// re-checks the person again when it carries an action out.
//
// The hat (the role the person is acting as) is stamped in the same way, and always overwritten, so it cannot be
// changed by the app's answers. It is part of the answers the one-time Yes ticket is made from, so a Yes shown
// under one hat can never be used under another. With no hat the key is absent and everything is as before.
func withActor(f fields, actor userModel.Users) {
	f["actor_id"] = strconv.FormatUint(uint64(actor.ID), 10)
	if actor.ActingRole != "" {
		f["acting_role"] = string(actor.ActingRole)
	} else {
		delete(f, "acting_role")
	}
}

// actorOf rebuilds the asker from the stamped answers: who, and in which hat. Roles are NOT loaded here; the
// places that need them load them with GetRoles, which keeps only the hat's role.
func actorOf(f fields) userModel.Users {
	id, _ := num(f["actor_id"])
	return userModel.Users{ID: id, ActingRole: userModel.Role(f["acting_role"])}
}

var fieldKey = regexp.MustCompile(`^[a-z_]{1,30}$`)

// cleanFields keeps only well-formed answers: the app is not trusted to send sensible data.
func cleanFields(in map[string]string) fields {
	out := fields{}
	for k, v := range in {
		if len(out) >= model.MaxFields {
			break
		}
		if !fieldKey.MatchString(k) || len(v) > model.MaxValueBytes {
			continue
		}
		out[k] = strings.TrimSpace(v)
	}
	return out
}

func menu(db *gorm.DB, actor userModel.Users) []model.Option {
	mine := flowsFor(db, actor)
	opts := make([]model.Option, 0, len(mine))
	admin := isAdmin(actor)
	secretary := secUsecase.IsSecretary(actor)
	finOnly := financeOnly(db, actor)
	for _, fl := range mine {
		// The Admin keeps a short menu: the Secretariat is the Secretary's work, so only "my actions" is offered.
		if admin && strings.HasPrefix(fl.ID, "sec-") && fl.ID != "sec-my-actions" {
			continue
		}
		// The two walls are plain refusals reached only by asking; they are never a button.
		if fl.ID == "me-transport-refused" || fl.ID == "sec-refused" {
			continue
		}
		// The analytics have two entry points on the menu; "why did it change" is reached by typing or a follow-up.
		if fl.ID == "ins-why" || strings.HasPrefix(fl.ID, "adm-") {
			continue
		}
		// A person who is only in Finance sees only Finance buttons (and "Teach me"): no equipment, check-ins or Secretariat.
		if finOnly && !isFinanceFlow(fl.ID) && fl.ID != "tutor-menu" {
			continue
		}
		// Finance (the Faithful Steward): only the few entry points on its own menu; nothing of it for anyone else.
		if isFinanceFlow(fl.ID) && !financeMenuFlow(fl.ID) {
			continue
		}
		// The agent-style flows (adm-, sec2-, inv2-) are reached by saying what is wanted, never as extra menu buttons.
		if strings.HasPrefix(fl.ID, "sec2-") || strings.HasPrefix(fl.ID, "inv2-") || (admin && strings.HasPrefix(fl.ID, "adm-")) {
			continue
		}
		// The tutor has one entry point on the menu ("Teach me", not on the Admin short menu); starting, steering and progress are reached by saying so or by its follow-up buttons.
		if strings.HasPrefix(fl.ID, "tutor-") && (fl.ID != "tutor-menu" || admin) {
			continue
		}
		// What is addressed to everyone is offered by the opening lines, not as extra buttons for every role.
		if !secretary && (fl.ID == "sec-reply" || fl.ID == "sec-done" || fl.ID == "sec-my-invites" || fl.ID == "sec-find") {
			continue
		}
		// The Admin can do everything the Guardian can by typing it, but the store's many flows are not all
		// listed on the Admin's menu: two entry points are enough.
		if admin && strings.HasPrefix(fl.ID, "inv-") && fl.ID != "inv-low" && fl.ID != "inv-stock" {
			continue
		}
		opts = append(opts, model.Option{Value: fl.ID, Label: fl.Title, Flow: fl.ID})
	}
	return opts
}

// start works out what the Admin wants from the first thing they typed, or offers the menu.
func start(db *gorm.DB, actor userModel.Users, in model.Request) model.Response {
	resp := model.Response{Messages: []string{}, Fields: fields{}, Done: true}
	text := strings.TrimSpace(in.Answer)
	if text == "" {
		forgetFor(actor) // opening the Assistant afresh starts a new conversation (under this hat only)
		return opening(db, actor)
	}
	mem, haveMem := recall(keyOf(actor))
	// Several tasks in one sentence ("plan a meeting and send a notice"): do them one at a time, each confirmed.
	var planRest, planIntro []string
	batch := false
	if in.Fields["plan_mode"] != "batch" { // a step of a plan already under way is one task, not a new plan
		if parts := splitPlan(db, actor, text); len(parts) >= 2 {
			planRest, text = parts[1:], parts[0]
			batch = batchable(db, actor, parts)
			if batch {
				planIntro = []string{fmt.Sprintf("I can do these %d things. I will ask what I still need for each, then you check them all and say Yes once:", len(parts))}
			} else {
				planIntro = []string{fmt.Sprintf("I can do these %d things, one after the other. I will ask you to confirm each one:", len(parts))}
			}
			for i, p := range parts {
				if pf := pickFlow(db, actor, p); pf != nil {
					planIntro = append(planIntro, fmt.Sprintf("%d. %s", i+1, strings.TrimRight(pf.Title, "?.")))
				}
			}
		}
	}
	// A sentence about the store ("where is radio 14", "how many vests") belongs to the Guardian's flows, not
	// to the person or incident look-ups that share its words.
	// "delete ..." is answered at once: the Assistant never deletes (see deleteGuard).
	if msg, guarded := deleteGuard(db, actor, text); guarded {
		resp.Messages = []string{msg}
		resp.Menu = menu(db, actor)
		return resp
	}
	// Everyday phrasing first (see routing.go), then the older routers.
	fl, stop := phraseDecision(db, actor, text)
	if fl == nil && !stop {
		fl = inventoryFirst(db, actor, text)
	}
	if fl == nil && !stop {
		if fl = intentFirst(db, actor, text); fl == nil {
			fl = secretaryFirst(db, actor, text)
		}
	}
	if fl == nil && !stop {
		fl = matchFlow(db, actor, text)
	}
	if fl == nil && !stop {
		fl = inferFlow(db, text)
	}
	// Something that exists but is not for this person's role: say so plainly, offer what is.
	if fl == nil && !stop {
		if other := matchFlowIn(allFlowPtrs(), text); other != nil {
			resp.Messages = []string{"I cannot do that one for your role. Here is what I can do for you:"}
			resp.Menu = menu(db, actor)
			return resp
		}
	}
	if fl != nil && !allowedFor(db, actor, fl) {
		resp.Messages = []string{"I cannot do that one for your role. Here is what I can do for you:"}
		resp.Menu = menu(db, actor)
		return resp
	}
	// Money talk from anybody outside Finance: the one plain refusal, with no flow name and nothing else.
	if fl != nil && fl.ID == "fin-refused" {
		resp.Messages = []string{financeRefusal}
		resp.Menu = menu(db, actor)
		return resp
	}
	// "and traffic only?", "what about yesterday?": a short follow-up to the last look-up.
	followUp := false
	if fl == nil && haveMem && !stop {
		// The role is checked again: what someone could do 20 minutes ago is not proof of what they may do now.
		if cand := followUpFlow(db, mem, text); cand != nil && allowedFor(db, actor, cand) {
			fl, followUp = cand, true
		}
	}
	// Two or more teams named in one sentence: it is the several-teams action.
	if fl != nil && fl.ID == "add-roster" && len(rolesIn(strings.Fields(normalise(text)))) >= 2 {
		if multi := findFlow("add-to-teams"); multi != nil {
			fl = multi
		}
	}
	if fl != nil {
		f := fields{}
		withActor(f, actor)
		if len(planRest) > 0 {
			f["plan_next"] = encodePlan(planRest)
			if batch {
				f["plan_mode"] = "batch"
			}
		}
		// A later step of a batched plan carries the plan along (set before its questions, so it is banked, not confirmed).
		for _, k := range planKeys {
			if v := in.Fields[k]; v != "" && len(v) <= model.MaxValueBytes {
				f[k] = v
			}
		}
		pre := append(planIntro, "OK: "+strings.TrimRight(fl.Title, "?.")+".")
		// Nothing here ever deletes. Offer the safe, undoable alternative instead.
		if fl.ID == "change-operation" && strings.Contains(normalise(text), "delete") {
			pre = []string{"I do not delete operations, because that cannot be undone. I can archive it instead: it is hidden and keeps all its records."}
			f["action"] = "archive"
		}
		// Read the whole sentence: fill in everything it already says (people, operation, team,
		// dates, times), so only what is missing is asked.
		u := understand(db, fl, text, f)
		if line := u.describe(); line != "" {
			pre = append(pre, line)
		}
		if fl.Pre != nil {
			pre = append(pre, fl.Pre(db, text, f)...)
		}
		// What the conversation already settled (the operation, the person, the team, the period)
		// fills what the sentence left out when it says "them", "his", "again", "and traffic only".
		if haveMem && (followUp || refersBack(text)) {
			if said := fillFromMemory(db, fl, f, mem, followUp); len(said) > 0 {
				pre = append(pre, "From what we were just talking about: "+strings.Join(said, "; ")+".")
			}
		}
		// Look-up questions the sentence did not mention take their usual answer (all operations, today).
		for _, fd := range fl.Fields {
			if _, set := f[fd.Key]; !set && fd.Default != "" && applies(fd, f) {
				f[fd.Key] = fd.Default
			}
		}
		first := advance(db, actor, fl, f, model.Request{})
		// A name that could be several people: offer them as buttons straight away.
		if first.Ask != nil {
			hints := u.hints[first.Ask.Field]
			if len(hints) == 0 && first.Ask.Field == "holder" && f["holder_ask"] == "1" { // set by the flow's own reading of the sentence
				_, hints = possessiveHints(db, text)
			}
			if len(hints) > 0 && first.Ask.Kind == model.KindPerson {
				first.Ask.Options = hints
				pre = append(pre, whichPersonLine(hints))
			}
		}
		first.Messages = append(pre, first.Messages...)
		return first
	}
	// Money talk from anyone outside Finance gets the one plain refusal (and is never saved as a question).
	if financeBlocked(actor, text) {
		resp.Messages = []string{financeRefusal}
		resp.Menu = menu(db, actor)
		return resp
	}
	// Not an Assistant thing: hand over to the Guide, which knows the how-to steps. If nobody knows,
	// the question is saved (for the Admin to see what people ask) instead of a dead end.
	if !isAdmin(actor) {
		if msgs, handled := handOverToGuide(actor, text); handled {
			resp.Messages = msgs
			resp.Menu = menu(db, actor)
			return resp
		}
	}
	resp.Messages = []string{"I did not quite understand that. Here is what I can do:"}
	resp.Menu = menu(db, actor)
	return resp
}

func normalise(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		switch {
		case r == '\'' || r == '’':
			continue
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
		default:
			b.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// matchFlow picks the action whose keywords best fit what was typed (nil if none fits well).
func matchFlow(db *gorm.DB, actor userModel.Users, text string) *flowDef {
	var mine []*flowDef
	for i := range flows {
		if allowedFor(db, actor, &flows[i]) {
			mine = append(mine, &flows[i])
		}
	}
	return matchFlowIn(mine, text)
}

func allFlowPtrs() []*flowDef {
	out := make([]*flowDef, 0, len(flows))
	for i := range flows {
		if isFinanceFlow(flows[i].ID) { // "I cannot do that for your role" would tell a stranger that Finance exists
			continue
		}
		out = append(out, &flows[i])
	}
	return out
}

func matchFlowIn(list []*flowDef, text string) *flowDef {
	toks := canonTokens(text)
	padded := " " + strings.Join(toks, " ") + " "
	var best *flowDef
	bestScore := 0
	for _, fl := range list {
		score := 0
		for _, k := range fl.Keywords {
			kn := strings.Join(canonTokens(k), " ")
			if kn != "" && strings.Contains(padded, " "+kn+" ") {
				score += 3 + len(strings.Fields(kn))
			}
		}
		if score > bestScore {
			best, bestScore = fl, score
		}
	}
	if bestScore >= 3 {
		return best
	}
	// Nothing matched exactly: forgive typos ("creat an operashun", "archived the operation").
	for _, fl := range list {
		score := 0
		for _, k := range fl.Keywords {
			kt := canonTokens(k)
			if len(kt) == 0 {
				continue
			}
			all := true
			for _, w := range kt {
				if !containsWord(toks, w) {
					all = false
					break
				}
			}
			// a single short word is too easy to hit by accident: only long ones count alone
			if all && (len(kt) > 1 || len([]rune(kt[0])) >= 6) {
				score += 2 + len(kt)
			}
		}
		if score > bestScore {
			best, bestScore = fl, score
		}
	}
	if bestScore < 3 {
		return nil
	}
	return best
}

// ---------------------------------------------------------------- advancing a flow

func applies(fd fieldDef, f fields) bool { return fd.When == nil || fd.When(f) }

func pendingField(fl *flowDef, f fields) *fieldDef {
	for i := range fl.Fields {
		fd := &fl.Fields[i]
		if !applies(*fd, f) || fd.Silent {
			continue
		}
		if _, ok := f[fd.Key]; !ok {
			return fd
		}
	}
	return nil
}

func yesNoOptions() []model.Option {
	return []model.Option{{Value: "yes", Label: "Yes"}, {Value: "no", Label: "No"}}
}

func askFor(db *gorm.DB, fd fieldDef, f fields) *model.Ask {
	ask := &model.Ask{Field: fd.Key, Kind: fd.Kind, Prompt: fd.Prompt, Optional: fd.Optional}
	if fd.PromptFor != nil {
		ask.Prompt = fd.PromptFor(db, f)
	}
	switch fd.Kind {
	case model.KindYesNo:
		ask.Options = yesNoOptions()
	case model.KindChoice, model.KindDate, model.KindPerson:
		if fd.Options != nil {
			ask.Options = fd.Options(db, f)
		}
	}
	if fd.Optional && fd.SkipLabel != "" {
		ask.Options = append(ask.Options, model.Option{Value: model.Skip, Label: fd.SkipLabel})
	}
	return ask
}

// apply tries to take the Admin's answer for one question. When it cannot, it explains why (msg), and
// for a name search it returns the people found as buttons (ask).
func apply(db *gorm.DB, fd fieldDef, f fields, answer, choice string) (ok bool, msg string, ask *model.Ask) {
	if choice == model.Skip && fd.Optional {
		f[fd.Key] = model.Skip
		return true, "", nil
	}
	value := answer
	if value == "" {
		value = choice
	}
	if value == "" {
		return false, "Please answer the question above.", nil
	}
	switch fd.Kind {
	case model.KindYesNo:
		switch strings.ToLower(value) {
		case "yes", "y":
			f[fd.Key] = "yes"
		case "no", "n":
			f[fd.Key] = "no"
		default:
			return false, "Please tap Yes or No.", nil
		}
		return true, "", nil
	case model.KindChoice:
		opts := fd.Options(db, f)
		for _, o := range opts {
			if o.Value == value || (choice == "" && strings.EqualFold(o.Label, value)) {
				f[fd.Key] = o.Value
				return true, "", nil
			}
		}
		if choice == "" && fd.Resolve != nil {
			if v, ok := fd.Resolve(db, f, value); ok {
				f[fd.Key] = v
				return true, "", nil
			}
		}
		// Typed rather than tapped: understand "ops michel" or "traffic" as the choice they mean.
		// (Only a short reply counts as an answer; a whole question is not a choice.)
		if choice == "" && len(strings.Fields(normalise(value))) <= 4 {
			toks := strings.Fields(normalise(value))
			if v, ok := guessChoice(db, fd, opts, toks, map[string]bool{}, map[string]bool{}); ok {
				f[fd.Key] = v
				return true, "", nil
			}
		}
		return false, "Please tap one of the choices.", nil
	case model.KindPerson:
		if choice != "" {
			if _, found := personLabel(db, choice); !found {
				return false, "I could not find that person. Search again.", nil
			}
			f[fd.Key] = choice
			return true, "", nil
		}
		found := searchPeople(db, answer)
		if len(found) == 0 {
			// Nobody matches exactly: look for near matches ("danty" for Dante).
			if near := searchPeopleFuzzy(db, answer); len(near) > 0 {
				return false, "I could not find exactly that. Did you mean one of these?", &model.Ask{Field: fd.Key, Kind: model.KindPerson, Prompt: fd.Prompt, Options: near}
			}
			return false, fmt.Sprintf("I could not find anyone called “%s”. Try the first name, last name or username.", answer), nil
		}
		return false, "I found these people. Tap the right one:", &model.Ask{Field: fd.Key, Kind: model.KindPerson, Prompt: fd.Prompt, Options: found}
	}
	// text, date, time
	norm := value
	if fd.Check != nil {
		var err error
		if norm, err = fd.Check(db, value, f); err != nil {
			return false, err.Error(), nil
		}
	}
	f[fd.Key] = norm
	return true, "", nil
}

// autoFill quietly answers the questions that can be worked out from what is already known (see fieldDef.Auto).
// A question the person chose to change ("noauto_<key>") is never filled again.
func autoFill(db *gorm.DB, fl *flowDef, f fields) {
	for _, fd := range fl.Fields {
		if fd.Auto == nil || !applies(fd, f) {
			continue
		}
		if _, set := f[fd.Key]; set || f["noauto_"+fd.Key] != "" {
			continue
		}
		if v, ok := fd.Auto(db, f); ok && v != "" {
			f[fd.Key] = v
			// the reason for a quiet choice is kept beside the value it explains (see bindNote)
			if n := f["note_"+fd.Key]; n != "" && !strings.Contains(n, "|") {
				f["note_"+fd.Key] = v + "|" + n
			}
		}
	}
}

func advance(db *gorm.DB, actor userModel.Users, fl *flowDef, f fields, in model.Request) model.Response {
	resp := model.Response{Messages: []string{}, Flow: fl.ID, Fields: f}
	autoFill(db, fl, f)

	// Corrections and commands in the middle of a task ("make it 20", "go back", "start again", "why?").
	if !in.Confirm {
		if r, handled := smartCommand(db, actor, fl, f, in); handled {
			return r
		}
	}
	// Typed something at the summary that is not a command: say what can be done instead of ignoring it.
	if in.Answer != "" && !in.Confirm && fl.Lookup == nil && pendingField(fl, f) == nil && in.Choice == "" {
		resp.Messages = []string{"I did not understand that as a change. Tap Yes to go ahead, or tell me what to change, for example “change the date to Friday”."}
		resp.Summary = append(fl.Summary(db, f), warningLines(db, fl.ID, f)...)
		resp.NeedsConfirm = true
		decorate(db, fl, f, &resp)
		armConfirm(actor.ID, fl.ID, f)
		return resp
	}
	// (for a batched plan the summary at this point lists every step: see planSummary)

	pending := pendingField(fl, f)
	if pending != nil && (in.Answer != "" || in.Choice != "") {
		ok, msg, ask := apply(db, *pending, f, strings.TrimSpace(in.Answer), in.Choice)
		if !ok {
			// A typed question in the middle of an action ("is Ops Michael running?") is answered,
			// then the Assistant goes back to the question it was waiting on.
			if ask == nil && in.Choice == "" {
				if side, handled := sideQuestion(db, actor, fl, strings.TrimSpace(in.Answer)); handled {
					resp.Messages = append(resp.Messages, side...)
					resp.Messages = append(resp.Messages, "Back to your question:")
					resp.Ask = askFor(db, *pending, f)
					return resp
				}
			}
			resp.Messages = append(resp.Messages, msg)
			if ask != nil {
				resp.Ask = ask
			} else {
				resp.Ask = askFor(db, *pending, f)
			}
			return resp
		}
	}

	// "Kemi returned the vest" with two Kemis: once the person is chosen, the number comes from what they hold.
	if f["return_all"] == "1" || f["invitee_ask"] == "1" {
		autoFill(db, fl, f)
	}
	remember(keyOf(actor), fl, f, false)

	if pending = pendingField(fl, f); pending != nil {
		resp.Ask = askFor(db, *pending, f)
		decorate(db, fl, f, &resp)
		return resp
	}

	// Every question is answered.
	if fl.Lookup != nil {
		remember(keyOf(actor), fl, f, true)
		res, err := fl.Lookup(db, actor, f)
		resp.Done = true
		if err != nil {
			resp.Messages = []string{"I could not look that up: " + err.Error()}
		} else {
			resp.Messages = res.Messages
			resp.Charts = res.Charts
			if fl.Sensitive {
				auditFlow(fl.ID, actor, "assistant_lookup", "looked up through the KSF Assistant: "+fl.Title)
			}
		}
		resp.Menu = append(res.Follow, menu(db, actor)...)
		if nxt, ok := chainNext(db, actor, f, resp.Messages); ok && err == nil {
			return nxt
		}
		resp.Fields = fields{}
		return resp
	}

	if !in.Confirm {
		if r, ok := planSummary(db, actor, fl, f, resp); ok {
			return r
		}
		resp.Messages = []string{"Please check this before I go ahead:"}
		resp.Summary = append(fl.Summary(db, f), warningLines(db, fl.ID, f)...)
		resp.NeedsConfirm = true
		decorate(db, fl, f, &resp)
		armConfirm(actor.ID, fl.ID, f)
		return resp
	}

	// Confirmed. This person's actions run one at a time, and a Yes only counts for a summary this server showed.
	unlock := lockActor(actor.ID)
	defer unlock()
	hash := confirmHash(fl.ID, f)
	if !takeTicket(actor.ID, hash) {
		if rec := recentDone(actor.ID, hash); rec != nil {
			// The same Yes again (a double tap or a replay): do not do it twice.
			resp.Done = true
			resp.Fields = fields{}
			resp.Messages = alreadyDoneResponse(rec)
			resp.Menu = []model.Option{{Value: "menu", Label: "Something else", Flow: ""}}
			return resp
		}
		// No summary was shown for these answers: show it now instead of acting.
		if r, ok := planSummary(db, actor, fl, f, resp); ok {
			return r
		}
		resp.Messages = []string{"Please check this before I go ahead:"}
		resp.Summary = append(fl.Summary(db, f), warningLines(db, fl.ID, f)...)
		resp.NeedsConfirm = true
		decorate(db, fl, f, &resp)
		armConfirm(actor.ID, fl.ID, f)
		return resp
	}

	// A batched plan: one Yes carries out every step (each step is checked again first).
	if f["plan_id"] != "" && f["plan_mode"] == "batch" {
		return executePlan(db, actor, fl, f, hash, resp)
	}

	// Check every answer again (never trust the app), then act.
	if fd, missing, err := recheckFields(db, fl, f); err != nil {
		delete(f, fd.Key)
		if missing {
			resp.Messages = []string{err.Error()}
		} else {
			resp.Messages = []string{"One answer needs to change: " + err.Error()}
		}
		resp.Ask = askFor(db, *fd, f)
		return resp
	}
	summaryLines := fl.Summary(db, f)
	res, err := fl.Execute(db, actor, f)
	resp.Done = true
	resp.Fields = fields{}
	if err != nil {
		resp.Messages = failureMessages(err)
		resp.Menu = menu(db, actor)
		// A failed try is written down too, with what was asked.
		auditFlow(fl.ID, actor, "assistant_failed", "the KSF Assistant could not finish: "+fl.Title+". Asked: "+summaryForAudit(summaryLines)+". Reason: "+err.Error())
		return resp
	}
	auditFlow(fl.ID, actor, "assistant", "used the KSF Assistant: "+fl.Title+". "+summaryForAudit(summaryLines))
	res.Messages = append(res.Messages, readBack(db, actor, fl, f)...)
	rememberDone(actor.ID, hash, res.Messages)
	resp.Messages = res.Messages
	resp.Secret = res.Secret
	resp.Menu = append(res.Follow, model.Option{Value: "menu", Label: "Something else", Flow: ""})
	if nxt, ok := chainNext(db, actor, f, resp.Messages); ok {
		nxt.Secret = res.Secret
		return nxt
	}
	return resp
}

// ---------------------------------------------------------------- shared checks and helpers

func num(s string) (uint, bool) {
	n, err := strconv.ParseUint(strings.TrimSpace(s), 10, 32)
	if err != nil || n == 0 {
		return 0, false
	}
	return uint(n), true
}

func clock(t time.Time) string { return t.In(timeutil.WAT).Format("3:04 pm") }

var timeRe = regexp.MustCompile(`^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$`)

// parseTime reads "8", "8:30", "8am", "5.30 pm", "17:00" and returns "HH:MM".
func parseTime(v string) (string, error) {
	m := timeRe.FindStringSubmatch(strings.ToLower(strings.TrimSpace(v)))
	if m == nil {
		return "", errors.New("I could not read that time. Type it like 08:00, 8:30 am or 5 pm.")
	}
	h, _ := strconv.Atoi(m[1])
	min := 0
	if m[2] != "" {
		min, _ = strconv.Atoi(m[2])
	}
	switch m[3] {
	case "am":
		if h < 1 || h > 12 {
			return "", errors.New("With am or pm the hour must be 1 to 12.")
		}
		if h == 12 {
			h = 0
		}
	case "pm":
		if h < 1 || h > 12 {
			return "", errors.New("With am or pm the hour must be 1 to 12.")
		}
		if h != 12 {
			h += 12
		}
	}
	if h > 23 || min > 59 {
		return "", errors.New("That is not a real time. Type it like 08:00 or 5 pm.")
	}
	return fmt.Sprintf("%02d:%02d", h, min), nil
}

// parseDate reads "today", "tomorrow", 2026-10-12, 12/10/2026 and "12 October 2026" (Nigerian date).
func parseDate(v string) (string, error) {
	now := time.Now().In(timeutil.WAT)
	s := strings.ToLower(strings.TrimSpace(v))
	switch s {
	case "today":
		return now.Format("2006-01-02"), nil
	case "tomorrow":
		return now.AddDate(0, 0, 1).Format("2006-01-02"), nil
	}
	for _, layout := range []string{"2006-01-02", "02/01/2006", "2/1/2006", "02-01-2006", "2 Jan 2006", "2 January 2006", "Jan 2 2006", "January 2 2006"} {
		if d, err := time.ParseInLocation(layout, strings.TrimSpace(v), timeutil.WAT); err == nil {
			return d.Format("2006-01-02"), nil
		}
	}
	// "friday", "next monday", "20 oct", "in 3 days"
	if d, ok := secUsecase.ParseDue(v, now); ok {
		return d, nil
	}
	return "", errors.New("I could not read that date. Type it like 2026-10-12 or 12/10/2026, or say Friday, or tap Today or Tomorrow.")
}

func dateOptions() []model.Option {
	return []model.Option{{Value: "today", Label: "Today"}, {Value: "tomorrow", Label: "Tomorrow"}}
}

// fullNameExpr is the SQL for "first last", which differs between MySQL (live) and SQLite (tests).
func fullNameExpr(db *gorm.DB) string {
	if db.Dialector.Name() == "sqlite" {
		return "LOWER(users.firstname || ' ' || users.lastname)"
	}
	return "LOWER(CONCAT(users.firstname, ' ', users.lastname))"
}

type personRow struct {
	ID        uint
	Firstname string
	Lastname  string
	UserName  string
}

func (p personRow) label() string {
	name := strings.TrimSpace(p.Firstname + " " + p.Lastname)
	if name == "" {
		return p.UserName
	}
	return fmt.Sprintf("%s (%s)", name, p.UserName)
}

func searchPeople(db *gorm.DB, q string) []model.Option {
	q = strings.NewReplacer("%", "", "_", "").Replace(strings.ToLower(strings.TrimSpace(q)))
	if len([]rune(q)) < 2 {
		return nil
	}
	like := "%" + q + "%"
	var rows []personRow
	db.Table("users").Scopes(userModel.ActiveAccounts).
		Select("users.id AS id, users.firstname AS firstname, users.lastname AS lastname, users.user_name AS user_name").
		Where("("+fullNameExpr(db)+" LIKE ? OR LOWER(users.user_name) LIKE ?)", like, like).
		Order("users.firstname ASC").Limit(8).Scan(&rows)
	out := make([]model.Option, 0, len(rows))
	for _, r := range rows {
		out = append(out, model.Option{Value: strconv.FormatUint(uint64(r.ID), 10), Label: r.label()})
	}
	return out
}

// personLabel names an active account by id.
func personLabel(db *gorm.DB, id string) (string, bool) {
	n, ok := num(id)
	if !ok {
		return "", false
	}
	var rows []personRow
	db.Table("users").Scopes(userModel.ActiveAccounts).
		Select("users.id AS id, users.firstname AS firstname, users.lastname AS lastname, users.user_name AS user_name").
		Where("users.id = ?", n).Limit(1).Scan(&rows)
	if len(rows) == 0 {
		return "", false
	}
	return rows[0].label(), true
}
