package usecase

// The everyday-language layer. People do not say "open actions": they say "what is still pending", "what haven't we
// finished", "show outstanding work", "who is behind". This folds the many ways of saying the same thing into one
// canonical sentence, then maps it to the task. Rules and word lists only (no AI). A rule only fires for a flow the
// person is allowed to use; for everyone else it falls back to the personal version (their own actions).

import (
	"regexp"
	"strings"

	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

var canonPhrases = []struct {
	re  *regexp.Regexp
	rep string
}{
	{regexp.MustCompile(`\b(not|havent|hasnt|hadnt|didnt|dont|doesnt|yet to|has yet to|have yet to|still need to|still needs to|still have to|never|failed to)\s+(?:(?:we|i|they|you|he|she|it|them|yet|all|still|even|properly)\s+)?(finished|finish|completed|complete|done|do|delivered|deliver|submitted|submit|sorted|handled|actioned|achieved)\b`), "open"},
	{regexp.MustCompile(`\b(not|havent|hasnt|hadnt|didnt|dont|doesnt|yet to|has yet to|have yet to|still need to|still has to|never|failed to)\s+(?:(?:we|i|they|you|he|she|it|them|yet|all|still|even|properly)\s+)?(answered|answer|replied|reply|responded|respond|confirmed|confirm|rsvpd|rsvp)\b`), "unanswered"},
	{regexp.MustCompile(`\b(not|havent|hasnt|hadnt|didnt|dont|doesnt|yet to|has yet to|have yet to|never)\s+(?:(?:we|i|they|you|he|she|it|them|yet|all|still|even|properly)\s+)?(read|opened|open|seen|see|acknowledged|acknowledge)\b`), "unread"},
	{regexp.MustCompile(`\b(still )?(left|remaining) to do\b`), "open"},
	{regexp.MustCompile(`\bto be done\b`), "open"},
}

var canonWords = map[string]string{
	"pending": "open", "outstanding": "open", "unfinished": "open", "incomplete": "open", "remaining": "open", "unresolved": "open",
	"undone": "open", "unattended": "open", "uncompleted": "open",
	"tasks": "actions", "task": "actions", "work": "actions", "jobs": "actions", "job": "actions", "assignments": "actions",
	"todo": "actions", "todos": "actions", "items": "actions", "things": "actions",
	"behind": "overdue", "late": "overdue", "delayed": "overdue", "slipping": "overdue", "lagging": "overdue", "slow": "overdue",
	"agreed": "decided", "agree": "decide", "resolved": "decided", "concluded": "decided",
	"previous": "last", "latest": "last", "recent": "last",
	"session": "meeting", "briefing": "meeting", "gathering": "meeting",
	"prep": "prepare", "ready": "prepare",
}

// canonIntent folds a sentence into its canonical form for intent matching only.
func canonIntent(text string) string {
	n := normalise(text)
	for _, p := range canonPhrases {
		n = p.re.ReplaceAllString(n, p.rep)
	}
	toks := strings.Fields(n)
	for i, t := range toks {
		if c, ok := canonWords[t]; ok {
			toks[i] = c
		}
	}
	return strings.Join(toks, " ")
}

type intentRule struct {
	re *regexp.Regexp
	// flows are tried in order; the first one this person may use is the answer.
	flows []string
	// not, if set, vetoes the rule when it matches the canonical sentence.
	not *regexp.Regexp
}

var (
	topicWords = regexp.MustCompile(`\b(letter|letters|notice|notices|circular|invitation|invitations|reply|replies|meeting|meetings|minutes|incident|incidents|routine|check|checks|checked|equipment|stock|vest|vests|radio|radios|operation|operations|user|users|people|zone|zones|team|teams|roster|vehicle|vehicles|pass|passes|shift|shifts|route|routes|broadcast|broadcasts|chat|chats)\b`)
	intentList = []intentRule{
		// prepare for a meeting
		{re: regexp.MustCompile(`\b(prepare|brief)\b.*\bmeeting\b|\bmeeting brief\b|\bget me prepare\b.*\bmeeting\b|\bwhat (should|do) i (need to )?know\b.*\bmeeting\b|\bbrief me\b.*\bmeeting\b`), flows: []string{"sec-meeting-brief"}},
		// the Admin's analytics: charts, trends, forecasts, why something changed, the overview
		{re: insOverviewRe, flows: []string{"ins-overview"}},
		{re: insWhyRe, flows: []string{"ins-why"}, not: regexp.MustCompile(`\b(check in|checkin|refused|password|login|log in)\b.*\b(refused|rejected)\b`)},
		{re: insVisualRe, flows: []string{"ins-chart"}, not: regexp.MustCompile(`\b(pattern|patterns|keeps slipping|repeated delays|history of|trace)\b`)},
		// attendance: close, mark, ask, take
		{re: regexp.MustCompile(`\b(close|finish|end|submit|complete)\b.*\b(attendance|roll call)\b`), flows: []string{"sec-roll-close"}},
		{re: regexp.MustCompile(`\bmark\b.*\b(present|absent|late|excused|here|missing)\b|^[a-z ,]+ (is|are|was|were) (all )?(present|absent|late|excused)\b`), flows: []string{"sec-roll-mark"}},
		{re: regexp.MustCompile(`\b(take|start|begin|open|do|run)\b.*\b(attendance|roll call)\b|\broll call\b|\btake the roll\b`), flows: []string{"sec-roll-start"}},
		{re: regexp.MustCompile(`\battendance (of|for|at|record)\b|\bwho (attended|came to|was at|were at)\b|\bhow many (attended|came)\b`), flows: []string{"sec-attendance-of"}},
		// what matters most, patterns, matters, dependencies
		{re: regexp.MustCompile(`\b(what|which)\b.*\b(matters|most important|most urgent|urgent|priority|priorities)\b|\bwhat should i (do|deal with|look at|handle|tackle) first\b|\btop (things|priorities)\b|\bwhere (do|should) i start\b|\bwhat needs me\b|\bwhat is (most )?urgent\b`), flows: []string{"sec-priorities"}},
		{re: regexp.MustCompile(`\bpatterns?\b|\bkeeps? (slipping|overdue|missing|being overdue)\b|\bkeep (slipping|missing|overdue)\b|\brepeated (delays?|lateness)\b|\balways overdue\b|\bagain and again\b`), flows: []string{"sec-patterns"}},
		{re: regexp.MustCompile(`\b(history of|trace|everything (about|on)|what has happened (with|on|about)|full story|timeline (of|for)|background (on|to))\b`), flows: []string{"sec-matter-history"}},
		{re: regexp.MustCompile(`\b(open|start|create|new)\b.*\b(matter|thread)\b`), flows: []string{"sec-matter-start"}},
		{re: regexp.MustCompile(`\b(blocked by|depends on|cant start until|cannot start until|can not start until|only after)\b`), flows: []string{"sec-block"}},
		// what was decided at the last meeting
		{re: regexp.MustCompile(`\blast\b.*\bmeeting\b|\blast time\b|\bat the last\b|\bwhen we last met\b|\blast\b.*\b(decide|decided|discussed)\b|\b(decide|decided|discussed)\b.*\blast time\b`), flows: []string{"sec-last-meeting"}},
		// remind / chase the people who have not answered or read
		{re: regexp.MustCompile(`\b(remind|chase|nudge|follow up|ping|prompt)\b.*\b(unanswered|unread)\b|\b(who|those|people|everyone|anyone)\b.*\bunanswered\b.*\b(remind|chase)\b`), flows: []string{"sec-chase-replies"}},
		// who is behind
		{re: regexp.MustCompile(`\b(who|which people|which person|anyone|anybody|everyone)\b.*\b(overdue|open)\b.*\bactions\b|\b(who|which people|which person|anyone|anybody|everyone)\b.*\bactions\b.*\b(overdue|open)\b`), flows: []string{"sec-who-behind"},
			not: regexp.MustCompile(`\b(unanswered|unread|letter|letters|notice|notices|check|checked|checks|arrive|arrived|shift|venue|operation|operations|route|vehicle)\b`)},
		// who has not replied (a question): offer the reminder with the names
		{re: regexp.MustCompile(`\bwho\b.*\bunanswered\b`), flows: []string{"sec-chase-replies"}},
		// letters still waiting
		{re: regexp.MustCompile(`\b(letters?|correspondence|mail)\b.*\b(open|overdue|unanswered)\b|\b(open|overdue|unanswered)\b.*\b(letters?|correspondence)\b`), flows: []string{"sec-waiting"}},
		// give someone a task: "give this task to Mia", "assign the radios to Tom", "delegate this to Sam"
		{re: regexp.MustCompile(`^(please )?(give|assign|hand|delegate|allocate|pass)\b.*\b(actions|this|that|it)\b.*\bto\b`), flows: []string{"sec-add-action"}, not: regexp.MustCompile(`\b(vest|vests|radio|radios|torch|torches|kit|equipment|gideon|roster|team|operation)\b`)},
		// what is still open (everyone's, or my own when the person is not the Secretary)
		{re: regexp.MustCompile(`\b(what|which|show|list|any|anything|how many|tell me)\b.*\b(open|overdue)\b`), flows: []string{"sec-open-actions", "sec-my-actions"}, not: topicWords},
		{re: regexp.MustCompile(`\b(open|overdue) actions\b`), flows: []string{"sec-open-actions", "sec-my-actions"}, not: topicWords},
		// my own work
		{re: regexp.MustCompile(`\b(what|which|show|list|do i have|have i)\b.*\b(i|my|me)\b.*\b(open|overdue)\b|\bmy (open|overdue)\b|\bwhat have i (been given|got)\b`), flows: []string{"sec-my-actions"}},
	}
)

// intentFirst maps an everyday sentence to a task. It returns nil when no rule fits.
func intentFirst(db *gorm.DB, actor userModel.Users, text string) *flowDef {
	c := canonIntent(text)
	if c == "" {
		return nil
	}
	// "compare check-ins this month versus before": a comparison of something we can chart
	if compareRe.MatchString(c) && detectMetric(text) != "" {
		if fl := findFlow("ins-chart"); fl != nil && allowedFor(db, actor, fl) {
			return fl
		}
	}
	for _, r := range intentList {
		if !r.re.MatchString(c) || (r.not != nil && r.not.MatchString(c)) {
			continue
		}
		for _, id := range r.flows {
			fl := findFlow(id)
			if fl == nil || !allowedFor(db, actor, fl) {
				continue
			}
			// "ask <name> to ...", "give this to <name>" only counts when it names a real person for the Secretary's tier.
			if id == "sec-add-action" && !secUsecase.IsSecretary(actor) {
				continue
			}
			return fl
		}
	}
	// "ask Mia to confirm the radios by Friday" (the Secretary's tier, and the name must be a real person)
	if secUsecase.IsSecretary(actor) {
		if m := askToRe.FindStringSubmatch(strings.TrimSpace(text)); m != nil {
			if _, ok := resolveOnePerson(strings.TrimSpace(m[1])); ok {
				return findFlow("sec-add-action")
			}
		}
	}
	return nil
}
