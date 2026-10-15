package usecase

// Planning a meeting by sentence. "plan a meeting with Musa tomorrow at 10am" fills the person, the day and the time
// (Nigerian time, WAT), and the Assistant asks only for what is still missing (usually the title). Rule-based, no AI.
//   - a person: "with Musa" (or several: "with Musa and Tom"); when two people share the name the Assistant asks
//     "which one?" with their names as buttons, then goes on with the one chosen;
//   - a day: today, tomorrow, a weekday, "next monday", "20 oct", "20th october" (the general date reader), and the
//     same words with a typo ("tomorow", "frday");
//   - a time: 10am, 10:30, 2pm, "at 14:00", "10 in the morning", "by 3 o'clock", "at 10", noon.
// Nothing is changed here about the clash check or the editing of a planned meeting: this only fills the questions.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

var (
	meetColonRe   = regexp.MustCompile(`\b(\d{1,2}):(\d{2})\s?(am|pm)?\b`)
	meetDotRe     = regexp.MustCompile(`\b(\d{1,2})\.(\d{2})\s?(am|pm)\b`)
	meetAmPmRe    = regexp.MustCompile(`\b(\d{1,2})\s?(am|pm)\b`)
	meetOclockRe  = regexp.MustCompile(`\b(\d{1,2})\s?oclock\b`)
	meetInThe     = regexp.MustCompile(`\b(\d{1,2}) in the (morning|mornin|afternoon|evening|evenin|night)\b`)
	meetAtHourRe  = regexp.MustCompile(`(?:\b(?:at|by|around|for|from)\s+|@\s?)(\d{1,2})\b`)
	meetNoonRe    = regexp.MustCompile(`\b(noon|midday|mid day)\b`)
	meetPeriodRe  = regexp.MustCompile(`\b(morning|mornin|afternoon|evening|evenin|night|tonight)\b`)
	meetNotAnHour = regexp.MustCompile(`^\s*(?:[:.]\d|st\b|nd\b|rd\b|th\b|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|day|week|month|year|people|persons?|staff|guests?|attendees?|officers?|volunteers?|minutes?|mins?|hours?|hrs?|times?|members?|percent|%)`)
)

// meetingClock reads the time of day a sentence names, as "HH:MM" (24 hours).
func meetingClock(text string) (string, bool) {
	s := strings.ToLower(text)
	s = strings.NewReplacer("a.m.", "am", "p.m.", "pm", "a.m", "am", "p.m", "pm", "o'clock", "oclock", "o’clock", "oclock", "o clock", "oclock").Replace(s)
	period := ""
	if m := meetPeriodRe.FindString(s); m != "" {
		switch {
		case strings.HasPrefix(m, "morn"):
			period = "morning"
		case strings.HasPrefix(m, "after"):
			period = "afternoon"
		case strings.HasPrefix(m, "even"):
			period = "evening"
		default:
			period = "night"
		}
	}
	atoi := func(x string) int { n, _ := strconv.Atoi(x); return n }
	done := func(h, min int) (string, bool) {
		if h < 0 || h > 23 || min < 0 || min > 59 {
			return "", false
		}
		return fmt.Sprintf("%02d:%02d", h, min), true
	}
	// hour by itself, with the part of the day when it was said ("10 in the morning"), else the usual guess for a meeting
	withPeriod := func(h int, p string) int {
		switch p {
		case "morning":
			if h == 12 {
				return 0
			}
		case "afternoon", "evening":
			if h < 12 {
				return h + 12
			}
		case "night":
			if h >= 5 && h < 12 {
				return h + 12
			}
			if h == 12 {
				return 0
			}
		default:
			if h >= 1 && h <= 6 { // nobody meets at 3 in the morning: "at 3" means 3 pm
				return h + 12
			}
		}
		return h
	}
	apm := func(h int, ap string) int {
		if ap == "am" && h == 12 {
			return 0
		}
		if ap == "pm" && h < 12 {
			return h + 12
		}
		return h
	}
	if m := meetColonRe.FindStringSubmatch(s); m != nil {
		h, min := atoi(m[1]), atoi(m[2])
		if m[3] != "" {
			if h < 1 || h > 12 {
				return "", false
			}
			return done(apm(h, m[3]), min)
		}
		// No am/pm: the same guess as for "at 2" (a meeting at 2:30 means 2:30 pm), unless it was written as a 24 hour
		// time with a leading zero ("07:30").
		if h <= 12 && !(len(m[1]) == 2 && m[1][0] == '0') {
			return done(withPeriod(h, period), min)
		}
		return done(h, min)
	}
	if m := meetDotRe.FindStringSubmatch(s); m != nil {
		h := atoi(m[1])
		if h < 1 || h > 12 {
			return "", false
		}
		return done(apm(h, m[3]), atoi(m[2]))
	}
	if m := meetAmPmRe.FindStringSubmatch(s); m != nil {
		h := atoi(m[1])
		if h < 1 || h > 12 {
			return "", false
		}
		return done(apm(h, m[2]), 0)
	}
	if m := meetInThe.FindStringSubmatch(s); m != nil {
		h := atoi(m[1])
		p := "morning"
		switch {
		case strings.HasPrefix(m[2], "after"):
			p = "afternoon"
		case strings.HasPrefix(m[2], "even"):
			p = "evening"
		case m[2] == "night":
			p = "night"
		}
		if h < 1 || h > 12 {
			return "", false
		}
		return done(withPeriod(h, p), 0)
	}
	if m := meetOclockRe.FindStringSubmatch(s); m != nil {
		h := atoi(m[1])
		if h < 1 || h > 12 {
			return "", false
		}
		return done(withPeriod(h, period), 0)
	}
	if meetNoonRe.MatchString(s) {
		return "12:00", true
	}
	for _, loc := range meetAtHourRe.FindAllStringSubmatchIndex(s, -1) {
		h := atoi(s[loc[2]:loc[3]])
		if meetNotAnHour.MatchString(s[loc[3]:]) || h < 1 || h > 23 {
			continue
		}
		if h <= 12 {
			return done(withPeriod(h, period), 0)
		}
		return done(h, 0)
	}
	return "", false
}

// ---------------------------------------------------------------- the day, with typos

var meetDayWords = []string{"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}

var meetDayShort = map[string]string{"tmrw": "tomorrow", "tmr": "tomorrow", "2moro": "tomorrow", "2morrow": "tomorrow", "tomoro": "tomorrow", "2day": "today", "tonight": "today",
	"wensday": "wednesday", "wednesay": "wednesday", "thurs": "thursday", "tues": "tuesday", "satday": "saturday", "sarturday": "saturday"}

// meetingDay reads a day word with a typo in it ("tomorow", "frday", "next mondy"). The general reader has already
// had its turn: this is only for what it did not understand.
func meetingDay(text string) (string, bool) {
	toks := strings.Fields(normalise(text))
	for i, t := range toks {
		word := ""
		switch {
		case meetDayShort[t] != "":
			word = meetDayShort[t]
		case len(t) >= 6 && fuzzyEq(t, "tomorrow"):
			word = "tomorrow"
		case len(t) >= 5 && fuzzyEq(t, "today"):
			word = "today"
		default:
			for _, d := range meetDayWords {
				if len(t) >= 5 && fuzzyEq(t, d) {
					word = d
					break
				}
			}
		}
		if word == "" {
			continue
		}
		if i > 0 && toks[i-1] == "next" && word != "today" && word != "tomorrow" {
			word = "next " + word
		}
		if d, err := parseDate(word); err == nil {
			return d, true
		}
	}
	return "", false
}

// ---------------------------------------------------------------- the person and the title

var meetWithStop = toSet("tomorrow", "today", "tonight", "on", "at", "by", "for", "next", "this", "in", "about", "regarding", "to", "from", "every", "around",
	"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "am", "pm", "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
	"january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december", "tmrw", "noon", "midday", "later", "soon", "please")

var meetNameSep = regexp.MustCompile(`(?i)\s*(?:,|;|&|\band\b)\s*`)

// meetingWith returns the names after "with" ("with Musa and Tom tomorrow" gives Musa, Tom).
func meetingWith(text string) []string {
	words := strings.Fields(text)
	at := -1
	for i, w := range words {
		if strings.EqualFold(strings.Trim(w, ".,;:!?"), "with") {
			at = i
			break
		}
	}
	if at < 0 {
		return nil
	}
	var got []string
	for _, w := range words[at+1:] {
		bare := strings.ToLower(strings.Trim(w, ".,;:!?"))
		if meetWithStop[bare] || (bare != "" && bare[0] >= '0' && bare[0] <= '9') {
			break
		}
		got = append(got, w)
		if strings.HasSuffix(w, ".") { // the sentence ends
			break
		}
	}
	var names []string
	for _, n := range meetNameSep.Split(strings.Join(got, " "), -1) {
		n = strings.Trim(strings.TrimSpace(n), ".,;:!?")
		low := strings.ToLower(n)
		if n == "" || low == "me" || low == "us" || low == "him" || low == "her" || low == "them" {
			continue
		}
		names = append(names, n)
	}
	return names
}

var meetTitleRe = regexp.MustCompile(`(?i)\b(?:about|regarding|titled|called|on the topic of)\s+(.+?)(?:\s+(?:on|at|by|for|with|tomorrow|today|tonight|next|this|from)\b|[,.;]|$)`)

// meetingTitle: "a meeting about the gate plan on friday" is "the gate plan".
func meetingTitle(text string) string {
	m := meetTitleRe.FindStringSubmatch(text)
	if m == nil {
		return ""
	}
	t := strings.TrimSpace(m[1])
	if len(strings.Fields(t)) == 0 || len(strings.Fields(t)) > 12 {
		return ""
	}
	return strings.ToUpper(t[:1]) + t[1:]
}

func personFullName(db *gorm.DB, id string) string {
	n, ok := num(id)
	if !ok {
		return ""
	}
	var rows []personRow
	db.Table("users").Select("users.id AS id, users.firstname AS firstname, users.lastname AS lastname, users.user_name AS user_name").Where("users.id = ?", n).Limit(1).Scan(&rows)
	if len(rows) == 0 {
		return ""
	}
	if name := strings.TrimSpace(rows[0].Firstname + " " + rows[0].Lastname); name != "" {
		return name
	}
	return rows[0].UserName
}

// planMeetingPre fills the questions the sentence already answers.
func planMeetingPre(db *gorm.DB, text string, f fields) []string {
	var said []string
	if _, has := f["date"]; !has {
		if d, ok := meetingDay(text); ok {
			f["date"] = d
			said = append(said, "Day: "+prettyDate(d))
		}
	}
	if _, has := f["time"]; !has {
		if tm, ok := meetingClock(text); ok {
			f["time"] = tm
			said = append(said, "Time: "+meetingClockWords(tm))
		}
	}
	if _, has := f["title"]; !has {
		if t := meetingTitle(text); t != "" {
			f["title"] = t
			said = append(said, "About: "+t)
		}
	}
	if _, has := f["people"]; !has && f["invitee_ask"] == "" {
		var names, pins []string // the people who are sure (or kept as guests), in the order said, and who they are exactly
		type unsure struct {
			name  string
			cands []string
		}
		var asks []unsure
		var guests []string
		for _, n := range meetingWith(text) {
			toks := strings.Fields(normalise(n))
			id, hints := extractPerson(db, toks, strings.ToLower(n), map[string]bool{})
			switch {
			case id != "":
				full := personFullName(db, id)
				names, pins = append(names, full), append(pins, pinOf(full, id))
			case len(hints) >= 1 && len(asks) < meetingInviteeSlots:
				// One near match is never taken as sure: "Did you mean Bola Ade?" Several: "which one?"
				u := unsure{name: n}
				for _, h := range hints {
					u.cands = append(u.cands, h.Value)
				}
				asks = append(asks, u)
			default:
				// Nobody matches (or too many are unsure to ask about): kept as a guest, never dropped.
				names, pins = append(names, n), append(pins, pinOf(n, "0"))
				guests = append(guests, n)
			}
		}
		if len(guests) > 0 {
			said = append(said, "No account found for "+strings.Join(guests, ", ")+": kept as a guest")
		}
		switch {
		case len(asks) > 0:
			f["invitee_ask"] = "1"
			for k, a := range asks {
				f["invitee_name"+inviteeSuffix(k)] = a.name
				f["invitee_cands"+inviteeSuffix(k)] = strings.Join(a.cands, ",")
				if len(a.cands) == 1 {
					said = append(said, "I am not sure who “"+a.name+"” is: I will ask")
				} else {
					said = append(said, "More than one person is called “"+a.name+"”: I will ask which one")
				}
			}
			f["people_rest"] = strings.Join(names, ", ")
			f["people_ids_rest"] = strings.Join(pins, "|")
		case len(names) > 0:
			f["people"] = strings.Join(names, ", ")
			f["people_ids"] = strings.Join(pins, "|")
			said = append(said, "With: "+f["people"])
		}
	}
	if len(said) == 0 {
		return nil
	}
	return []string{"I understood: " + strings.Join(said, "; ") + "."}
}

// meetingClockWords writes "14:00" as "2:00 pm".
func meetingClockWords(hhmm string) string {
	h, _ := strconv.Atoi(hhmm[:2])
	suffix := "am"
	if h >= 12 {
		suffix = "pm"
	}
	if h%12 == 0 {
		h = 12
	} else {
		h %= 12
	}
	return fmt.Sprintf("%d:%s %s", h, hhmm[3:], suffix)
}
