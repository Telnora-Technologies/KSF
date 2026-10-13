package usecase

// The Assistant's side of the problem-check settings and the morning summary (pkg/findings: settings.go, morning.go).
// Admin only, like everything about the findings. What the Admin can ask for here:
//   - the morning summary, as a look-up ("brief me", "how is today looking");
//   - which problem checks exist, which are on and what their limits are;
//   - turn one check off or on, change one limit, or put one back to standard;
//   - turn the daily morning notification off or on, or change its hour.
// Nothing is decided here: the findings package checks the Admin role itself, checks every number against its range and
// writes the audit trail. The Assistant only reads the sentence, asks for what is missing, shows a summary, waits for
// Yes, and reads the saved setting back.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	findings "github.com/ksf-service/pkg/findings/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- plain words for checks and limits

func catalogByKind(kind string) (findings.CheckInfo, bool) {
	for _, c := range findings.CheckCatalog() {
		if c.Kind == kind {
			return c, true
		}
	}
	return findings.CheckInfo{}, false
}

func checkTitle(kind string) string {
	if c, ok := catalogByKind(kind); ok {
		return c.Title
	}
	return "that check"
}

func plural(n int, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("%d %s", n, one)
	}
	return fmt.Sprintf("%d %s", n, many)
}

// amountWords writes a limit with its unit: "15 minutes", "1 hour", "3".
func amountWords(p findings.ParamInfo, v float64) string {
	n := int(v + 0.5)
	switch p.Unit {
	case "minutes":
		return plural(n, "minute", "minutes")
	case "hours":
		return plural(n, "hour", "hours")
	case "times":
		return plural(n, "time", "times")
	}
	return strconv.Itoa(n)
}

// limitSentence says what a limit does, with its value in use.
func limitSentence(kind string, p findings.ParamInfo, v float64) string {
	a := amountWords(p, v)
	switch p.Key {
	case "hours_ahead":
		return "looks at operations starting within " + a
	case "minutes_warning":
		return "warns after " + a
	case "minutes_critical":
		return "urgent after " + a
	case "warn_count":
		return "warns after " + a + " refused"
	case "critical_count":
		return "urgent after " + a
	case "hours_after_end":
		return "warns when it is still running " + a + " after its end"
	case "minutes_late_start":
		return "warns when it has not started " + a + " after its start time"
	case "multiplier":
		return "calls a job stopped after " + a + " times its normal interval"
	case "moderate_factor":
		return "also watches moderate incidents, after " + a + " the limits above (never more than a warning)"
	case "hours":
		switch kind {
		case "open_checkin_old":
			return "counts a check-in as forgotten after " + a
		case "incident_stale":
			return "warns after " + a + " without an update"
		case "letters_no_owner":
			return "warns after a letter has waited " + a
		case "actions_no_owner":
			return "warns after an action has had no owner for " + a
		case "routine_unanswered":
			return "warns when a routine check is unanswered after " + a
		}
	}
	return "limit " + a
}

// limitShort is the button label of a limit.
func limitShort(kind string, p findings.ParamInfo) string {
	switch p.Key {
	case "hours_ahead":
		return "Look at operations starting within (hours)"
	case "minutes_warning":
		return "Warn after (minutes)"
	case "minutes_critical":
		return "Urgent after (minutes)"
	case "warn_count":
		return "Warn after this many refused check-ins"
	case "critical_count":
		return "Urgent after this many refused check-ins"
	case "hours_after_end":
		return "Warn this many hours after it should have ended"
	case "minutes_late_start":
		return "Warn this many minutes after its start time"
	case "multiplier":
		return "Times its normal interval before a job counts as stopped"
	case "moderate_factor":
		return "Moderate incidents: times the limits"
	}
	return "Warn after (hours)"
}

func hourWords(h int) string {
	switch {
	case h == 12:
		return "12 noon"
	case h < 12:
		return fmt.Sprintf("%d am", h)
	}
	return fmt.Sprintf("%d pm", h-12)
}

// ---------------------------------------------------------------- reading the person's own wording

var amountRe = regexp.MustCompile(`^(\d+(?:[.,]\d+)?)\s*([a-z]*)$`)

// readAmount reads "30", "30 minutes", "2 hours" for a limit and returns it in the limit's own unit, checked against the range.
func readAmount(s string, p findings.ParamInfo, label string) (float64, error) {
	t := strings.ToLower(strings.TrimSpace(s))
	m := amountRe.FindStringSubmatch(t)
	if m == nil {
		return 0, fmt.Errorf("Please type a whole number, for example 30.")
	}
	if strings.ContainsAny(m[1], ".,") {
		return 0, fmt.Errorf("The limit must be a whole number, without a decimal point. Please type it again, for example 30.")
	}
	v, _ := strconv.ParseFloat(m[1], 64)
	unit := ""
	switch m[2] {
	case "minute", "minutes", "min", "mins":
		unit = "minutes"
	case "hour", "hours", "hr", "hrs":
		unit = "hours"
	case "day", "days":
		unit = "days"
	case "", "time", "times", "x":
	default:
		return 0, fmt.Errorf("I did not understand “%s” after the number. Type just the number, for example 30.", m[2])
	}
	if unit != "" {
		switch p.Unit {
		case "count", "times":
			return 0, fmt.Errorf("This limit is a plain number of times, not minutes or hours. Please type just the number.")
		case "minutes":
			switch unit {
			case "hours":
				v *= 60
			case "days":
				v *= 1440
			}
		case "hours":
			switch unit {
			case "minutes":
				if int(v)%60 != 0 {
					return 0, fmt.Errorf("This limit is counted in whole hours, so %d minutes does not fit. Please give a whole number of hours.", int(v))
				}
				v /= 60
			case "days":
				v *= 24
			}
		}
	}
	if v < p.Min || v > p.Max {
		return 0, fmt.Errorf("“%s” must be a whole number from %s to %s%s. You said %s.", label, formatLimit(p.Min), formatLimit(p.Max), rangeUnit(p), formatLimit(v))
	}
	return v, nil
}

func formatLimit(v float64) string { return strconv.Itoa(int(v + 0.5)) }

func rangeUnit(p findings.ParamInfo) string {
	switch p.Unit {
	case "minutes":
		s := " minutes"
		if int(p.Max)%60 == 0 {
			s += fmt.Sprintf(" (that is up to %s)", plural(int(p.Max)/60, "hour", "hours"))
		}
		return s
	case "hours":
		return " hours"
	}
	return ""
}

// ---------------------------------------------------------------- which check does the sentence mean

type aliasSet struct {
	kind string
	res  []*regexp.Regexp
}

func aliases(kind string, patterns ...string) aliasSet {
	a := aliasSet{kind: kind}
	for _, p := range patterns {
		a.res = append(a.res, regexp.MustCompile(`\b(?:`+p+`)\b`))
	}
	return a
}

var checkAliases = []aliasSet{
	aliases("op_no_gideon", `gideon`, `operations? with ?out (an? )?(commander|one in charge)`, `no commander`, `nobody in (command|charge)`, `operations? (with )?no (commander|gideon)`),
	aliases("op_thin_roster", `nobody on (its|the|their) roster`, `no one on (its|the|their) roster`, `(empty|thin|short|no) rosters?`, `rosters?`, `operations? with ?out (a |any )?(roster|people|staff)`, `operations? with no (people|staff|one)`),
	aliases("open_checkin_old", `check ins? (that )?(are |were )?(never|not|left) (closed|open|checked out)`, `(never|not) closed check ins?`, `forgotten check ins?`, `open check ins?`, `check ins? left open`, `never (checked|signed) out`, `forgot(ten)? to check out`, `check ins? never closed`, `unclosed check ins?`, `not checked out`),
	aliases("incident_unassigned", `unassigned incidents?`, `incidents? nobody (has )?(taken|picked|assigned)`, `incidents? (is |are )?not assigned`, `incidents? (with )?nobody assigned`, `untaken incidents?`, `incidents? (that )?(nobody|no one)`, `incidents? with ?out (an? )?(owner|team|one)`),
	aliases("incident_stale", `stale incidents?`, `incidents? not (been )?updated`, `incidents? (with )?no updates?`, `incidents? (that )?(has|have|had) not been updated`, `incident updates?`, `old incidents?`, `incidents? (is |are )?(stale|stuck)`),
	aliases("equipment_overdue", `equipment`, `radios?`, `vests?`, `gear`, `torch(es)?`, `overdue (items?|kit)`, `things not returned`),
	aliases("letters_no_owner", `letters? nobody`, `unowned letters?`, `letters? with ?out (an )?owner`, `letters?`, `received letters?`, `mail`),
	aliases("actions_no_owner", `actions? nobody`, `unowned actions?`, `actions? with ?out (an )?owner`, `meeting actions?`, `actions? (with )?no owner`, `ownerless actions?`, `actions`),
	aliases("checkin_refusals", `refused check ins?`, `rejected check ins?`, `denied check ins?`, `failed check ins?`, `blocked check ins?`, `check ins? (refusals?|rejections?)`, `refusals?`, `repeated refus\w+`, `check in warnings?`),
	aliases("routine_unanswered", `routine checks?`, `unanswered routine`, `routine (not answered|unanswered|requests?)`, `routine`),
	aliases("op_stuck", `stuck operations?`, `operations? (is |are )?stuck`, `operations? (that )?(did not|didnt|has not|hasnt|have not) start(ed)?`, `late starts?`, `(not|never) started`, `still running`, `overrunning`, `overrun`),
	aliases("job_stale", `background jobs?`, `(stopped|stale|failing|dead) jobs?`, `jobs? (stopped|stale|failing)`, `server jobs?`, `scheduled jobs?`, `jobs?`),
	aliases("no_push_token_admin", `phone alerts?`, `push tokens?`, `notification tokens?`, `admins? (who |that )?(can not|cannot|cant) (get|receive)`, `admins? with ?out (a )?(phone )?(alerts?|phones?)`, `admin phones?`, `admins? with no (phone )?(alerts?|phones?)`),
}

var titleWords = map[string]*regexp.Regexp{}

// matchCheckKind says which of the 13 checks a (tidied) sentence is about, or "" when it names none or more than one.
func matchCheckKind(n string) string {
	best, bestLen, tie := "", 0, false
	consider := func(kind string, l int) {
		switch {
		case l > bestLen:
			best, bestLen, tie = kind, l, false
		case l == bestLen && kind != best:
			tie = true
		}
	}
	for _, a := range checkAliases {
		for _, re := range a.res {
			if m := re.FindString(n); m != "" {
				consider(a.kind, len(m))
			}
		}
	}
	for _, c := range findings.CheckCatalog() { // the check's whole title, as it is written on the screen
		t := normalise(c.Title)
		if t != "" && strings.Contains(" "+n+" ", " "+t+" ") {
			consider(c.Kind, len(t)+20)
		}
	}
	if tie {
		return ""
	}
	return best
}

var (
	resetWordsRe = regexp.MustCompile(`\b(reset|put back|set back|go back|revert|back to (standard|normal|default|usual|original)|standard limits?|default limits?|restore)\b`)
	offWordsRe   = regexp.MustCompile(`\b((turn|switch) (it |them )?(off|of)|stop|disable|deactivate|mute|silence|ignore|pause|skip|dont|do not|no more|off)\b`)
	onWordsRe    = regexp.MustCompile(`\b(turn (it |them )?on|switch (it |them )?on|enable|activate|resume|start|back on|on again)\b`)
	limitWordsRe = regexp.MustCompile(`\b(limit|limits|threshold|thresholds|after|before|wait|urgent|critical|warn|warning)\b`)
	limitNumberRe     = regexp.MustCompile(`(\d+(?:[.,]\d+)?)\s*(minutes?|mins?|hours?|hrs?|days?|times?)?`)
	urgentRe     = regexp.MustCompile(`\b(urgent|critical|escalat\w*|serious|red)\b`)
	warnRe       = regexp.MustCompile(`\b(warn\w*|first|yellow)\b`)
)

// lastNumber returns the last number in the person's own words with its unit word, as typed ("30 minutes").
func lastNumber(text string) string {
	all := limitNumberRe.FindAllStringSubmatch(strings.ToLower(text), -1)
	if len(all) == 0 {
		return ""
	}
	m := all[len(all)-1]
	return strings.TrimSpace(m[1] + " " + m[2])
}

func guessParam(kind, n, amount string) string {
	moderateRe := regexp.MustCompile(`\b(moderate|medium|times|multiplied|factor)\b`)
	switch kind {
	case "incident_stale":
		if moderateRe.MatchString(n) || strings.Contains(amount, "time") {
			return "moderate_factor"
		}
		return "hours"
	case "incident_unassigned":
		if moderateRe.MatchString(n) || strings.Contains(amount, "time") {
			return "moderate_factor"
		}
		if urgentRe.MatchString(n) {
			return "minutes_critical"
		}
		if warnRe.MatchString(n) {
			return "minutes_warning"
		}
	case "checkin_refusals":
		if urgentRe.MatchString(n) {
			return "critical_count"
		}
		if warnRe.MatchString(n) {
			return "warn_count"
		}
	case "op_stuck":
		switch {
		case regexp.MustCompile(`\b(still running|after (its|the) end|overrun\w*|ended|end)\b`).MatchString(n):
			return "hours_after_end"
		case regexp.MustCompile(`\b(late start|not started|did not start|didnt start|start time|late|start)\b`).MatchString(n):
			return "minutes_late_start"
		case strings.Contains(amount, "min"):
			return "minutes_late_start"
		case strings.Contains(amount, "hour") || strings.Contains(amount, "hr"):
			return "hours_after_end"
		}
	}
	return ""
}

func checkParams(kind string) []findings.ParamInfo {
	c, _ := catalogByKind(kind)
	return c.Params
}

// limitParam is the limit this conversation is about: the one chosen, or the only one the check has.
func limitParam(f fields) (findings.ParamInfo, bool) {
	ps := checkParams(f["check"])
	if f["param"] != "" {
		for _, p := range ps {
			if p.Key == f["param"] {
				return p, true
			}
		}
		return findings.ParamInfo{}, false
	}
	if len(ps) == 1 {
		return ps[0], true
	}
	return findings.ParamInfo{}, false
}

// stateOf reads one check as it is now.
func stateOf(db *gorm.DB, f fields, kind string) (findings.CheckState, bool) {
	list, err := findings.ListChecks(adminActor(db, f))
	if err != nil {
		return findings.CheckState{}, false
	}
	for _, s := range list {
		if s.Kind == kind {
			return s, true
		}
	}
	return findings.CheckState{}, false
}

var limitPairs = map[string][2]string{
	"incident_unassigned": {"minutes_warning", "minutes_critical"},
	"checkin_refusals":    {"warn_count", "critical_count"},
}

// checkLimitValue validates a typed limit: number, unit, range, and the rule that "urgent" is not lower than "warning".
func checkLimitValue(db *gorm.DB, v string, f fields) (string, error) {
	p, ok := limitParam(f)
	if !ok {
		return "", fmt.Errorf("Please choose which limit to change first.")
	}
	amt, err := readAmount(v, p, limitShort(f["check"], p))
	if err != nil {
		return "", err
	}
	if pair, has := limitPairs[f["check"]]; has {
		if st, ok := stateOf(db, f, f["check"]); ok {
			warnP, _ := paramByKey(f["check"], pair[0])
			critP, _ := paramByKey(f["check"], pair[1])
			if p.Key == pair[1] && amt < st.Values[pair[0]] {
				return "", fmt.Errorf("The urgent limit cannot be lower than the warning limit, which is now %s. Type %s or more, or lower the warning limit first.", amountWords(warnP, st.Values[pair[0]]), formatLimit(st.Values[pair[0]]))
			}
			if p.Key == pair[0] && amt > st.Values[pair[1]] {
				return "", fmt.Errorf("The warning limit cannot be higher than the urgent limit, which is now %s. Type %s or less, or raise the urgent limit first.", amountWords(critP, st.Values[pair[1]]), formatLimit(st.Values[pair[1]]))
			}
		}
	}
	return formatLimit(amt), nil
}

func paramByKey(kind, key string) (findings.ParamInfo, bool) {
	for _, p := range checkParams(kind) {
		if p.Key == key {
			return p, true
		}
	}
	return findings.ParamInfo{}, false
}

// ---------------------------------------------------------------- the choice lists

func checkChoiceOptions(_ *gorm.DB, _ fields) []model.Option {
	cat := findings.CheckCatalog()
	out := make([]model.Option, 0, len(cat))
	for _, c := range cat {
		out = append(out, model.Option{Value: c.Kind, Label: c.Title})
	}
	return out
}

func checkWhatOptions(_ *gorm.DB, f fields) []model.Option {
	out := []model.Option{{Value: "off", Label: "Turn it off"}, {Value: "on", Label: "Turn it on"}}
	if f["check"] == "" || len(checkParams(f["check"])) > 0 {
		out = append(out, model.Option{Value: "limit", Label: "Change a limit"})
	}
	return append(out, model.Option{Value: "reset", Label: "Put back to standard"})
}

func checkParamOptions(_ *gorm.DB, f fields) []model.Option {
	var out []model.Option
	for _, p := range checkParams(f["check"]) {
		out = append(out, model.Option{Value: p.Key, Label: limitShort(f["check"], p)})
	}
	return out
}

// ---------------------------------------------------------------- the morning summary (look-up)

func lookupMorning(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	m, err := findings.Morning(actor)
	if err != nil {
		return result{}, err
	}
	msgs := append([]string{}, m.Lines...)
	if len(msgs) == 0 {
		msgs = []string{"I could not find anything to report for today."}
	}
	follow := []model.Option{}
	if m.Problems.Total > 0 {
		follow = append(follow, model.Option{Value: "adm-attention", Label: "Show the problems", Flow: "adm-attention"})
	}
	needGideon, needRoster := false, false
	for _, op := range m.StartingToday {
		if op.Needs == "" {
			continue
		}
		low := strings.ToLower(op.Needs)
		needGideon = needGideon || strings.Contains(low, "gideon")
		needRoster = needRoster || strings.Contains(low, "roster")
	}
	if needGideon && findFlow("assign-gideon") != nil {
		follow = append(follow, model.Option{Value: "assign-gideon", Label: "Assign a Gideon", Flow: "assign-gideon"})
	}
	if needRoster && findFlow("add-roster") != nil {
		follow = append(follow, model.Option{Value: "add-roster", Label: "Put someone on a roster", Flow: "add-roster"})
	}
	return result{Messages: msgs, Follow: follow}, nil
}

// morningOpeningLine is the one short line the Admin sees under the greeting when something needs them: problems open and
// operations on today. It is empty when all is clear (or when the summary cannot be read).
func morningOpeningLine(actor userModel.Users) string {
	m, err := findings.Morning(actor)
	if err != nil {
		return ""
	}
	parts := []string{}
	if m.Problems.Total > 0 {
		s := plural(m.Problems.Total, "problem needs you", "problems need you")
		if m.Problems.Critical > 0 {
			s += fmt.Sprintf(" (%d critical)", m.Problems.Critical)
		}
		parts = append(parts, s+".")
	}
	if n := len(m.StartingToday); n > 0 {
		verb := "is"
		if n != 1 {
			verb = "are"
		}
		parts = append(parts, fmt.Sprintf("%s on today.", plural(n, "operation "+verb, "operations "+verb)))
	}
	return strings.Join(parts, " ")
}

// ---------------------------------------------------------------- the list of checks (look-up)

func lookupChecksList(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	list, err := findings.ListChecks(actor)
	if err != nil {
		return result{}, err
	}
	on, off := 0, 0
	for _, s := range list {
		if s.Enabled {
			on++
		} else {
			off++
		}
	}
	msgs := []string{fmt.Sprintf("There are %d problem checks: %d on, %d off. Each one runs by itself every few minutes.", len(list), on, off)}
	for _, s := range list {
		state := "on"
		if !s.Enabled {
			state = "OFF"
		}
		line := "• " + s.Title + ": " + state
		bits := []string{}
		for _, p := range s.Params {
			bits = append(bits, limitSentence(s.Kind, p, s.Values[p.Key]))
		}
		if len(bits) > 0 {
			line += ", " + strings.Join(bits, ", ")
		} else {
			line += " (no limits to change)"
		}
		line += "."
		if s.Customised {
			line += " Changed from the standard."
		}
		if s.OpenCount > 0 {
			line += " " + plural(s.OpenCount, "problem is", "problems are") + " open now."
		}
		msgs = append(msgs, line)
	}
	if d, err := findings.GetDigest(actor); err == nil {
		if d.Enabled {
			sent := ""
			if d.SentToday {
				sent = " Today's has already gone out."
			}
			msgs = append(msgs, "The daily morning summary is on: it goes to the Admins from "+hourWords(d.Hour)+" (Nigerian time)."+sent)
		} else {
			msgs = append(msgs, "The daily morning summary is off.")
		}
	}
	follow := []model.Option{
		{Value: "adm-check-set", Label: "Change a check", Flow: "adm-check-set"},
		{Value: "adm-digest-set", Label: "Change the daily summary", Flow: "adm-digest-set"},
	}
	return result{Messages: msgs, Follow: follow}, nil
}

// ---------------------------------------------------------------- change a check (action)

func checkSetSummary(db *gorm.DB, f fields) []string {
	title := "“" + checkTitle(f["check"]) + "”"
	st, haveState := stateOf(db, f, f["check"])
	switch f["what"] {
	case "off":
		lines := []string{"Turn off the check " + title + "."}
		if haveState && st.OpenCount > 0 {
			lines = append(lines, "Careful: "+plural(st.OpenCount, "problem of this kind is", "problems of this kind are")+" open now and will be closed at the next round (within 5 minutes), because the check no longer runs.")
		} else {
			lines = append(lines, "Careful: any problem of this kind that is open will be closed at the next round (within 5 minutes), and no new ones will be opened.")
		}
		return append(lines, "You can turn it back on at any time.")
	case "on":
		return []string{"Turn on the check " + title + ".", "From the next round (within 5 minutes) it can open problems again."}
	case "limit":
		p, ok := limitParam(f)
		if !ok {
			return []string{"Change a limit of " + title + "."}
		}
		amt, _ := readAmount(f["value"], p, "")
		now := ""
		if haveState {
			now = " from " + amountWords(p, st.Values[p.Key])
		}
		return []string{fmt.Sprintf("Change “%s” of %s%s to %s.", limitShort(f["check"], p), title, now, amountWords(p, amt)),
			"It applies from the next round (within 5 minutes). Problems already open stay open until the check sees them differently."}
	case "reset":
		lines := []string{"Put " + title + " back to its standard limits and switch it on."}
		bits := []string{}
		for _, p := range checkParams(f["check"]) {
			bits = append(bits, limitSentence(f["check"], p, p.Default))
		}
		if len(bits) > 0 {
			lines = append(lines, "Standard: "+strings.Join(bits, ", ")+".")
		}
		return lines
	}
	return []string{"Change the check " + title + "."}
}

func executeCheckSet(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	kind := f["check"]
	title := "“" + checkTitle(kind) + "”"
	before, _ := stateOf(db, f, kind)
	follow := []model.Option{{Value: "adm-run-checks", Label: "Apply it now (check again)", Flow: "adm-run-checks"}}
	switch f["what"] {
	case "off", "on":
		on := f["what"] == "on"
		if _, err := findings.SetCheck(actor, kind, &on, nil); err != nil {
			return result{}, err
		}
		if on {
			return result{Messages: []string{"Done. " + title + " is switched on again. It applies from the next round (within 5 minutes)."}, Follow: follow}, nil
		}
		msg := "Done. " + title + " is switched off."
		if before.OpenCount > 0 {
			msg += " " + plural(before.OpenCount, "open problem of this kind", "open problems of this kind") + " will close at the next round (within 5 minutes)."
		}
		return result{Messages: []string{msg}, Follow: follow}, nil
	case "limit":
		p, ok := limitParam(f)
		if !ok {
			return result{}, fmt.Errorf("I do not know which limit to change")
		}
		amt, err := readAmount(f["value"], p, limitShort(kind, p))
		if err != nil {
			return result{}, err
		}
		st, err := findings.SetCheck(actor, kind, nil, map[string]float64{p.Key: amt})
		if err != nil {
			return result{}, err
		}
		return result{Messages: []string{fmt.Sprintf("Done. For %s, “%s” is now %s (it was %s). It applies from the next round (within 5 minutes).",
			title, limitShort(kind, p), amountWords(p, st.Values[p.Key]), amountWords(p, before.Values[p.Key]))}, Follow: follow}, nil
	case "reset":
		if _, err := findings.ResetCheck(actor, kind); err != nil {
			return result{}, err
		}
		return result{Messages: []string{"Done. " + title + " is back to its standard limits and is on."}, Follow: follow}, nil
	}
	return result{}, fmt.Errorf("I do not know what to change")
}

func verifyCheckSet(db *gorm.DB, actor userModel.Users, f fields) []string {
	st, ok := stateOf(db, f, f["check"])
	if !ok {
		return []string{"Problem: I could not read the check settings afterwards."}
	}
	switch f["what"] {
	case "off":
		if st.Enabled {
			return []string{"Problem: the check still shows as on."}
		}
		return []string{"the check now shows as off."}
	case "on":
		if !st.Enabled {
			return []string{"Problem: the check still shows as off."}
		}
		return []string{"the check now shows as on."}
	case "limit":
		p, ok := limitParam(f)
		if !ok {
			return nil
		}
		amt, _ := readAmount(f["value"], p, "")
		if st.Values[p.Key] != amt {
			return []string{fmt.Sprintf("Problem: the saved limit is %s, not %s.", amountWords(p, st.Values[p.Key]), amountWords(p, amt))}
		}
		return []string{"the saved limit is now " + amountWords(p, st.Values[p.Key]) + "."}
	case "reset":
		if !st.Enabled || st.Customised {
			return []string{"Problem: the check does not show as standard and on."}
		}
		return []string{"the check shows its standard limits and is on."}
	}
	return nil
}

var moderateIncidentsRe = regexp.MustCompile(`\bmoderate\b.*\bincidents?\b|\bincidents?\b.*\bmoderate\b`)

// checkSetPre reads the sentence: which check, what to do with it, which limit and what number.
func checkSetPre(db *gorm.DB, text string, f fields) []string {
	for _, k := range []string{"check", "what", "param", "value"} { // the general reader may have guessed; this one knows better
		delete(f, k)
	}
	n := spoken(normalise(text))
	var notes []string
	kind := matchCheckKind(n)
	if kind != "" {
		f["check"] = kind
	}
	what := ""
	amount := lastNumber(text)
	switch {
	case resetWordsRe.MatchString(n):
		what = "reset"
	case offWordsRe.MatchString(n) && amount == "":
		what = "off"
	case onWordsRe.MatchString(n) && amount == "" && !limitWordsRe.MatchString(n):
		what = "on"
	case amount != "" || (limitWordsRe.MatchString(n) && regexp.MustCompile(`\b(limit|limits|threshold|thresholds)\b`).MatchString(n)):
		what = "limit"
	}
	if what == "limit" && kind != "" && len(checkParams(kind)) == 0 {
		notes = append(notes, "“"+checkTitle(kind)+"” has no limit to change: it can only be switched on or off.")
		what = ""
	}
	if what != "" {
		f["what"] = what
	}
	if what == "limit" && kind == "" && amount != "" && moderateIncidentsRe.MatchString(n) {
		// "watch moderate incidents after 4 times the limit": both incident checks have this limit, so the person is asked which check.
		f["param"] = "moderate_factor"
		f["value"] = amount
	}
	if what == "limit" && kind != "" {
		ps := checkParams(kind)
		if len(ps) == 1 {
			f["param"] = ps[0].Key
		} else if key := guessParam(kind, n, amount); key != "" {
			f["param"] = key
		}
		if _, ok := limitParam(f); ok && amount != "" {
			f["value"] = amount
			if norm, err := checkLimitValue(db, amount, f); err != nil {
				notes = append(notes, err.Error())
				delete(f, "value")
			} else {
				f["value"] = norm
			}
		} else if amount != "" {
			notes = append(notes, "Which limit do you mean? I will then ask for the number.")
		}
	}
	return notes
}

// ---------------------------------------------------------------- the daily morning summary (action)

var (
	digestHourRe  = regexp.MustCompile(`\b(?:at|by|around|before|to|for|hour)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?`)
	digestHour2Re = regexp.MustCompile(`\b(\d{1,2})\s*(am|pm)\b`)
	digestOffRe   = regexp.MustCompile(`\b(turn (it |them )?off|switch (it |them )?off|stop|disable|cancel|mute|silence|pause|no more|dont|do not|enough|off)\b`)
	digestOnRe    = regexp.MustCompile(`\b(turn (it |them )?on|switch (it |them )?on|enable|start|resume|back on|on again)\b`)
)

func checkDigestHour(_ *gorm.DB, v string, _ fields) (string, error) {
	t := strings.ToLower(strings.TrimSpace(v))
	t = strings.NewReplacer("o'clock", "", "oclock", "", "hours", "", "hrs", "", "a.m.", "am", "p.m.", "pm").Replace(t)
	hhmm, err := parseTime(strings.TrimSpace(t))
	if err != nil {
		return "", fmt.Errorf("I could not read that hour. Type it like 8 or 8 am.")
	}
	if !strings.HasSuffix(hhmm, ":00") {
		return "", fmt.Errorf("The summary goes out on the hour, so please give a whole hour such as 8 or 8 am.")
	}
	h, _ := strconv.Atoi(hhmm[:2])
	if h < 4 || h > 12 {
		return "", fmt.Errorf("The morning summary can go out between 4 am and 12 noon (Nigerian time), so %s does not work. Please choose an hour in that range.", hourWords(h))
	}
	return strconv.Itoa(h), nil
}

func digestHourOf(f fields) int { h, _ := strconv.Atoi(f["hour"]); return h }

func digestSetPre(db *gorm.DB, text string, f fields) []string {
	delete(f, "what")
	delete(f, "hour")
	n := spoken(normalise(text))
	low := strings.ToLower(text)
	hour := ""
	if m := digestHourRe.FindStringSubmatch(low); m != nil {
		hour = m[1]
		if m[2] != "" {
			hour += ":" + m[2]
		}
		if m[3] != "" {
			hour += " " + m[3]
		}
	} else if m := digestHour2Re.FindStringSubmatch(low); m != nil {
		hour = m[1] + " " + m[2]
	}
	var notes []string
	switch {
	case digestOffRe.MatchString(n):
		f["what"] = "off"
	case hour != "":
		f["what"] = "hour"
	case digestOnRe.MatchString(n):
		f["what"] = "on"
	}
	if f["what"] == "hour" && hour != "" {
		if norm, err := checkDigestHour(db, hour, f); err != nil {
			notes = append(notes, err.Error())
		} else {
			f["hour"] = norm
		}
	}
	return notes
}

func digestSummary(db *gorm.DB, f fields) []string {
	switch f["what"] {
	case "off":
		return []string{"Turn off the daily morning summary.", "This is one setting for all the Admins: nobody will get the summary notification until it is turned on again. You can still ask me for it any time."}
	case "on":
		return []string{"Turn on the daily morning summary.", "Every Admin gets one notification a day, from the hour that is set, with the same summary I would give you here."}
	case "hour":
		return []string{fmt.Sprintf("Send the daily morning summary from %s (Nigerian time), and make sure it is on.", hourWords(digestHourOf(f))),
			"This is one setting for all the Admins. It is sent once a day, the first time the server runs after that hour."}
	}
	return []string{"Change the daily morning summary."}
}

func digestLine(d findings.DigestState) string {
	if !d.Enabled {
		return "The daily morning summary is off."
	}
	return "The daily morning summary is on and goes out from " + hourWords(d.Hour) + " (Nigerian time)."
}

func executeDigestSet(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	yes, no := true, false
	var d findings.DigestState
	var err error
	switch f["what"] {
	case "off":
		d, err = findings.SetDigest(actor, &no, nil)
	case "on":
		d, err = findings.SetDigest(actor, &yes, nil)
	case "hour":
		h := digestHourOf(f)
		d, err = findings.SetDigest(actor, &yes, &h)
	default:
		return result{}, fmt.Errorf("I do not know what to change")
	}
	if err != nil {
		return result{}, err
	}
	return result{Messages: []string{"Done. " + digestLine(d)}}, nil
}

func verifyDigestSet(db *gorm.DB, actor userModel.Users, f fields) []string {
	d, err := findings.GetDigest(actor)
	if err != nil {
		return []string{"Problem: I could not read the summary setting afterwards."}
	}
	switch f["what"] {
	case "off":
		if d.Enabled {
			return []string{"Problem: the summary still shows as on."}
		}
	case "on":
		if !d.Enabled {
			return []string{"Problem: the summary still shows as off."}
		}
	case "hour":
		if !d.Enabled || d.Hour != digestHourOf(f) {
			return []string{fmt.Sprintf("Problem: the saved setting is %s, hour %d.", map[bool]string{true: "on", false: "off"}[d.Enabled], d.Hour)}
		}
	}
	return []string{strings.ToLower(digestLine(d)[:1]) + digestLine(d)[1:]}
}

func init() {
	flows = append(flows,
		flowDef{
			ID: "adm-morning", Title: "The morning summary: what is on today",
			Keywords: []string{"morning summary", "morning briefing", "day summary", "summary of the day", "how is today looking"},
			Lookup:   lookupMorning,
		},
		flowDef{
			ID: "adm-checks-list", Title: "Which problem checks are on, and their limits",
			Keywords: []string{"problem checks", "which checks are on", "show the checks", "check limits", "what are the limits"},
			Lookup:   lookupChecksList,
		},
		flowDef{
			ID: "adm-check-set", Title: "Turn a problem check off or on, change a limit, or put it back",
			Keywords: []string{"turn off a check", "turn on a check", "change a check limit", "switch off the check", "reset a check", "change a limit"},
			Pre:      checkSetPre,
			Fields: []fieldDef{
				{Key: "check", Kind: model.KindChoice, Prompt: "Which check?", Options: checkChoiceOptions,
					Why: "There are 13 problem checks, each watching for one kind of trouble. I need to know which one you mean."},
				{Key: "what", Kind: model.KindChoice, Prompt: "What should I do with it?", Options: checkWhatOptions,
					Why: "A check can be switched off or on, one of its limits can be changed, or it can be put back to the standard limits it always had."},
				{Key: "param", Kind: model.KindChoice, Prompt: "Which limit?", Options: checkParamOptions,
					When: func(f fields) bool { return f["what"] == "limit" && len(checkParams(f["check"])) > 1 },
					Why:  "This check has more than one limit (for example when to warn and when to call it urgent)."},
				{Key: "value", Kind: model.KindText, Prompt: "What should the new limit be? Type a whole number, for example 30.", Check: checkLimitValue,
					When: func(f fields) bool { return f["what"] == "limit" },
					Why:  "Every limit has a lowest and a highest number allowed. I check yours before changing anything, and I will tell you the range if it does not fit."},
			},
			Summary: checkSetSummary,
			Execute: executeCheckSet,
			Verify:  verifyCheckSet,
			Explain: func(db *gorm.DB, f fields) []string {
				return []string{"The system looks for problems by itself every few minutes. A check you turn off is not run, and its open problems close themselves with the note “this check was turned off”.",
					"Nothing was ever changed before: the standard limits are what the checks always used. Every change you make is written in the audit trail."}
			},
		},
		flowDef{
			ID: "adm-digest-set", Title: "Turn the daily morning summary on or off, or change its hour",
			Keywords: []string{"turn off the morning notification", "stop the daily summary", "morning summary hour", "daily summary hour", "no more morning messages"},
			Pre:      digestSetPre,
			Fields: []fieldDef{
				{Key: "what", Kind: model.KindChoice, Prompt: "What do you want to do with the daily morning summary?", Options: func(*gorm.DB, fields) []model.Option {
					return []model.Option{{Value: "off", Label: "Turn it off"}, {Value: "on", Label: "Turn it on"}, {Value: "hour", Label: "Change the hour it is sent"}}
				}, Why: "The summary is a notification every Admin gets once a morning. It can be switched off, or sent earlier or later."},
				{Key: "hour", Kind: model.KindText, Prompt: "From which hour (4 am to 12 noon, Nigerian time)? For example 8 or 7 am.", Check: checkDigestHour,
					When: func(f fields) bool { return f["what"] == "hour" },
					Why:  "It goes out once, the first time the server checks after this hour. Only hours from 4 am to 12 noon are allowed."},
			},
			Summary: digestSummary,
			Execute: executeDigestSet,
			Verify:  verifyDigestSet,
		},
	)
}
