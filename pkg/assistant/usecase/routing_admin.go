package usecase

// Phrase-routing rules for the Admin's everyday sentences. See routing.go for how rules work and
// sentences_admin_test.go for the sentences these rules are written against. The rules are in order: the ones where a
// wrong route would DO something the person did not ask for come first (broadcast recall before send, blacklist add vs
// look-up vs lift, shift done vs create, lost phone vs lost property, "who has not sent" vs "ask for").

import (
	"regexp"
	"strings"
)

var incidentCodeRe = regexp.MustCompile(`\bsent \d+\b`)
var broadcastLeadRe = regexp.MustCompile(`^(please )?(tell|inform|notify|message|push|text|ping|alert|send|announce)\b`)

// hasIncidentRef: the sentence says the word "incident", gives an incident code (SENT-1) or names an incident by its title.
func hasIncidentRef(c *phraseCtx) bool {
	p := " " + c.norm + " "
	if strings.Contains(p, " incident ") || strings.Contains(p, " incidents ") || incidentCodeRe.MatchString(c.norm) {
		return true
	}
	return namesIncidentTitle(c)
}

func namesIncidentTitle(c *phraseCtx) bool {
	if !c.db.Migrator().HasTable("incidents") {
		return false
	}
	var titles []string
	c.db.Table("incidents").Pluck("title", &titles)
	padded := " " + c.norm + " "
	for _, t := range titles {
		if nn := normalise(t); len(nn) >= 4 && strings.Contains(padded, " "+nn+" ") {
			return true
		}
	}
	return false
}

func personAndOp(c *phraseCtx) bool     { return c.HasPerson() && c.HasOperation() }
func personNoOp(c *phraseCtx) bool      { return c.HasPerson() && !c.HasOperation() }
func namedOpNoPerson(c *phraseCtx) bool { return c.HasNamedOperation() && !c.HasPerson() }
func personNoItem(c *phraseCtx) bool    { return c.HasPerson() && !c.HasItem() }

// personPossessive is HasPerson for sentences like "Mia's account", where the apostrophe was dropped and left "mias".
func personPossessive(c *phraseCtx) bool {
	if c.HasPerson() {
		return true
	}
	toks := make([]string, len(c.toks))
	for i, t := range c.toks {
		if len(t) > 3 && strings.HasSuffix(t, "s") {
			t = strings.TrimSuffix(t, "s")
		}
		toks[i] = t
	}
	d := &phraseCtx{db: c.db, actor: c.actor, norm: strings.Join(toks, " "), toks: toks}
	return d.HasPerson()
}

func init() {
	addPhraseRules(
		// ---- possessives ("Mia's account", "Tom's details"): the name only matches once the "s" is dropped
		rule(`\b(activate|reactivate|lock|unlock|block|unblock|deactivate|suspend)\b.*\baccount\b`, "adm-edit-user").
			needs(func(c *phraseCtx) bool { return !c.HasOperation() && personPossessive(c) }).veto(`\b(blacklist|rules?|shift|roster|gideon|incident|zone|broadcast)\b|^(who|which|what|how)\b`),
		rule(`\b(details|info|profile)\b`, "person-info").
			needs(func(c *phraseCtx) bool { return !c.HasOperation() && personPossessive(c) }).veto(`\b(change|update|edit|reset|new|clear|lost|register|add|set|incident|operation|chart)\b`),

		// ---- (a) broadcasts: take back / read receipts BEFORE send
		rule(`\b(recall|withdraw|unsend|retract|take back|call back|pull back|revoke)\b.*\b(broadcast|broadcasts|announcement)\b`, "adm-recall-broadcast"),
		rule(`\b(broadcast|announcement)\b.*\b(recall|withdraw|unsend|retract|take back|revoke)\b`, "adm-recall-broadcast"),
		rule(`\b(read|seen|see|opened|received)\b.*\b(broadcast|broadcasts|announcement)\b`, "adm-broadcast-receipts"),
		rule(`\b(broadcast|announcement)\b.*\b(read receipts?|seen|read by|opened|who read)\b`, "adm-broadcast-receipts"),
		rule(`\bbroadcast read\b`, "adm-broadcast-receipts"),

		// ---- (b) blacklist: lift, look up, add. The rule switches (adm-rule-toggle) are about "rules", not entries.
		rule(`\b(lift|restore|unblock|unban|reinstate|unblacklist|clear)\b.*\bblacklist`, "adm-blacklist-deactivate").veto(`\brules?\b|triggers?`),
		rule(`\b(remove|take|delete|drop)\b.*\b(from|off)\b.*\bblacklist`, "adm-blacklist-deactivate").veto(`\brules?\b|triggers?`),
		rule(`\bblacklist (check|search|lookup|look up|list)\b|\b(check|search|look up|lookup|find)\b.*\bblacklist\b|\bis\b.*\b(on|in)\b.*\bblacklist\b`, "adm-blacklist-lookup").veto(`\brules?\b|triggers?`),
		rule(`\bis\b.*\b(barred|banned|blacklisted)\b`, "adm-blacklist-lookup"),
		rule(`^(please )?blacklist \w+`, "adm-blacklist-add").veto(`\brules?\b|triggers?|blacklist (entry|entries|check|search|lookup|list)`),
		rule(`\b(put|add|place|ban|bar)\b.*\bblacklist\b`, "adm-blacklist-add").veto(`\brules?\b|triggers?`),

		// ---- (c) shifts: finished is not new
		rule(`\bshifts?\b.*\b(done|completed|finished|over|ended)\b|\b(done|completed|finished)\b.*\bshift`, "adm-shift-complete").veto(`\b(create|schedule|put|make|give|swap|cover|reassign|when|should be)\b`),
		rule(`\b(will|should|to|can) cover\b.*\bshift`, "adm-shift-reassign"),

		// ---- (d) a lost phone is a check-in problem, never lost property (one registered check-in phone per person)
		rule(`\b(cannot|cant|unable to|can not|couldnt|not able to)\b.*\bcheck in\b|\bregistered phone\b|\b(lost|changed|broke|broken|stolen|new)\b.*\bphone\b.*\bcheck in\b`, "adm-reset-checkin-phone"),
		rule(`\b(cannot|cant|unable to|can not)\b.*\b(log in|login|sign in)\b`, "reset-password", "adm-reset-checkin-phone").needs(personNoOp),
		// "reset Mia phone", "Mia got a new phone", "new phone for Mia": a person and a phone (not a phone NUMBER or lost property)
		rule(`\b(reset|clear|new|changed|replaced|replace)\b.*\bphone\b|\bphone\b.*\b(reset|cleared)\b`, "adm-reset-checkin-phone").needs(personNoOp).
			veto(`\b(number|numbers|email|contact|password|item|property|radio|found|lost and found|operation)\b|^(who|which|what|how|is)\b`),

		// ---- (e) who is late with the routine check is not a request to ask for one
		rule(`\bwho\b.*\b(yet to|never|late|not|hasnt|havent|behind|missing|forgot)\b.*\broutine`, "overdue-routine"),
		rule(`\b(which|what) (team|teams|unit|units)\b.*\b(not|yet to|never|hasnt|havent)\b.*\broutine`, "overdue-routine"),
		rule(`\broutine checks?\b.*\b(not sent|not done|late|missing|overdue|outstanding|not in)\b`, "overdue-routine"),
		rule(`\b(problems?|issues?|trouble|flagged|wrong|concerns?)\b.*\broutine checks?\b|\broutine checks?\b.*\b(problems?|issues?|trouble|flagged|concerns?)\b`, "routine-issues").veto(`^(ask|request|send)\b`),

		// ---- incidents (by code like SENT-1, by title, or by the word)
		rule(`\bre-?open`, "adm-incident-reopen").needs(hasIncidentRef),
		rule(`\b(comment|remark|annotate|note)\b`, "adm-incident-note").needs(hasIncidentRef).veto(`\b(close|resolve|resolved|hand|reassign)\b`),
		rule(`^(tell me about|tell me more about|details of|detail of|more on|info on|information on|open|show me|show|view|see|what happened (with|to|at|on)|what is happening (with|on))\b`, "adm-incident-detail").
			needs(hasIncidentRef).veto(`\b(note|comment|close|resolve|resolved|hand|reassign|give|move|add|write|summary|how many|list|any|all|open incidents?|incidents today|trend|chart|graph)\b`),
		rule(`^what happened (with|to|at)\b`, "adm-incident-detail").needs(namesIncidentTitle),

		// ---- team lead (before the roster rules, which would take "make Kemi team lead" for adding)
		rule(`\b(remove|stop|unassign|relieve|demote|no longer|take .* off|not .* anymore)\b.*\b(team lead|team leader|as lead|as the lead|being lead|the lead)\b`, "adm-team-lead").veto(`^(who|which|what|show|list)\b`),
		rule(`\b(make|appoint|set|name|assign|choose|change|new|pick|select|promote)\b.*\b(team lead|team leader|the lead|a lead|as lead)\b|\bshould lead\b|\blead the team\b`, "adm-team-lead").veto(`^(who|which|what|show|list)\b|\b(incident|gideon)\b`),

		// ---- permanent roles
		rule(`\b(make|appoint|assign|set|give|take away|take|remove|stop|withdraw|strip|revoke)\b.*\b(secretary|secretariat|guardian|store ?keeper|transport|m e|permanent role|inventory role|role)\b`, "adm-user-roles").
			needs(personNoOp).veto(`^(who|which|what|is|show|list|how)\b|\b(letter|roll|incident|gideon|team lead|rule|blacklist|shift)\b`),

		// ---- gideon
		rule(`\b(unassign|remove|take off|relieve|dismiss|drop|no)\b.*\bgideon\b`, "adm-remove-gideon").veto(`^(who|which|what|show)\b`),

		// ---- roster: removing, listing, counting, adding
		rule(`\b(remove|take|drop|unassign|kick|withdraw|relieve|delete|no longer)\b`, "adm-remove-roster").needs(personAndOp).
			veto(`\b(gideon|team lead|lead|role|blacklist|shift|incident|broadcast|rules?|zone|parking|letter|vest|radio|torch|kit)\b|^(who|which|what|how)\b`),
		rule(`\b(add|put|enrol|enroll|assign|register|roster|place|include|attach|bring)\b`, "add-roster").needs(func(c *phraseCtx) bool { return personAndOp(c) && !c.HasItem() }).
			veto(`\b(gideon|team lead|lead|role|blacklist|shift|incident|broadcast|rules?|zone|parking|letter|remove|take|drop|sign up|account|user|new member|new person)\b|^(who|which|what|how)\b`),
		rule(`\bwho\b.*\b(is|are)\b.*\b(for|on|in|at|with)\b|\b(show|list|see|view|names?|people|persons|officers|members)\b.*\b(people|persons|names|officers|members|roster)\b.*\b(on|in|for)\b`, "adm-who-is-on-roster").
			needs(namedOpNoPerson).veto(`\b(incident|chart|graph|checked|check in|routine)\b`),
		rule(`^is\b.*\b(on|in|part of|for)\b`, "adm-who-is-on-roster", "person-info", "roster-count").needs(personAndOp),
		rule(`\bhead ?count\b`, "roster-count").needs(func(c *phraseCtx) bool { return c.HasOperation() }),

		// ---- operations
		rule(`\b(plan|organise|organize|arrange|host|prepare)\b.*\b(new |an |a |one )?(event|events|programme|program|mission)\b`, "create-operation").
			needs(func(c *phraseCtx) bool { return !c.HasNamedOperation() }).veto(`\b(shift|incident|team)\b`),
		rule(`\b(delete|remove|scrap|stop|begin|close|finish|launch|bring back|restore|reopen|reactivate|archive|cancel|end)\b`, "change-operation").needs(namedOpNoPerson).
			veto(`\b(incident|problem|finding|roster|shift|broadcast|blacklist|gideon|team lead|rules?|zone|parking|venue|date|time|rename|name)\b|^(who|which|what|how)\b`),
		rule(`\b(done|finished|through|complete) with\b.*\b(close|end|finish|archive)\b|\b(close|end|finish|archive)\b.*\b(done|finished)\b`, "change-operation").needs(namedOpNoPerson).veto(`\b(incident|problem|finding|shift)\b`),
		rule(`\b(edit|rename|reschedule|postpone|move|update|change|amend|modify)\b`, "adm-edit-operation").
			needs(func(c *phraseCtx) bool { return c.HasOperation() && !c.HasPerson() }).
			veto(`\b(incident|roster|team lead|gideon|shift|broadcast|role|routine|note|rules?|blacklist|zone|parking|team|checkin|check in)\b|^(who|which|what|how)\b`),

		// ---- users
		rule(`\b(add|register|sign up|create|enrol|enroll|onboard)\b.*\b(new|another|one)\b.*\b(member|person|people|officer|user|account|staff)\b`, "add-user").
			needs(func(c *phraseCtx) bool { return !c.HasOperation() }).veto(`\bto (the )?(roster|team)\b|\broster\b|\btasks?\b`),
		rule(`\b(activate|reactivate|block|unblock|lock|unlock|disable|deactivate|suspend|unsuspend)\b`, "adm-edit-user").needs(personNoOp).
			veto(`\b(blacklist|rules?|shift|roster|gideon|incident|zone|broadcast)\b|^(who|which|what|how)\b`),
		rule(`\b(change|update|edit|new)\b.*\b(number|phone|email|username)\b`, "adm-edit-user").needs(personNoOp).
			veto(`\b(check in|checkin|cannot|cant|registered|checking|lost)\b|^(who|which|what|how)\b`),

		// ---- who checked in / where is / person info
		rule(`\b(per|each|every|by)\b.*\bteam\b`, "checkins-by-team").veto(`\b(chart|graph|pie|plot|top|compare|trend|forecast|routine|incident|roster|lead)\b|^(ask|send|request)\b`).
			needs(func(c *phraseCtx) bool { return strings.Contains(c.norm, "check") || strings.Contains(c.norm, "present") }),
		rule(`\bwho\b.*\bcheck(ed)? in\b`, "who-checked-in").veto(`\b(routine|phone|how|cannot|cant|chart|graph|trend|why)\b`),
		rule(`^who is (present|here|around|on site|in)$`, "who-checked-in"),
		rule(`^where is\b`, "where-is").needs(personNoItem),
		rule(`\b(location|whereabouts)\b`, "where-is").needs(personNoItem).veto(`\b(change|update|edit)\b`),
		rule(`^(find|locate|track|look for)\b`, "where-is", "person-info").needs(personNoItem),
		rule(`^is\b.*\bat\b.*\b(venue|work|site|post|duty|the gate|the hall)\b`, "where-is", "person-info").needs(personNoItem),
		rule(`\b(details|info|information|profile|contact)\b`, "person-info").needs(personNoOp).
			veto(`\b(change|update|edit|reset|new|clear|lost|register|add|set|incident|operation|chart)\b`),
		rule(`\b(phone|number|email|role)\b`, "person-info").needs(personNoOp).
			veto(`\b(change|update|edit|reset|new|clear|lost|register|add|set|make|give|take|remove|stop|checkin|check in|cannot|cant|forgot|password|incident|permanent)\b|^who\b`),
		rule(`^(what did|what has)\b.*\b(do|done)\b`, "adm-audit-trail", "recent-activity").needs(personNoOp),

		// ---- broadcasts: sending (recall and receipts are handled above)
		rule(`\b(everyone|everybody|all users|all members|all officers|all staff|all people)\b`, "send-broadcast").
			veto(`\b(routine|check|notice|notices|roster|letter|incident|vest|kit|radio|torch|delete|remove|wipe|erase|recall|withdraw|read|seen|who|how many|did|ask|request|draw|chart)\b`).
			needs(func(c *phraseCtx) bool { return broadcastLeadRe.MatchString(c.norm) && !c.HasItem() }),

		// ---- analytics
		rule(`\bcompare\b.*\b(week|month|day|yesterday|last|this|year|period|team|teams)\b`, "ins-chart"),
		rule(`\b(trending|trends|trend)\b`, "ins-chart", "ins-overview").veto(`\b(incident|incidents|check ins?|attendance)\b`),
		rule(`\b(what caused|what made|what is behind|reason for|cause of|what is causing)\b.*\b(drop|dropped|fall|fell|increase|rise|spike|decline|change|down|up)\b`, "ins-why"),
		rule(`\banalytics\b`, "ins-overview").veto(`\b(chart|graph|trend|compare|top|pie|plot|forecast)\b`),

		// ---- problems and findings
		rule(`\b(close|solve|solved|resolve|resolved|fix|fixed|sort|sorted|done with)\b.*\b(that|this|the) (problem|issue|finding|alert|warning)\b|\b(that|this|the) (problem|issue|finding|alert|warning) (is |has been )?(solved|resolved|fixed|sorted|closed)\b`, "adm-finding-resolve").
			veto(`\b(incident|routine)\b`),
		rule(`^(is )?(there )?(anything|something) (wrong|the matter|worrying)\b|\banything (i|we) (should|need to|must) (worry|be worried|know|watch|check|look)\b|^(any|got any) problems?$|^any problems? (today|now|here)$`, "adm-attention"),

		// ---- parking, audit, activity, operations, secretariat, store
		rule(`^(how is|how are|what is|status of|state of|any news on|update on)\b.*\b(parking|zones?|car park)\b`, "adm-zone-status").veto(`\b(send|put|assign|officer|place|station|post|move)\b`),
		rule(`^who (changed|edited|updated|deleted|removed|modified|reset|did|made|created|added)\b`, "adm-audit-trail"),
		rule(`\b(latest|recent|newest) (activity|updates?|news|happenings|events)\b|^what (happened|happen|has happened|is happening)( today| now)?$`, "recent-activity", "briefing"),
		rule(`^(is|are) (there )?(any )?(event|events|operation|operations|programme|program|mission)s?\b.*\b(on|today|now|running|happening|going)\b`, "list-operations"),
		rule(`^how is (the )?(secretary|secretariat)\b`, "sec-refused"),
		rule(`^is (the )?(store|stock|inventory) (ok|okay|fine|low|enough|good|alright)\b`, "inv-low"),
		rule(`^(give|issue|hand)\b`, "inv-issue").needs(func(c *phraseCtx) bool { return c.HasPerson() && c.HasItem() }).veto(`\b(back|return|operation|role)\b`),
		rule(`\bwill\b.*\b(last|run out)\b|\brun out\b`, "inv-forecast").needs(func(c *phraseCtx) bool { return c.HasItem() }),
	)
}
