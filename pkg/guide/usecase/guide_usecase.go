package usecase

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/ksf-service/config/database"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/guide/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

const operationActive = "active"

// maxQuestionsPerHour keeps "ask a person" from being used to flood team leads and Admin.
const maxQuestionsPerHour = 5

var errGuideNotFound = errors.New("that guide was not found")

// roleLabels are the words a person sees for a role.
var roleLabels = map[string]string{
	"access_control":        "Access Control",
	"traffic_unit":          "Traffic Unit",
	"crowd_control":         "Crowd Control",
	"surveillance":          "Surveillance",
	"quick_response":        "QRF",
	"gideon":                "Gideon",
	"admin":                 "Admin",
	"monitoring_evaluation": "M&E",
	"unit_head":             "Unit Head",
	"team_member":           "Team member",
	"transport_lead":        "Transport Lead",
	"transport_dispatcher":  "Transport Dispatcher",
	"transport_coordinator": "Transport Coordinator",
	"transport_conductor":   "Transport Conductor",
}

func roleLabel(role string) string {
	if l, ok := roleLabels[role]; ok {
		return l
	}
	return strings.Title(strings.ReplaceAll(role, "_", " ")) //nolint:staticcheck // plain ASCII role names
}

// hatLabels are the plain words for the role a person is acting as (the "hat"), used in "You are signed in as ...".
var hatLabels = map[string]string{
	"admin":                 "Admin",
	"finance":               "Finance (the Faithful Steward)",
	"inventory":             "Inventory (the Guardian)",
	"secretariat":           "Secretariat (the Secretary)",
	"monitoring_evaluation": "M&E",
}

func hatLabel(role string) string {
	if l, ok := hatLabels[role]; ok {
		return l
	}
	return roleLabel(role)
}

// rosterRow is one line of a person's roster on a running operation.
type rosterRow struct {
	OperationID uint
	Role        string
	IsLead      bool
	Name        string
}

type opRow struct {
	OperationID uint
	Name        string
}

// personContext is everything the Guide needs to know about who is asking.
type personContext struct {
	roster   []rosterRow
	gideon   []opRow
	roles    []string
	isLead   bool
	isAdmin  bool
	isME     bool
	audience map[string]bool
	hat      string // the role the person is acting as (X-Acting-Role), or empty
}

func loadContext(db *gorm.DB, actor userModel.Users) (personContext, error) {
	c := personContext{audience: map[string]bool{model.AudienceEveryone: true}}
	if err := db.Raw(`SELECT sra.operation_id AS operation_id, sra.role AS role, sra.is_lead AS is_lead, op.name AS name
		FROM special_role_assignments sra
		JOIN operations op ON op.id = sra.operation_id AND op.status = ?
		WHERE sra.user_id = ? ORDER BY op.id, sra.role`, operationActive, actor.ID).Scan(&c.roster).Error; err != nil {
		return c, exception.HandleDBError(err)
	}
	if err := db.Raw(`SELECT id AS operation_id, name FROM operations WHERE gideon_id = ? AND status = ? ORDER BY id`,
		actor.ID, operationActive).Scan(&c.gideon).Error; err != nil {
		return c, exception.HandleDBError(err)
	}
	c.hat = string(actor.ActingRole)
	if c.hat != "" {
		// Wearing a hat: only the places that belong to that hat count (a field role's own roster rows, or the
		// Gideon's operations). In any other hat the person has no place on an operation as far as the Guide goes.
		kept := c.roster[:0]
		for _, r := range c.roster {
			if actor.RosterAppliesToRole(r.Role) {
				kept = append(kept, r)
			}
		}
		c.roster = kept
		if !actor.GideonApplies() {
			c.gideon = nil
		}
	}
	for _, r := range actor.Roles {
		if r.Role != nil && r.Role.Name != "" {
			c.roles = append(c.roles, string(r.Role.Name))
			c.audience[string(r.Role.Name)] = true
		}
	}
	for _, r := range c.roster {
		c.audience[r.Role] = true
		if r.IsLead {
			c.isLead = true
		}
	}
	if len(c.gideon) > 0 {
		c.audience["gideon"] = true
	}
	if c.isLead {
		c.audience[model.AudienceLead] = true
	}
	c.isAdmin = userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN)
	c.isME = userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING)
	return c, nil
}

// allowed says whether a guide is for this person.
func (c personContext) allowed(t guideTopic) bool {
	if t.LeadOnly && !c.isLead {
		return false
	}
	for _, a := range t.Audience {
		if c.audience[a] {
			return true
		}
	}
	return false
}

func (c personContext) topics() []guideTopic {
	out := make([]guideTopic, 0, len(catalog))
	for _, t := range catalog {
		if c.allowed(t) {
			out = append(out, t)
		}
	}
	return out
}

func summaries(ts []guideTopic) []model.TopicSummary {
	out := make([]model.TopicSummary, 0, len(ts))
	for _, t := range ts {
		out = append(out, model.TopicSummary{ID: t.ID, Title: t.Title, Category: t.Category})
	}
	return out
}

func clock(t time.Time) string { return t.In(timeutil.WAT).Format("3:04 pm") }

func joinNames(names []string) string {
	switch len(names) {
	case 0:
		return ""
	case 1:
		return names[0]
	}
	return strings.Join(names[:len(names)-1], ", ") + " and " + names[len(names)-1]
}

// buildFacts works out, for each running operation the person is on, where they stand today.
func buildFacts(db *gorm.DB, actor userModel.Users, c personContext) ([]model.OperationFact, error) {
	day := attendanceModel.DayKey(time.Now())
	var today []attendanceModel.Attendance
	// One check-in per operation, made on any day of it: the person's check-in on each running operation.
	if err := db.Where("user_id = ? AND (day = ? OR operation_id IN (SELECT id FROM operations WHERE status = ?))", actor.ID, day, operationActive).Find(&today).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	att := map[uint]attendanceModel.Attendance{}
	for _, a := range today {
		att[a.OperationId] = a
	}

	var facts []model.OperationFact
	index := map[uint]int{}
	roleOrder := map[uint][]string{}
	ledRole := map[uint]string{}
	for _, r := range c.roster {
		i, ok := index[r.OperationID]
		if !ok {
			facts = append(facts, model.OperationFact{OperationID: r.OperationID, Name: r.Name, Role: r.Role, TeamLeads: []string{}})
			i = len(facts) - 1
			index[r.OperationID] = i
		}
		roleOrder[r.OperationID] = append(roleOrder[r.OperationID], roleLabel(r.Role))
		if r.IsLead {
			facts[i].IsLead = true
			if ledRole[r.OperationID] == "" {
				ledRole[r.OperationID] = r.Role
			}
		}
	}
	for _, g := range c.gideon {
		i, ok := index[g.OperationID]
		if !ok {
			facts = append(facts, model.OperationFact{OperationID: g.OperationID, Name: g.Name, Role: "gideon", TeamLeads: []string{}})
			i = len(facts) - 1
			index[g.OperationID] = i
			roleOrder[g.OperationID] = nil
		}
		facts[i].IsGideon = true
		roleOrder[g.OperationID] = append([]string{"Gideon"}, roleOrder[g.OperationID]...)
	}

	for i := range facts {
		f := &facts[i]
		f.RoleLabel = joinNames(uniqueStrings(roleOrder[f.OperationID]))
		if a, ok := att[f.OperationID]; ok {
			f.CheckedIn = true
			t := a.CheckedInAt
			f.CheckedInAt = &t
			f.CheckedOutAt = a.CheckedOutAt
		}
		teamRole := ledRole[f.OperationID]
		if teamRole == "" {
			teamRole = f.Role
		}
		if !f.IsGideon || teamRole != "gideon" {
			var leads []struct{ Firstname, Lastname string }
			if err := db.Raw(`SELECT DISTINCT u.firstname AS firstname, u.lastname AS lastname
				FROM special_role_assignments l JOIN users u ON u.id = l.user_id AND u.deleted_at IS NULL
				WHERE l.operation_id = ? AND l.role = ? AND l.is_lead = ? AND l.user_id <> ?`,
				f.OperationID, teamRole, true, actor.ID).Scan(&leads).Error; err != nil {
				return nil, exception.HandleDBError(err)
			}
			for _, l := range leads {
				if n := strings.TrimSpace(l.Firstname + " " + l.Lastname); n != "" {
					f.TeamLeads = append(f.TeamLeads, n)
				}
			}
			var size int64
			db.Raw(`SELECT COUNT(DISTINCT user_id) FROM special_role_assignments WHERE operation_id = ? AND role = ?`,
				f.OperationID, teamRole).Scan(&size)
			f.TeamSize = int(size)
			if f.IsLead {
				var in int64
				db.Raw(`SELECT COUNT(DISTINCT a.user_id) FROM attendances a
					JOIN special_role_assignments s ON s.user_id = a.user_id AND s.operation_id = a.operation_id AND s.role = ?
					WHERE a.operation_id = ?`, teamRole, f.OperationID).Scan(&in)
				f.TeamCheckedIn = int(in)
			}
		}
		if f.IsGideon {
			var size, in int64
			db.Raw(`SELECT COUNT(DISTINCT user_id) FROM special_role_assignments WHERE operation_id = ?`, f.OperationID).Scan(&size)
			db.Raw(`SELECT COUNT(DISTINCT user_id) FROM attendances WHERE operation_id = ?`, f.OperationID).Scan(&in)
			f.TeamSize, f.TeamCheckedIn = int(size), int(in)
		}
	}
	return facts, nil
}

func uniqueStrings(in []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(in))
	for _, s := range in {
		if s != "" && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

func statusLine(f model.OperationFact) string {
	switch {
	case f.CheckedOutAt != nil:
		return "You checked out at " + clock(*f.CheckedOutAt) + "."
	case f.CheckedIn && f.CheckedInAt != nil:
		return "You checked in at " + clock(*f.CheckedInAt) + "."
	}
	return "You have not checked in yet."
}

func factLines(f model.OperationFact) []string {
	var lines []string
	if f.IsGideon && f.Role == "gideon" {
		lines = append(lines, "Today you command "+f.Name+".")
		lines = append(lines, fmt.Sprintf("%d people are on the roster and %d have checked in.", f.TeamSize, f.TeamCheckedIn))
		return lines
	}
	lines = append(lines, "Today you are on "+f.Name+", in "+f.RoleLabel+".")
	lines = append(lines, statusLine(f))
	switch {
	case f.IsLead:
		lines = append(lines, fmt.Sprintf("You lead the %s team on %s. %d of %d people have checked in.", f.RoleLabel, f.Name, f.TeamCheckedIn, f.TeamSize))
	case len(f.TeamLeads) > 0:
		lines = append(lines, "Your team lead is "+joinNames(f.TeamLeads)+".")
	}
	return lines
}

func greeting(first string, facts []model.OperationFact, c personContext, runningOps int64) (string, []string) {
	g := "Welcome back."
	if first != "" {
		g = "Welcome back, " + first + "."
	}
	switch {
	case len(facts) == 1:
		return g, factLines(facts[0])
	case len(facts) > 1:
		lines := []string{fmt.Sprintf("Today you are on %d running operations:", len(facts))}
		for _, f := range facts {
			lines = append(lines, "• "+f.Name+" ("+f.RoleLabel+"): "+statusLine(f))
		}
		return g, append(lines, "KSF will ask which one you mean when you check in.")
	case c.isAdmin:
		return g, []string{"You are signed in as Admin.", fmt.Sprintf("%d operation(s) are running.", runningOps)}
	case c.isME:
		return g, []string{"You are signed in as M&E.", fmt.Sprintf("%d operation(s) are running.", runningOps)}
	case c.hat != "" && c.hat != "gideon" && !userModel.IsFieldRole(userModel.Role(c.hat)):
		return g, []string{"You are signed in as " + hatLabel(c.hat) + "."}
	}
	return g, []string{"You are not on a running operation right now. Ask your team lead or Admin to add you."}
}

// GetMe is the Guide's opening screen: the greeting and the topics for this person's role.
func GetMe(actor userModel.Users) (model.Me, error) {
	db := database.GetDB()
	c, err := loadContext(db, actor)
	if err != nil {
		return model.Me{}, err
	}
	facts, err := buildFacts(db, actor, c)
	if err != nil {
		return model.Me{}, err
	}
	var running int64
	if len(facts) == 0 && (c.isAdmin || c.isME) {
		db.Raw(`SELECT COUNT(*) FROM operations WHERE status = ?`, operationActive).Scan(&running)
	}
	first := strings.TrimSpace(actor.Firstname)
	g, lines := greeting(first, facts, c, running)
	if len(facts) == 0 {
		// Nothing running, but an operation of theirs may be waiting for its start time.
		if up := upcomingLines(db, actor); len(up) > 0 {
			if c.isAdmin || c.isME {
				lines = append(lines, up...)
			} else {
				lines = up
			}
		}
	}
	if facts == nil {
		facts = []model.OperationFact{}
	}
	return model.Me{FirstName: first, Greeting: g, Lines: lines, Operations: facts, Topics: summaries(c.topics())}, nil
}

// GetTopic returns one guide, only if it is for this person.
func GetTopic(actor userModel.Users, id string) (model.Topic, error) {
	c, err := loadContext(database.GetDB(), actor)
	if err != nil {
		return model.Topic{}, err
	}
	for _, t := range catalog {
		if t.ID == id && c.allowed(t) {
			return t.Topic, nil
		}
	}
	return model.Topic{}, errGuideNotFound
}

// ---------------------------------------------------------------- asking

var stopWords = map[string]bool{
	"how": true, "do": true, "i": true, "a": true, "an": true, "the": true, "to": true, "my": true, "me": true,
	"what": true, "can": true, "is": true, "are": true, "where": true, "of": true, "in": true, "on": true, "it": true,
	"for": true, "and": true, "or": true, "please": true, "help": true, "with": true, "need": true, "want": true,
	"get": true, "when": true, "does": true, "did": true, "should": true, "about": true, "this": true, "that": true,
	"you": true, "we": true, "am": true, "be": true, "now": true,
}

// normalise lowercases, drops apostrophes and turns every other symbol into a space.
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

func tokens(norm string) []string {
	var out []string
	for _, w := range strings.Fields(norm) {
		if !stopWords[w] && len(w) > 1 {
			out = append(out, w)
		}
	}
	return out
}

// wordCanon folds different ways of saying the same thing into one word, so "make an operation"
// finds the guide written as "create an operation". Used for matching only.
var wordCanon = map[string]string{
	"make": "create", "build": "create", "setup": "create", "new": "create", "start": "create",
	"register": "add", "enrol": "add", "enroll": "add", "put": "add", "include": "add",
	"delete": "remove", "erase": "remove", "drop": "remove",
	"finish": "end", "stop": "end", "close": "end", "quit": "end",
	"forgot": "reset", "forget": "reset", "recover": "reset",
	"login": "signin", "logon": "signin", "gps": "location", "position": "location",
	"alert": "alarm", "panic": "alarm", "sos": "alarm",
}

func canonWord(w string) string {
	if c, ok := wordCanon[w]; ok {
		return c
	}
	return w
}

func canonJoin(norm string) string {
	words := strings.Fields(norm)
	for i, w := range words {
		words[i] = canonWord(w)
	}
	return strings.Join(words, " ")
}

func levenshtein(a, b string) int {
	ra, rb := []rune(a), []rune(b)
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

// sameWord is true for equal words, and for a typo of a longer word (one slip in 4 to 7 letters,
// two in longer ones). Words under four letters must match exactly.
func sameWord(a, b string) bool {
	if a == b {
		return true
	}
	la, lb := len([]rune(a)), len([]rune(b))
	short := min(la, lb)
	allowed := 0
	switch {
	case short < 4:
		return false
	case short < 8:
		allowed = 1
	default:
		allowed = 2
	}
	if la-lb > allowed || lb-la > allowed {
		return false
	}
	return levenshtein(a, b) <= allowed
}

func hasWord(words []string, w string) bool {
	for _, x := range words {
		if sameWord(x, w) {
			return true
		}
	}
	return false
}

// search ranks the person's guides against what they typed. Plain keyword matching (no AI): a guide
// scores for words in its title, its keywords (whole phrases score most) and, weakly, its steps.
// Different words for the same thing ("make" for "create") and small typos ("chek in") still match.
// When nothing matches well, loose=true looks for near matches in titles and keywords only, to offer
// as "these guides may help".
func search(c personContext, norm string) []guideTopic { return searchMode(c, norm, false) }

func searchMode(c personContext, norm string, loose bool) []guideTopic {
	normC := canonJoin(norm)
	var toks []string
	for _, w := range tokens(norm) {
		toks = append(toks, canonWord(w))
	}
	if len(toks) == 0 {
		return nil
	}
	type scored struct {
		t     guideTopic
		score int
		order int
	}
	var hits []scored
	for i, t := range c.topics() {
		titleWords := strings.Fields(canonJoin(normalise(t.Title)))
		bodyWords := strings.Fields(canonJoin(normalise(t.Intro + " " + strings.Join(t.Steps, " "))))
		var kwWords [][]string
		s := 0
		for _, k := range t.Keywords {
			kc := canonJoin(normalise(k))
			kwWords = append(kwWords, strings.Fields(kc))
			if len(kc) >= 3 && strings.Contains(" "+normC+" ", " "+kc+" ") {
				s += 4
			}
		}
		for _, w := range toks {
			if hasWord(titleWords, w) {
				s += 3
			}
			for _, kw := range kwWords {
				if hasWord(kw, w) {
					s += 2
					break
				}
			}
			if !loose && hasWord(bodyWords, w) {
				s++
			}
		}
		if (loose && s >= 2) || (!loose && s >= 3) {
			hits = append(hits, scored{t: t, score: s, order: i})
		}
	}
	sort.SliceStable(hits, func(i, j int) bool {
		if hits[i].score != hits[j].score {
			return hits[i].score > hits[j].score
		}
		return hits[i].order < hits[j].order
	})
	limit := 5
	if loose {
		limit = 3
	}
	if len(hits) > limit {
		hits = hits[:limit]
	}
	// Keep the best match and anything at least two-thirds as good, so a weak match does not crowd it.
	out := make([]guideTopic, 0, len(hits))
	for _, h := range hits {
		if len(hits) > 0 && h.score*3 >= hits[0].score*2 {
			out = append(out, h.t)
		}
	}
	return out
}
func containsAny(norm string, phrases ...string) bool {
	for _, p := range phrases {
		if strings.Contains(" "+norm+" ", " "+p+" ") {
			return true
		}
	}
	return false
}

// aboutMe answers questions about the person themselves from live facts.
func aboutMe(c personContext, facts []model.OperationFact, norm string) (string, string, bool) {
	switch {
	case containsAny(norm, "am i checked in", "did i check in", "have i checked in", "checked in today", "check in status", "my check in status"):
		if len(facts) == 0 {
			return "You are not on a running operation, so there is nothing to check in to.", "", true
		}
		parts := make([]string, 0, len(facts))
		for _, f := range facts {
			parts = append(parts, f.Name+": "+strings.ToLower(statusLine(f)[:1])+statusLine(f)[1:])
		}
		return strings.Join(parts, " "), "/(app)/dashboard", true
	case containsAny(norm, "which operation", "what operation", "my operation", "my operations", "operation am i on", "operations am i on", "what am i on"):
		if len(facts) == 0 {
			return "You are not on a running operation right now.", "", true
		}
		parts := make([]string, 0, len(facts))
		for _, f := range facts {
			parts = append(parts, f.Name+" ("+f.RoleLabel+")")
		}
		return "You are on " + joinNames(parts) + ".", "", true
	case containsAny(norm, "team lead", "who leads", "who is my lead", "my lead", "my leader"):
		var parts []string
		for _, f := range facts {
			switch {
			case f.IsLead:
				parts = append(parts, "On "+f.Name+" you are the team lead of the "+f.RoleLabel+" team.")
			case len(f.TeamLeads) > 0:
				parts = append(parts, "On "+f.Name+" your team lead is "+joinNames(f.TeamLeads)+".")
			}
		}
		if len(parts) == 0 {
			return "I could not find a team lead for you. Ask Admin to check your roster.", "", true
		}
		return strings.Join(parts, " "), "", true
	case containsAny(norm, "my role", "my roles", "what role", "which role", "what is my role"):
		labels := []string{}
		for _, r := range c.roles {
			labels = append(labels, roleLabel(r))
		}
		for _, f := range facts {
			if f.RoleLabel != "" {
				labels = append(labels, strings.Split(strings.ReplaceAll(f.RoleLabel, " and ", ", "), ", ")...)
			}
		}
		labels = uniqueStrings(labels)
		if len(labels) == 0 {
			return "You do not have a role yet. Ask Admin to add you to an operation.", "", true
		}
		return "Your role: " + joinNames(labels) + ".", "", true
	case containsAny(norm, "my team", "how many in my team", "team size", "people on my team"):
		parts := []string{}
		for _, f := range facts {
			if f.TeamSize > 0 {
				parts = append(parts, fmt.Sprintf("%s: %d people", f.Name, f.TeamSize))
			}
		}
		if len(parts) == 0 {
			return "You are not on a team right now.", "", true
		}
		return "Your team size: " + strings.Join(parts, "; ") + ".", "/(app)/myLeadership", true
	}
	return "", "", false
}

// Ask answers a typed question: about the person, and/or the guides that match.
func Ask(actor userModel.Users, text string) (model.AskResult, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return model.AskResult{}, errors.New("type a question first")
	}
	if len([]rune(text)) > 200 {
		return model.AskResult{}, errors.New("please keep the question short")
	}
	db := database.GetDB()
	c, err := loadContext(db, actor)
	if err != nil {
		return model.AskResult{}, err
	}
	norm := normalise(text)
	res := model.AskResult{Topics: []model.TopicSummary{}}
	needFacts := containsAny(norm, "checked in", "check in status", "operation", "operations", "team lead", "who leads", "my lead", "my leader", "my role", "my roles", "what role", "which role", "my team", "team size", "what am i on")
	if needFacts {
		facts, err := buildFacts(db, actor, c)
		if err != nil {
			return model.AskResult{}, err
		}
		if ans, route, ok := aboutMe(c, facts, norm); ok {
			res.Answer, res.AnswerRoute = ans, route
		}
	}
	// A direct answer about the person stands alone; the guides are for "how do I..." questions.
	if res.Answer == "" {
		res.Topics = summaries(search(c, norm))
		if len(res.Topics) == 0 {
			// Nothing matched well: offer the nearest guides ("did you mean") before giving up.
			res.Topics = summaries(searchMode(c, norm, true))
		}
	}
	res.NotFound = res.Answer == "" && len(res.Topics) == 0
	return res, nil
}

// ---------------------------------------------------------------- questions

// SaveQuestion records a question the Guide could not answer and, if asked, forwards it to the
// person's team lead(s) or to Admin. It returns how many people were notified.
func SaveQuestion(actor userModel.Users, req model.AskRequest) (model.Question, int, error) {
	text := strings.TrimSpace(req.Text)
	if text == "" {
		return model.Question{}, 0, errors.New("write your question first")
	}
	if len([]rune(text)) > model.MaxQuestionLength {
		return model.Question{}, 0, fmt.Errorf("please keep the question under %d characters", model.MaxQuestionLength)
	}
	sendTo := strings.ToLower(strings.TrimSpace(req.SendTo))
	if sendTo != "" && sendTo != "team_lead" && sendTo != "admin" {
		return model.Question{}, 0, errors.New("send_to must be team_lead or admin")
	}
	db := database.GetDB()
	var recent int64
	if err := db.Model(&model.Question{}).Where("user_id = ? AND created_at > ?", actor.ID, time.Now().Add(-time.Hour)).Count(&recent).Error; err != nil {
		return model.Question{}, 0, exception.HandleDBError(err)
	}
	if recent >= maxQuestionsPerHour {
		return model.Question{}, 0, errors.New("you have asked several questions this hour. Please try again later")
	}
	q := model.Question{UserId: actor.ID, Text: text, SentTo: sendTo}
	if err := db.Create(&q).Error; err != nil {
		return model.Question{}, 0, exception.HandleDBError(err)
	}
	if sendTo == "" {
		return q, 0, nil
	}

	var to []uint
	switch sendTo {
	case "team_lead":
		// Wearing a hat: only the team of that same field role counts (the Gideon hat and every other hat have none).
		hatClause := ""
		args := []interface{}{operationActive, true, actor.ID, actor.ID}
		if actor.ActingRole != "" {
			hatClause = " AND mine.role = ?"
			args = append(args, string(actor.ActingRole))
		}
		if err := db.Raw(`SELECT DISTINCT l.user_id FROM special_role_assignments mine
			JOIN operations op ON op.id = mine.operation_id AND op.status = ?
			JOIN special_role_assignments l ON l.operation_id = mine.operation_id AND l.role = mine.role AND l.is_lead = ?
			JOIN users u ON u.id = l.user_id AND u.deleted_at IS NULL
			WHERE mine.user_id = ? AND l.user_id <> ?`+hatClause, args...).Scan(&to).Error; err != nil {
			return q, 0, exception.HandleDBError(err)
		}
	case "admin":
		if err := db.Raw(`SELECT DISTINCT ur.user_id FROM user_roles ur
			JOIN roles r ON r.id = ur.role_id AND r.name = ?
			JOIN users u ON u.id = ur.user_id AND u.deleted_at IS NULL
			WHERE ur.user_id <> ?`, string(userModel.ROLE_ADMIN), actor.ID).Scan(&to).Error; err != nil {
			return q, 0, exception.HandleDBError(err)
		}
	}
	who := strings.TrimSpace(actor.Firstname + " " + actor.Lastname)
	qid := q.ID
	sent := 0
	for _, id := range to {
		if _, err := notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate,
			"Question from "+who, text, "guide_question", &qid); err == nil {
			sent++
		}
	}
	return q, sent, nil
}

// ListQuestions is for Admin: the questions people asked that the Guide could not answer.
func ListQuestions(limit int) ([]model.QuestionView, error) {
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	var rows []model.QuestionView
	if err := database.GetDB().Table("guide_questions").
		Select("guide_questions.*, users.firstname AS firstname, users.lastname AS lastname").
		Joins("LEFT JOIN users ON users.id = guide_questions.user_id").
		Order("guide_questions.created_at DESC").Limit(limit).Scan(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if rows == nil {
		rows = []model.QuestionView{}
	}
	return rows, nil
}

// upcomingLines tells the person about scheduled operations they are on (or command): they have
// not started, so they are not "running" yet, but the person should know when they do.
func upcomingLines(db *gorm.DB, actor userModel.Users) []string {
	if !actor.RosterApplies() { // in the Finance, Inventory, Secretariat, Admin, M&E and Transport hats no operation is "theirs"
		return nil
	}
	var rows []struct {
		Name      string
		EventDate string
		StartTime string
	}
	// Under a hat only that hat's places count: the roster rows of that same field role, or the Gideon's operations.
	rosterJoin := "LEFT JOIN special_role_assignments sra ON sra.operation_id = operations.id AND sra.user_id = ?"
	rosterArgs := []interface{}{actor.ID}
	if actor.ActingRole != "" {
		rosterJoin += " AND sra.role = ?"
		rosterArgs = append(rosterArgs, string(actor.ActingRole))
	}
	mine := "sra.user_id = ?"
	mineArgs := []interface{}{actor.ID}
	if actor.GideonApplies() {
		mine = "(sra.user_id = ? OR operations.gideon_id = ?)"
		mineArgs = append(mineArgs, actor.ID)
	}
	err := db.Table("operations").
		Select("DISTINCT operations.name AS name, operations.event_date AS event_date, operations.start_time AS start_time").
		Joins(rosterJoin, rosterArgs...).
		Where("operations.status = ? AND "+mine, append([]interface{}{"scheduled"}, mineArgs...)...).
		Order("operations.event_date, operations.start_time").
		Limit(3).Scan(&rows).Error
	if err != nil {
		return nil
	}
	var lines []string
	for _, r := range rows {
		clockText := r.StartTime
		if clockText == "" {
			clockText = "00:00"
		}
		when := r.EventDate
		if t, perr := time.ParseInLocation("2006-01-02 15:04", r.EventDate+" "+clockText, timeutil.WAT); perr == nil {
			when = t.Format("Mon 2 Jan, 3:04 pm")
		}
		lines = append(lines, "You are on "+r.Name+", which starts "+when+" (Nigerian time). You can check in once it has started.")
	}
	return lines
}
