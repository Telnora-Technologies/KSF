package usecase

// Ask the records, in everyday words with typos forgiven: "what did we decide about the Lekki gate",
// "letters to the police", "who was at the March meeting". Searches only what the person may open.

import (
	"sort"
	"strings"
	"unicode"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type Hit struct {
	Kind    string `json:"kind"` // decision, minutes, action, letter, circular, memo, notice, register, library, meeting
	ID      uint   `json:"id"`
	Title   string `json:"title"`
	Snippet string `json:"snippet"`
	When    string `json:"when,omitempty"`
	Ref     string `json:"ref,omitempty"`
	score   int
}

var stop = map[string]bool{}

func init() {
	for _, w := range strings.Fields(`what did we do does is are was were the a an of to for about on in at who which when where
		how many much show me find tell us our any all have has had been be with from by and or but not decide decided decision
		decisions say said letter letters minutes meeting meetings action actions notice notices please give list`) {
		stop[w] = true
	}
}

func words(s string) []string {
	f := func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }
	return strings.FieldsFunc(strings.ToLower(s), f)
}

// matchScore: how well the query words appear in the text (substring, or a one/two-letter typo).
func matchScore(qwords []string, text string) int {
	if len(qwords) == 0 {
		return 0
	}
	low := strings.ToLower(text)
	tw := words(text)
	total := 0
	for _, q := range qwords {
		hit := 0
		if strings.Contains(low, q) {
			hit = 10
		} else if len(q) >= 4 {
			for _, w := range tw {
				if abs(len(w)-len(q)) <= 2 && ((len(q) < 6 && lev(w, q) <= 1) || (len(q) >= 6 && lev(w, q) <= 2)) {
					hit = 6
					break
				}
			}
		}
		if hit == 0 {
			return 0 // every word of the question has to be found
		}
		total += hit
	}
	return total
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

func snippet(text string, qwords []string) string {
	flat := strings.Join(strings.Fields(text), " ")
	low := strings.ToLower(flat)
	at := 0
	for _, q := range qwords {
		if i := strings.Index(low, q); i >= 0 {
			at = i
			break
		}
	}
	r := []rune(flat)
	start := at - 40
	if start < 0 {
		start = 0
	}
	end := start + 140
	if end > len(r) {
		end = len(r)
	}
	if start > len(r) {
		start = 0
	}
	s := string(r[start:end])
	if start > 0 {
		s = "..." + s
	}
	if end < len(r) {
		s += "..."
	}
	return s
}

// Search returns the best matches (at most 20), best first.
func Search(actor userModel.Users, query string) ([]Hit, string) {
	raw := strings.ToLower(query)
	var qw []string
	for _, w := range words(raw) {
		if !stop[w] && len(w) >= 2 {
			qw = append(qw, w)
		}
	}
	if len(qw) == 0 {
		return []Hit{}, "Type a few words to look for, for example: Lekki gate."
	}
	wantDecision := containsAny(raw, "decid", "resolv", "agreed")
	wantLetter := containsAny(raw, "letter", "correspond", "wrote", "write to")
	wantAction := containsAny(raw, "action", "overdue", "to do", "todo", "supposed to", "responsible")
	wantMeeting := containsAny(raw, "meeting", "minute", "attend")
	db := dbh()
	sec := IsSecretary(actor)
	var hits []Hit
	add := func(h Hit, text string, boost bool) {
		s := matchScore(qw, h.Title+" "+text)
		if s == 0 {
			return
		}
		if boost {
			s += 5
		}
		h.Snippet, h.score = snippet(text, qw), s
		hits = append(hits, h)
	}
	var ds []model.Decision
	db.Order("id DESC").Limit(500).Find(&ds)
	for _, d := range ds {
		var m model.Minute
		if db.Where("meeting_id = ? AND status = ?", d.MeetingID, model.StatusFiled).First(&m).Error != nil || !canSeeMinute(db, actor, m) {
			continue
		}
		add(Hit{Kind: "decision", ID: m.ID, Title: "Decision in " + m.Title, When: dayOf(d.CreatedAt), Ref: m.RefCode}, d.Text, wantDecision)
	}
	ms := visibleMinutes(db, actor, func() *gorm.DB {
		return db.Where("status = ?", model.StatusFiled).Order("id DESC")
	}, 300)
	for _, m := range ms {
		add(Hit{Kind: "minutes", ID: m.ID, Title: m.Title, When: dayOf(m.CreatedAt), Ref: m.RefCode}, m.Body, wantMeeting)
	}
	var as []model.Action
	q := db.Where("status <> ?", model.ActionWithdrawn).Order("id DESC").Limit(500)
	if !sec {
		q = q.Where("owner_id = ?", actor.ID)
	}
	q.Find(&as)
	for _, a := range as {
		who := a.OwnerText
		if a.OwnerID != 0 {
			who = personName(db, a.OwnerID)
		}
		add(Hit{Kind: "action", ID: a.ID, Title: "Action: " + trim(a.Text, 80), When: a.DueDate}, a.Text+" "+who+" "+a.Status, wantAction)
	}
	if sec {
		var docs []model.Document
		db.Where("status <> ?", model.DocWithdrawn).Order("id DESC").Limit(300).Find(&docs)
		for _, d := range docs {
			if canSee(actor, d.Confidential, d.CreatedBy) {
				add(Hit{Kind: d.Kind, ID: d.ID, Title: d.Subject, When: dayOf(d.CreatedAt), Ref: d.RefCode}, d.Body+" "+d.To, wantLetter)
			}
		}
		var rs []model.RegisterEntry
		db.Where("withdrawn = ''").Order("id DESC").Limit(300).Find(&rs)
		for _, e := range rs {
			if canSee(actor, e.Confidential, e.CreatedBy) {
				add(Hit{Kind: "register", ID: e.ID, Title: e.Subject, When: e.DateOn, Ref: e.RefCode}, e.Party+" "+e.Notes, wantLetter)
			}
		}
		var mt []model.Meeting
		db.Where("status <> ?", model.MeetCancelled).Order("starts_at DESC").Limit(200).Find(&mt)
		for _, m := range mt {
			add(Hit{Kind: "meeting", ID: m.ID, Title: m.Title, When: dayOf(m.StartsAt)}, m.Agenda+" "+m.Venue, wantMeeting)
		}
	}
	var ns []NoticeView
	if sec {
		ns, _ = ListNotices(actor)
	} else {
		ns, _ = MyNotices(actor)
	}
	for _, n := range ns {
		add(Hit{Kind: "notice", ID: n.ID, Title: n.Title, When: dayOf(n.CreatedAt), Ref: n.RefCode}, n.Body, false)
	}
	var lib []model.LibraryItem
	db.Where("active = ?", true).Limit(300).Find(&lib)
	for _, l := range lib {
		add(Hit{Kind: "library", ID: l.ID, Title: l.Title}, l.Body+" "+l.Category, false)
	}
	sort.SliceStable(hits, func(i, j int) bool { return hits[i].score > hits[j].score })
	if len(hits) > 20 {
		hits = hits[:20]
	}
	if hits == nil {
		hits = []Hit{}
	}
	msg := ""
	if len(hits) == 0 {
		msg = "Nothing in the records matches that. Try fewer or different words."
	}
	return hits, msg
}

func containsAny(s string, subs ...string) bool {
	for _, x := range subs {
		if strings.Contains(s, x) {
			return true
		}
	}
	return false
}
