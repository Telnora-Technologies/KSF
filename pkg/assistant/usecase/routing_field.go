package usecase

// Phrase rules for the FIELD roles (team member, team lead, Gideon, traffic officer, M&E): everyday ways of asking for
// their own look-ups and team tasks. See routing.go for how rules work. Every rule is about the tidied sentence, and
// every rule is ignored for a person who may not use the flow it lists (phraseFirst checks the role), so a rule here can
// never give anybody a task their role does not have.
//
// Every rule carries the how-to veto: "how do I ..." is a question for the Guide, never the start of a look-up.

import (
	"regexp"
	"strings"
)

const fieldHowTo = `^(how (do|can|could|should|would|to|will) |how to |where can i see )`

// fr builds a rule with the how-to veto plus an extra veto pattern.
func fr(pattern, extraVeto string, flows ...string) phraseRule {
	veto := fieldHowTo
	if extraVeto != "" {
		veto += "|" + extraVeto
	}
	return rule(pattern, flows...).veto(veto)
}

// words that mean a store item or equipment (these sentences belong to the equipment flows, not the task flows)
const fieldEquipWords = `\b(equipment|items?|vests?|radios?|torch(es)?|kit|gear|store|guardian|issued|issue|collected|received|receive)\b`

func init() {
	addPhraseRules(
		// ---------------------------------------------------------------- (G) finishing / posting
		fr(`\b(mark|tick|set)\b.*\b(task|tasks|action|actions|work|assignment)\b.*\b(done|complete|completed|finished)\b`, `\bwho\b`, "sec-done"),
		fr(`\bi (have|ve)? ?(completed|finished|done|concluded)\b (what|all|everything|the work|the things)\b`, fieldEquipWords, "sec-done"),
		fr(`\b(post|submit|file|lodge)\b.*\broutine check\b`, `\b(who|team|everyone|people|them|members|did|has|have)\b`, "send-routine-check"),

		// ---------------------------------------------------------------- (B) asking my team lead / the team
		fr(`^(ask|message|tell|msg|text|write to|send a message to|send message to|request|inform|notify) (my|the) (team lead|team leader|lead|leader)\b`, `\broutine\b`, "ask-a-person-in-charge"),
		// asking the team for a routine check (the lead's task), never the person's own send form
		fr(`\broutine (check|checks|status)\b`,
			`\b(who|did i|have i|was i|asked me|asked us|my own|which)\b|\bi (want|need) to send\b|\b(i|we) (want|need|would like) (a|to)\b`,
			"ask-team-routine").needs(func(c *phraseCtx) bool {
			return fieldAsksTeam.MatchString(c.norm)
		}),
		// "my team needs radios" is a request for equipment, not a look-up of the team
		fr(`\b(my|our) (team|people|operation)\b (needs?|requires?|wants?)\b`, `\bwho\b`, "inv-ask-equipment").needs(func(c *phraseCtx) bool { return c.HasItem() || strings.Contains(c.norm, "equipment") }),
		fr(`\b(ask|send|make|write)\b.*\b(request|message)?\b.*\b(guardian|storekeeper|store keeper)\b.*\bfor\b`, `\b(who|where)\b`, "inv-ask-equipment"),
		fr(`^ask (the )?(guardian|storekeeper|store keeper)\b`, "", "inv-ask-equipment"),

		// ---------------------------------------------------------------- (C) who has not sent a routine check
		fr(`\bwho\b.*\b(not|yet to|never|hasnt|havent|is yet)\b.*\broutine\b`, "", "my-routine"),
		fr(`\broutine (issues?|problems?|misses|failures)\b`, "", "my-routine"),

		// ---------------------------------------------------------------- (F) what equipment the operation holds
		fr(`\bequipment\b.*\b(my|our) (operation|team|people)\b.*\b(hold|holds|have|has)\b`, `\b(ask|request|need)\b`, "inv-my-op-holds"),
		fr(`\bwhat\b.*\bis with (my|our) (operation|team|people)\b`, `\b(ask|request|need)\b`, "inv-my-op-holds"),
		fr(`\b(equipment|items|kit|gear|vests|radios|stuff)\b.*\b(is |are )?with (us|my team|my operation|my people|our team)\b`, `\b(ask|request|need)\b`, "inv-my-op-holds"),

		// ---------------------------------------------------------------- (D) team look-ups and commands
		fr(`\bwho\b.*\b(arrived|on ground|on the ground|on site|on location)\b`, "", "team-checkins"),
		fr(`\bhow many\b.*\b(checked in|arrived|reported)\b`, "", "team-checkins"),
		fr(`\b(send|write|drop)\b (a |the )?(message|msg|note)\b.*\b(to|for)\b.*\b(my people|everyone|my team|my operation|all of them)\b`, "", "message-my-people"),
		fr(`^(tell|inform|notify) (my people|all of them)\b`, "", "message-my-people"),
		fr(`^my people$`, "", "my-team"),
		fr(`^(show me |list |show |who are )?(the |my )?(team leads|team leaders)$`, "", "my-team"),
		fr(`\bwho (are|is) (the |my )?(team )?(leads|leaders)\b`, "", "my-team"),
		fr(`\bwho leads (each|every|the|all)\b`, "", "my-team"),
		fr(`\bwho is (my|the) (boss|commander|oga|head|supervisor)\b`, "", "my-team"),
		fr(`\bcommander of (my|the) (operation|team)\b`, "", "my-team"),

		// ---------------------------------------------------------------- (E) incident counts (own look-up for non-Admin; Admin keeps the summary)
		fr(`\bhow many incidents\b`, "", "incidents-summary", "my-incidents"),
		fr(`^incident (summary|count|counts|numbers|overview)$`, "", "incidents-summary", "my-incidents"),
		fr(`^show me (the |all |any )?incidents$`, "", "my-incidents"),

		// ---------------------------------------------------------------- (A) the member's own look-ups
		// equipment first, so "what did they give me" with an item word is never taken for a task
		fr(`\bwhat\b.*\b(them|they)\b.*\b(issue|issued)\b.*\bme\b`, "", "inv-my-equipment"),
		fr(`\b(equipment|items?|kit|gear)\b.*\b(give|gave|given)\b.*\bme\b`, "", "inv-my-equipment"),
		fr(`\bwhat\b.*\b(i|we)\b.*\b(collected|received|collect|receive|taken|took|got)\b.*\b(from|at) (the )?(store|guardian)\b`, "", "inv-my-equipment"),

		fr(`\bwhat\b.*\b(asked|assigned|given|give|gave|requested)\b.*\b(of|to|for)? ?(me|us)\b`,
			fieldEquipWords+`|\broutine\b|\bwho\b`, "sec-my-actions"),
		fr(`\b(any|have i got any|do i have any)\b (tasks?|work|assignments?|actions?|duties|duty) (for me|to do)\b`, fieldEquipWords, "sec-my-actions"),
		fr(`\bwhat (work|tasks?|assignments?|jobs?|actions?) do i have\b`, fieldEquipWords+`|\broutine\b`, "sec-my-actions"),
		fr(`\bwhat do i (still )?owe\b`, "", "sec-my-actions"),

		fr(`\bdo i have (any |a )?(new )?(notices?|circulars?)\b`, "", "sec-my-notices"),
		fr(`\bis there (a|any) (new )?(notice|circular)\b.*\b(i|for me)\b`, "", "sec-my-notices"),
		fr(`\bdo i have (a |any )?(meeting|meetings|invitation|invitations|invite|invites)\b`, "", "sec-my-invites"),
		fr(`\bi (cant|cannot|wont|will not|am not able to|am unable to|am not going to) (come|attend|make it|be there|be at)\b.*\b(meeting|invitation|invite)\b`, "", "sec-reply"),

		fr(`\bwhere\b.*\b(do|should) (i|we) report\b`, "", "my-venue"),
		fr(`\bwhat time (do|will|are|should) (we|i)\b.*\b(close|closing|knock off|stop)\b`, "", "my-venue"),
		fr(`\bwhere is the (operation|program|programme|event|mission)\b.*\b(holding|taking place|happening|being held|hold)\b`, "", "my-venue"),

		fr(`\bmy hours\b`, "", "my-hours"),
		fr(`\bmy check ins?\b( history| record| records)?$`, "", "my-hours"),
		fr(`\bcheck in history\b`, "", "my-hours"),
		fr(`\bhow long (have|has) i (worked|been working|been on duty)\b`, "", "my-hours"),
		fr(`\bwhat time did i (check in|clock in|sign in|arrive)\b`, `\b(why|cant|cannot|fail|refus)`, "my-hours"),

		fr(`\b(not allowing|wont allow|will not allow|not letting|wont let|refusing|refuses)\b.*\bcheck in\b`, "", "why-refused"),
		fr(`\bcheck in (failed|fail|fails|refused|rejected|error|declined)\b`, "", "why-refused"),

		fr(`\bwhat (i|we) (suppose|supposed|should|must) (to )?do\b`, "", "my-day"),

		// ---------------------------------------------------------------- (H) traffic officer, parking
		fr(`\b(parking|zone|zones)\b.*\b(full|space|room|free|available|empty)\b`, "", "zone-status"),
		fr(`\bwhere can (cars|vehicles|i|we|people) (park|put)\b`, "", "zone-status"),
		fr(`\bwhich zones?\b.*\b(space|room|free|empty|open|available)\b`, "", "zone-status"),
	)
}

// fieldAsksTeam: the sentence asks somebody ELSE (the team) to send a routine check.
var fieldAsksTeam = regexp.MustCompile(`\b(ask|request|make|want|need|get|tell|remind)\b.*\b(my team|my people|everyone|them|the team|team members|all of them|the members)\b`)
