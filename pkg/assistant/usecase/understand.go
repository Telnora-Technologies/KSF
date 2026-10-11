package usecase

// Understanding a whole sentence, without any AI: the Assistant reads what the Admin typed,
// recognises the real people, operations, teams, dates and times in it (against the database),
// and fills in as many of the action's questions as it can. Every guess goes through exactly the
// same validation as a typed or tapped answer, and the Admin still sees a summary and says Yes
// before anything happens. It also forgives typos ("danty", "ops michel", "creat an operashun").

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- typo tolerance

func levenshtein(a, b string) int {
	ra, rb := []rune(a), []rune(b)
	if len(ra) == 0 {
		return len(rb)
	}
	if len(rb) == 0 {
		return len(ra)
	}
	prev := make([]int, len(rb)+1)
	cur := make([]int, len(rb)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(ra); i++ {
		cur[0] = i
		for j := 1; j <= len(rb); j++ {
			cost := 1
			if ra[i-1] == rb[j-1] {
				cost = 0
			}
			cur[j] = min(prev[j]+1, cur[j-1]+1, prev[j-1]+cost)
		}
		prev, cur = cur, prev
	}
	return prev[len(rb)]
}

// fuzzyEq says two words are the same word with a typo: short words must match exactly, medium
// words may differ by one letter, long words by two.
func fuzzyEq(a, b string) bool {
	if a == b {
		return true
	}
	la, lb := len([]rune(a)), len([]rune(b))
	shorter := min(la, lb)
	allowed := 0
	switch {
	case shorter <= 3:
		return false
	case shorter <= 5:
		allowed = 1
	default:
		allowed = 2
	}
	if la-lb > allowed || lb-la > allowed {
		return false
	}
	return levenshtein(a, b) <= allowed
}

// wordCanon folds the many ways of saying the same thing into one word, for matching only.
var wordCanon = map[string]string{
	"make": "create", "build": "create", "setup": "create",
	"register": "add", "enrol": "add", "enroll": "add", "include": "add", "put": "add", "place": "add",
	"finish": "end", "terminate": "end",
	"restore": "reactivate", "reopen": "reactivate",
}

func canonTokens(s string) []string {
	toks := strings.Fields(normalise(s))
	for i, t := range toks {
		if c, ok := wordCanon[t]; ok {
			toks[i] = c
		}
	}
	return toks
}

// containsWord reports whether some token of toks is the word w (allowing a typo for longer words).
func containsWord(toks []string, w string) bool {
	for _, t := range toks {
		if fuzzyEq(t, w) {
			return true
		}
	}
	return false
}

// findPhrase finds the words of phrase, in order and next to each other (typos allowed), inside
// toks. It returns the index where it starts.
func findPhrase(toks, phrase []string) (int, bool) {
	if len(phrase) == 0 || len(phrase) > len(toks) {
		return 0, false
	}
	for i := 0; i+len(phrase) <= len(toks); i++ {
		ok := true
		for j, p := range phrase {
			if !fuzzyEq(toks[i+j], p) {
				ok = false
				break
			}
		}
		if ok {
			return i, true
		}
	}
	return 0, false
}

// ---------------------------------------------------------------- what was understood

type understood struct {
	// hints are the people (or other options) that might be what the Admin meant for a question
	// that could not be settled to one answer.
	hints map[string][]model.Option
	// echo says, field by field, what was understood from the sentence.
	echo []string
}

var fieldTitles = map[string]string{
	"operation": "Operation", "role": "Team", "person": "Person", "lead": "Team lead", "action": "Action",
	"name": "Name", "venue": "Venue", "date": "Date", "end_date": "Last day", "start_time": "Starts",
	"end_time": "Ends", "firstname": "First name", "lastname": "Last name", "username": "Username",
	"phone": "Phone", "note": "Note", "period": "Period", "which": "Show", "audience": "Audience", "zone": "Zone", "coords": "Venue position", "radius": "Radius", "roles": "Teams", "title": "Title", "message": "Message",
}

var stopTokens = toSet(
	"a", "an", "the", "and", "or", "to", "on", "in", "at", "of", "for", "as", "with", "by", "is", "it", "its",
	"he", "she", "him", "her", "them", "this", "that", "please", "pls", "can", "you", "could", "would", "me", "my",
	"i", "want", "need", "now", "also", "then", "team", "lead", "leader", "member", "operation", "operations",
	"op", "ops", "roster", "user", "users", "account", "person", "people", "gideon", "commander", "password",
	"new", "temporary", "reset", "add", "put", "assign", "create", "move", "set", "who", "where", "is", "are", "show",
	"tell", "find", "locate", "position", "list", "give", "check", "checked", "today", "tomorrow", "name",
	"username", "phone", "number", "called", "named", "note", "message", "routine", "start", "end", "cancel",
	"archive", "reactivate", "delete", "remove", "hide", "from", "until", "till", "next", "make", "one",
)

func toSet(words ...string) map[string]bool {
	m := make(map[string]bool, len(words))
	for _, w := range words {
		m[w] = true
	}
	return m
}

// understand reads text and fills in f (which may already hold answers) for the action fl.
func understand(db *gorm.DB, fl *flowDef, text string, f fields) understood {
	u := understood{hints: map[string][]model.Option{}}
	if strings.TrimSpace(text) == "" || len(fl.Fields) == 0 {
		return u
	}
	toks := strings.Fields(normalise(text))
	lower := strings.ToLower(text)
	ex := extractFacts(text)
	consumed := map[string]bool{} // words used by an operation or team, so they are not read as names

	for _, w := range flowWords(fl) {
		consumed[w] = true
	}
	// The words of any operation name that is in the sentence belong to the operation: they are not
	// an action ("smart" is not "start") and not a person.
	opWords := map[string]bool{}
	var opNames []string
	db.Table("operations").Order("id DESC").Limit(100).Pluck("name", &opNames)
	for _, n := range opNames {
		pw := strings.Fields(normalise(n))
		if _, ok := findPhrase(toks, pw); ok {
			for _, w := range pw {
				opWords[w] = true
				consumed[w] = true
			}
		}
	}

	for i := range fl.Fields {
		fd := fl.Fields[i]
		if !applies(fd, f) {
			continue
		}
		if _, done := f[fd.Key]; done {
			continue
		}
		value, isChoice, ok := "", false, false
		switch fd.Kind {
		case model.KindChoice:
			if fd.Key == "audience" {
				value, ok = guessAudience(toks, opWords)
				isChoice = ok
				break
			}
			optsFn := fd.Options
			if fd.Match != nil {
				optsFn = fd.Match
			}
			if opts := optsFn(db, f); len(opts) > 0 {
				value, ok = guessChoice(db, fd, opts, toks, opWords, consumed)
				isChoice = ok
			}
		case model.KindYesNo:
			if fd.Key == "lead" {
				value, ok = guessLead(strings.Join(toks, " "))
				isChoice = ok
			}
		case model.KindPerson:
			id, hints := extractPerson(db, toks, lower, consumed)
			if id != "" {
				value, isChoice, ok = id, true, true
			} else if len(hints) > 0 {
				u.hints[fd.Key] = hints
			}
		default: // text, date, time
			value, ok = guessText(fl, fd, text, toks, consumed, ex)
		}
		if !ok || value == "" {
			continue
		}
		var good bool
		if isChoice {
			good, _, _ = apply(db, fd, f, "", value)
		} else {
			good, _, _ = apply(db, fd, f, value, "")
		}
		if good {
			u.echo = append(u.echo, fieldTitle(fd.Key)+": "+displayValue(db, fd, f))
		}
	}
	return u
}

func fieldTitle(key string) string {
	if t, ok := fieldTitles[key]; ok {
		return t
	}
	return strings.ReplaceAll(key, "_", " ")
}

// displayValue is the stored answer of fd written for a person to read.
func displayValue(db *gorm.DB, fd fieldDef, f fields) string {
	v := f[fd.Key]
	switch fd.Kind {
	case model.KindPerson:
		return personName(db, v)
	case model.KindYesNo:
		if v == "yes" {
			return "yes"
		}
		return "no"
	case model.KindChoice:
		if fd.Options != nil {
			for _, o := range fd.Options(db, f) {
				if o.Value == v {
					if fd.Key == "operation" {
						return opName(db, v)
					}
					return o.Label
				}
			}
		}
	case model.KindDate:
		return prettyDate(v)
	}
	if fd.Key == "roles" {
		return rolesLabels(v)
	}
	return v
}

// flowWords are the words of the action's own keywords ("add", "roster"): not names.
func flowWords(fl *flowDef) []string {
	var out []string
	for _, k := range fl.Keywords {
		out = append(out, strings.Fields(normalise(k))...)
	}
	return out
}

// ---------------------------------------------------------------- choices (operation, team, action)

var choiceSynonyms = map[string]map[string][]string{
	"role": {
		"traffic_unit":          {"traffic", "traffic unit", "traffic team", "parking"},
		"surveillance":          {"surveillance", "cctv"},
		"access_control":        {"access control", "access"},
		"crowd_control":         {"crowd control", "crowd"},
		"quick_response":        {"quick response", "qrf", "quick response force"},
		"transport_lead":        {"transport lead"},
		"transport_dispatcher":  {"dispatcher", "transport dispatcher"},
		"transport_coordinator": {"coordinator", "transport coordinator"},
		"transport_conductor":   {"conductor", "transport conductor"},
	},
	"action": {
		"start":      {"start", "begin", "launch", "kick off"},
		"end":        {"end", "finish", "close", "stop", "wrap up", "terminate"},
		"cancel":     {"cancel", "call off", "abort"},
		"archive":    {"archive", "hide", "delete", "remove"},
		"reactivate": {"reactivate", "restore", "reopen", "bring back", "undo"},
	},
}

// guessChoice picks the option whose name (or a synonym of it) is in the sentence. The longest
// match wins; an operation is found by its name.
func guessChoice(db *gorm.DB, fd fieldDef, opts []model.Option, toks []string, opWords, consumed map[string]bool) (string, bool) {
	bestVal, bestLen := "", 0
	// Teams and actions are matched on exact words (typos allowed only in long words), and never
	// on the words of an operation name; an operation is found by its name, typos allowed.
	search := toks
	if fd.Key != "operation" {
		search = make([]string, 0, len(toks))
		for _, t := range toks {
			if !opWords[t] {
				search = append(search, t)
			}
		}
	}
	var bestWords []string
	for _, o := range opts {
		var phrases []string
		switch fd.Key {
		case "operation":
			phrases = []string{opName(db, o.Value)}
		default:
			phrases = append(phrases, o.Label, strings.ReplaceAll(o.Value, "_", " "))
			phrases = append(phrases, choiceSynonyms[fd.Key][o.Value]...)
		}
		for _, p := range phrases {
			pw := strings.Fields(normalise(p))
			if len(pw) == 0 {
				continue
			}
			// the action words are matched against the sentence as typed; typos allowed
			find := findPhrase
			if fd.Key != "operation" {
				find = findPhraseCareful
			}
			if _, ok := find(search, pw); ok && len(pw) > bestLen {
				bestVal, bestLen, bestWords = o.Value, len(pw), pw
			}
		}
	}
	if bestVal == "" {
		return "", false
	}
	for _, w := range bestWords {
		consumed[w] = true
	}
	return bestVal, true
}

var (
	reNoLead = regexp.MustCompile(`\b(not (the |a )?(team )?lead(er)?|no (team )?lead(er)?|without (a )?lead|as (a )?member|just (a )?member)\b`)
	reLead   = regexp.MustCompile(`\b(lead|leader)\b`)
)

func guessLead(norm string) (string, bool) {
	if reNoLead.MatchString(norm) {
		return "no", true
	}
	if reLead.MatchString(norm) {
		return "yes", true
	}
	return "", false
}

// ---------------------------------------------------------------- people

type personCandidate struct {
	ID        uint
	Firstname string
	Lastname  string
	UserName  string
}

func loadPeople(db *gorm.DB) []personCandidate {
	var rows []personCandidate
	db.Table("users").Scopes(userModel.ActiveAccounts).
		Select("users.id AS id, users.firstname AS firstname, users.lastname AS lastname, users.user_name AS user_name").
		Limit(5000).Scan(&rows)
	return rows
}

// scorePerson rates how well the words of a sentence fit one person: a full name or a username is
// strong; only a first or last name is weak.
func scorePerson(p personCandidate, words []string, lowerText string) int {
	user := strings.ToLower(strings.TrimSpace(p.UserName))
	if len(user) >= 3 && containsUsername(lowerText, user) {
		return 10
	}
	first := strings.Fields(normalise(p.Firstname))
	last := strings.Fields(normalise(p.Lastname))
	hit := func(parts []string) (int, bool) {
		best := 0
		for _, part := range parts {
			if len([]rune(part)) < 3 {
				continue
			}
			for _, w := range words {
				if w == part {
					return 2, true
				}
				if fuzzyEq(w, part) && best < 1 {
					best = 1
				}
			}
		}
		return best, best > 0
	}
	f, fok := hit(first)
	l, lok := hit(last)
	switch {
	case fok && lok:
		return 8 + f + l
	case fok:
		return 2 + f
	case lok:
		return 2 + l
	}
	return 0
}

// extractPerson finds the one person a sentence is about (id), or the few it might be (hints).
func extractPerson(db *gorm.DB, toks []string, lowerText string, consumed map[string]bool) (string, []model.Option) {
	var words []string
	for _, t := range toks {
		if !stopTokens[t] && !consumed[t] && len([]rune(t)) >= 2 {
			words = append(words, t)
		}
	}
	if len(words) == 0 {
		return "", nil
	}
	people := loadPeople(db)
	top := 0
	var winners []personCandidate
	for _, p := range people {
		s := scorePerson(p, words, lowerText)
		switch {
		case s > top:
			top, winners = s, []personCandidate{p}
		case s == top && s > 0:
			winners = append(winners, p)
		}
	}
	if top == 0 {
		return "", nil
	}
	if top >= 4 && len(winners) == 1 {
		return strconv.FormatUint(uint64(winners[0].ID), 10), nil
	}
	hints := make([]model.Option, 0, 6)
	for i, p := range winners {
		if i >= 6 {
			break
		}
		pr := personRow{ID: p.ID, Firstname: p.Firstname, Lastname: p.Lastname, UserName: p.UserName}
		hints = append(hints, model.Option{Value: strconv.FormatUint(uint64(p.ID), 10), Label: pr.label()})
	}
	return "", hints
}

// searchPeopleFuzzy is the "did you mean" search: used when nobody matches the typed name exactly.
func searchPeopleFuzzy(db *gorm.DB, q string) []model.Option {
	words := strings.Fields(normalise(q))
	if len(words) == 0 {
		return nil
	}
	type scored struct {
		p personCandidate
		s int
	}
	var found []scored
	for _, p := range loadPeople(db) {
		if s := scorePerson(p, words, strings.ToLower(q)); s > 0 {
			found = append(found, scored{p, s})
		}
	}
	// best first
	for i := 1; i < len(found); i++ {
		for j := i; j > 0 && found[j].s > found[j-1].s; j-- {
			found[j], found[j-1] = found[j-1], found[j]
		}
	}
	out := make([]model.Option, 0, 6)
	for i, sc := range found {
		if i >= 6 {
			break
		}
		pr := personRow{ID: sc.p.ID, Firstname: sc.p.Firstname, Lastname: sc.p.Lastname, UserName: sc.p.UserName}
		out = append(out, model.Option{Value: strconv.FormatUint(uint64(sc.p.ID), 10), Label: pr.label()})
	}
	return out
}

// ---------------------------------------------------------------- dates, times and text

type foundDate struct {
	pos  int
	date string
}

type facts struct {
	dates      []foundDate
	startTime  string
	endTime    string
	name       string
	venue      string
	username   string
	phone      string
	firstname  string
	lastname   string
	note       string
	coords     string
	radius     string
	personText string
}

var monthNames = map[string]time.Month{
	"january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3, "april": 4, "apr": 4, "may": 5,
	"june": 6, "jun": 6, "july": 7, "jul": 7, "august": 8, "aug": 8, "september": 9, "sep": 9, "sept": 9,
	"october": 10, "oct": 10, "november": 11, "nov": 11, "december": 12, "dec": 12,
}

var weekdayNames = map[string]time.Weekday{
	"sunday": 0, "monday": 1, "tuesday": 2, "wednesday": 3, "thursday": 4, "friday": 5, "saturday": 6,
}

const monthAlt = `january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec`

var (
	reISODate    = regexp.MustCompile(`\b(\d{4}-\d{2}-\d{2})\b`)
	reSlashDate  = regexp.MustCompile(`\b(\d{1,2}/\d{1,2}/\d{4})\b`)
	reDayMonth   = regexp.MustCompile(`\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(` + monthAlt + `)\b(?:,?\s+(\d{4}))?`)
	reMonthDay   = regexp.MustCompile(`\b(` + monthAlt + `)\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?`)
	reWeekday    = regexp.MustCompile(`\b(next\s+|this\s+|on\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b`)
	reTodayTmrw  = regexp.MustCompile(`\b(today|tomorrow)\b`)
	reClock      = `(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})`
	reTimeRange  = regexp.MustCompile(`(?:from\s+)?` + reClock + `\s*(?:to|until|till|-|–)\s*` + reClock)
	reStartTime  = regexp.MustCompile(`\b(?:start(?:s|ing)?|begin(?:s|ning)?|from|at)\s+` + reClock)
	reEndTime    = regexp.MustCompile(`\b(?:end(?:s|ing)?|until|till|to)\s+` + reClock)
	reQuoted     = regexp.MustCompile(`["“]([^"”]{2,80})["”]`)
	reCalled     = regexp.MustCompile(`(?i)\b(?:called|named)\s+([^,.]+?)(?:\s+(?:at|in|on|from|for|starting|starts|tomorrow|today|venue|with|and|username|phone)\b|[,.]|$)`)
	reVenue      = regexp.MustCompile(`\b(?i:venue|at|in)\s+(?:the\s+)?([A-Z][^,.]*?)(?:\s+(?:on|from|for|starting|starts|tomorrow|today|and|at|called|named|with)\b|[,.]|$)`)
	reUsername   = regexp.MustCompile(`(?i)\busername\s+(?:is\s+|as\s+)?([A-Za-z0-9._-]{3,50})`)
	rePhone      = regexp.MustCompile(`(\+?\d[\d\s-]{6,16}\d)`)
	reAddUser    = regexp.MustCompile(`(?i)\b(?:user|account)\s+(?:for\s+|called\s+|named\s+)?([A-Za-z'-]{2,30})\s+([A-Za-z'-]{2,30})`)
	reNoteText   = regexp.MustCompile(`(?i)\b(?:note|message|saying|says?)\s*[:\-]?\s*["“]?(.+?)["”]?$`)
	notNameWords = toSet("with", "called", "named", "username", "phone", "for", "please", "and", "who", "that", "which", "in", "on", "at", "an", "a", "the")
)

func extractFacts(text string) facts {
	var x facts
	lower := strings.ToLower(text)
	now := time.Now().In(timeutil.WAT)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, timeutil.WAT)

	add := func(pos int, d time.Time) { x.dates = append(x.dates, foundDate{pos, d.Format("2006-01-02")}) }

	for _, m := range reTodayTmrw.FindAllStringSubmatchIndex(lower, -1) {
		d := today
		if lower[m[2]:m[3]] == "tomorrow" {
			d = today.AddDate(0, 0, 1)
		}
		add(m[0], d)
	}
	for _, m := range reISODate.FindAllStringSubmatchIndex(lower, -1) {
		if d, err := time.ParseInLocation("2006-01-02", lower[m[2]:m[3]], timeutil.WAT); err == nil {
			add(m[0], d)
		}
	}
	for _, m := range reSlashDate.FindAllStringSubmatchIndex(lower, -1) {
		if d, err := parseDate(lower[m[2]:m[3]]); err == nil {
			if t, err := time.ParseInLocation("2006-01-02", d, timeutil.WAT); err == nil {
				add(m[0], t)
			}
		}
	}
	monthDate := func(day int, mon time.Month, yearText string) (time.Time, bool) {
		year := today.Year()
		if yearText != "" {
			year, _ = strconv.Atoi(yearText)
		}
		d := time.Date(year, mon, day, 0, 0, 0, 0, timeutil.WAT)
		if d.Month() != mon { // 31 February and the like
			return d, false
		}
		if yearText == "" && d.Before(today) {
			d = d.AddDate(1, 0, 0)
		}
		return d, true
	}
	for _, m := range reDayMonth.FindAllStringSubmatchIndex(lower, -1) {
		day, _ := strconv.Atoi(lower[m[2]:m[3]])
		year := ""
		if m[6] >= 0 {
			year = lower[m[6]:m[7]]
		}
		if d, ok := monthDate(day, monthNames[lower[m[4]:m[5]]], year); ok {
			add(m[0], d)
		}
	}
	for _, m := range reMonthDay.FindAllStringSubmatchIndex(lower, -1) {
		day, _ := strconv.Atoi(lower[m[4]:m[5]])
		year := ""
		if m[6] >= 0 {
			year = lower[m[6]:m[7]]
		}
		if d, ok := monthDate(day, monthNames[lower[m[2]:m[3]]], year); ok {
			add(m[0], d)
		}
	}
	for _, m := range reWeekday.FindAllStringSubmatchIndex(lower, -1) {
		want := weekdayNames[lower[m[4]:m[5]]]
		ahead := (int(want) - int(today.Weekday()) + 7) % 7
		if ahead == 0 {
			ahead = 7
		}
		add(m[0], today.AddDate(0, 0, ahead))
	}
	// dates in the order they were written, without repeats
	for i := 1; i < len(x.dates); i++ {
		for j := i; j > 0 && x.dates[j].pos < x.dates[j-1].pos; j-- {
			x.dates[j], x.dates[j-1] = x.dates[j-1], x.dates[j]
		}
	}
	uniq := x.dates[:0]
	for _, d := range x.dates {
		if len(uniq) == 0 || uniq[len(uniq)-1].date != d.date {
			uniq = append(uniq, d)
		}
	}
	x.dates = uniq

	if m := reTimeRange.FindStringSubmatch(lower); m != nil {
		if a, err := parseTime(m[1]); err == nil {
			if b, err := parseTime(m[2]); err == nil {
				x.startTime, x.endTime = a, b
			}
		}
	}
	if x.startTime == "" {
		if m := reStartTime.FindStringSubmatch(lower); m != nil {
			if a, err := parseTime(m[1]); err == nil {
				x.startTime = a
			}
		}
	}
	if x.endTime == "" {
		if m := reEndTime.FindStringSubmatch(lower); m != nil {
			if b, err := parseTime(m[1]); err == nil {
				x.endTime = b
			}
		}
	}

	if m := reQuoted.FindStringSubmatch(text); m != nil {
		x.name = strings.TrimSpace(m[1])
	} else if m := reCalled.FindStringSubmatch(text); m != nil {
		x.name = strings.TrimSpace(m[1])
	}
	if m := reVenue.FindStringSubmatch(text); m != nil {
		x.venue = strings.TrimSpace(m[1])
	}
	if m := reUsername.FindStringSubmatch(text); m != nil {
		x.username = m[1]
	}
	if m := rePhone.FindStringSubmatch(text); m != nil {
		x.phone = strings.Join(strings.Fields(strings.ReplaceAll(m[1], "-", "")), "")
	}
	if m := reAddUser.FindStringSubmatch(text); m != nil && !notNameWords[strings.ToLower(m[1])] && !notNameWords[strings.ToLower(m[2])] {
		x.firstname, x.lastname = m[1], m[2]
	}
	if m := reSaying.FindStringSubmatch(strings.TrimSpace(text)); m != nil {
		x.note = strings.TrimSpace(m[1])
	} else if m := reNoteText.FindStringSubmatch(strings.TrimSpace(text)); m != nil && !strings.EqualFold(m[0][:4], "mess") {
		x.note = strings.TrimSpace(m[1])
	}
	if m := coordsRe.FindStringSubmatch(text); m != nil && strings.Contains(m[0], ".") {
		if _, _, err := parseCoords(m[0]); err == nil {
			x.coords = m[0]
		}
	}
	if m := reRadius.FindStringSubmatch(lower); m != nil {
		x.radius = m[1]
	}
	return x
}

// guessText reads the sentence for one text, date or time question of an action.
func guessText(fl *flowDef, fd fieldDef, text string, toks []string, consumed map[string]bool, x facts) (string, bool) {
	switch fd.Key {
	case "date":
		if len(x.dates) > 0 {
			return x.dates[0].date, true
		}
	case "end_date":
		if len(x.dates) > 1 {
			return x.dates[len(x.dates)-1].date, true
		}
	case "start_time":
		return x.startTime, x.startTime != ""
	case "end_time":
		return x.endTime, x.endTime != ""
	case "venue":
		return x.venue, x.venue != ""
	case "username":
		return x.username, x.username != ""
	case "phone":
		return x.phone, x.phone != ""
	case "firstname":
		return x.firstname, x.firstname != ""
	case "lastname":
		return x.lastname, x.lastname != ""
	case "note":
		return x.note, x.note != ""
	case "message":
		if x.note != "" {
			return x.note, true
		}
		return x.name, x.name != ""
	case "coords":
		return x.coords, x.coords != ""
	case "radius":
		return x.radius, x.radius != ""
	case "roles":
		if r := rolesIn(toks); len(r) > 0 {
			return strings.Join(r, ","), true
		}
	case "name":
		if fl.ID == "create-operation" {
			return x.name, x.name != ""
		}
		// "where is Dante": the name is whatever is left once the question words are taken out
		var rest []string
		for _, t := range toks {
			if !stopTokens[t] && !consumed[t] {
				rest = append(rest, t)
			}
		}
		if len(rest) > 0 {
			return strings.Join(rest, " "), true
		}
	}
	return "", false
}

// describe lists what was understood, for the line "I understood: ...".
func (u understood) describe() string {
	if len(u.echo) == 0 {
		return ""
	}
	return fmt.Sprintf("I understood: %s.", strings.Join(u.echo, "; "))
}

// inferFlow is the second chance when no keyword matched: the SHAPE of the sentence still says what
// is wanted. "add Dante to Ops Michael surveillance" has no keyword, but an "add" word plus a team
// name is clearly about putting someone on a roster.
func inferFlow(db *gorm.DB, text string) *flowDef {
	toks := strings.Fields(normalise(text))
	// "end ops michael": an action word and an operation name is enough.
	for _, v := range []string{"end", "cancel", "archive", "reactivate", "start", "finish", "close"} {
		if !containsWord(toks, v) {
			continue
		}
		var names []string
		db.Table("operations").Order("id DESC").Limit(100).Pluck("name", &names)
		for _, n := range names {
			if _, ok := findPhrase(toks, strings.Fields(normalise(n))); ok {
				return findFlow("change-operation")
			}
		}
		break
	}
	verb := false
	for _, v := range []string{"add", "assign", "join", "enlist", "move", "put", "place", "register", "enrol", "enroll", "include"} {
		if containsWord(toks, v) {
			verb = true
			break
		}
	}
	if !verb {
		return nil
	}
	// "put Tunde on Zone B": an add word and a parking zone name is the zone-officer action.
	if db.Migrator().HasTable("parking_zones") {
		var zones []string
		db.Table("parking_zones").Limit(60).Pluck("name", &zones)
		for _, z := range zones {
			if _, ok := findPhrase(toks, strings.Fields(normalise(z))); ok {
				return findFlow("assign-zone-officer")
			}
		}
	}
	if n := len(rolesIn(toks)); n >= 2 {
		return findFlow("add-to-teams")
	} else if n == 1 {
		return findFlow("add-roster")
	}
	return nil
}

// findPhraseCareful is findPhrase for short, common words (team and action words): they must match
// exactly; only words of six letters or more may carry a typo.
func findPhraseCareful(toks, phrase []string) (int, bool) {
	if len(phrase) == 0 || len(phrase) > len(toks) {
		return 0, false
	}
	for i := 0; i+len(phrase) <= len(toks); i++ {
		ok := true
		for j, p := range phrase {
			if toks[i+j] != p && !(len([]rune(p)) >= 6 && fuzzyEq(toks[i+j], p)) {
				ok = false
				break
			}
		}
		if ok {
			return i, true
		}
	}
	return 0, false
}

// containsUsername says the username is a whole word of the sentence ("d.pogu" in "reset d.pogu"),
// not just a piece of another word ("admin" inside "lookadmin").
func containsUsername(lowerText, user string) bool {
	words := strings.FieldsFunc(lowerText, func(r rune) bool {
		return !(unicode.IsLetter(r) || unicode.IsDigit(r) || r == '.' || r == '_' || r == '-')
	})
	for _, w := range words {
		if strings.Trim(w, ".-_") == user {
			return true
		}
	}
	return false
}

var (
	reSaying = regexp.MustCompile(`(?i)\b(?:saying|says?)\b\s*[:\-]?\s*["“]?(.+?)["”]?$`)
	reRadius = regexp.MustCompile(`\b(\d{2,4})\s*(?:m|metres|meters)\b`)
)
