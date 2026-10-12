package usecase

// The Secretary's "intelligence" flows: prepare for a meeting, what was decided last time, who is behind, and chase
// the people who have not replied. Built from the records with rules; nothing is invented.

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, secretariatIntelFlows()...)
	if fl := findFlow("sec-add-action"); fl != nil {
		fl.Pre = secGiveTaskPre
		fl.Keywords = append(fl.Keywords, "give this task", "give the task", "give task", "assign this to", "assign task", "assign the task", "hand this to", "delegate")
	}
}

func secUpcomingMeetingOptions(db *gorm.DB, f fields) []model.Option {
	var ms []secModel.Meeting
	db.Where("status = ? AND starts_at >= ?", secModel.MeetPlanned, time.Now().Add(-2*time.Hour)).Order("starts_at").Limit(12).Find(&ms)
	out := make([]model.Option, 0, len(ms))
	for _, m := range ms {
		out = append(out, model.Option{Value: idText(m.ID), Label: fmt.Sprintf("%s (%s)", m.Title, whenText(m.StartsAt))})
	}
	return out
}

var questionStop = map[string]bool{"what": true, "about": true, "were": true, "have": true, "with": true, "from": true, "when": true, "which": true,
	"that": true, "this": true, "there": true, "their": true, "happened": true, "discuss": true, "talk": true, "talked": true, "does": true,
	"been": true, "will": true, "would": true, "could": true, "please": true, "remind": true, "hasnt": true, "havent": true}

var topicStop = map[string]bool{"last": true, "time": true, "previous": true, "latest": true, "recent": true, "meeting": true, "meetings": true,
	"session": true, "briefing": true, "week": true, "month": true, "yesterday": true, "agree": true, "agreed": true, "decide": true,
	"decided": true, "decision": true, "decisions": true, "discussed": true, "say": true, "said": true, "tell": true, "show": true}

// ---------------------------------------------------------------- giving a task, read from a sentence

var (
	giveToRe  = regexp.MustCompile(`(?i)^(?:please\s+)?(?:give|assign|hand|delegate|allocate|pass)\s+(.+?)\s+to\s+(.+?)(?:\s+(?:by|for|before|on)\s+(.+))?$`)
	askToRe   = regexp.MustCompile(`(?i)^(?:please\s+)?(?:ask|tell|get)\s+(.+?)\s+to\s+(.+?)(?:\s+(?:by|for|before|on)\s+(.+))?$`)
	thisTask  = regexp.MustCompile(`(?i)^(this|that|the|a|an)?\s*(task|action|job|one|it|work|thing)?$`)
	dueTailRe = regexp.MustCompile(`(?i)\b(?:by|for|before|on)\s+((?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|next week|end of (?:the )?week|in \d+ days?|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+(?:\s+\d{4})?|\d{4}-\d{2}-\d{2}))\b`)
)

// secGiveTaskPre reads "give this task to Mia for Friday", "assign confirm the radios to Mia by Friday",
// "ask Tom to print the passes by tomorrow": the person, the thing to do and the day, as far as they are said.
func secGiveTaskPre(db *gorm.DB, text string, f fields) []string {
	var said []string
	t := strings.TrimSpace(text)
	var who, what, due string
	switch {
	case giveToRe.MatchString(t):
		m := giveToRe.FindStringSubmatch(t)
		what, who, due = strings.TrimSpace(m[1]), strings.TrimSpace(m[2]), strings.TrimSpace(m[3])
		// "give Mia this task": the order can be person first
		if !thisTask.MatchString(what) {
			if _, ok := resolveOnePerson(what); ok && thisTask.MatchString(who) {
				what, who = who, what
			}
		}
		if thisTask.MatchString(what) {
			what = ""
		}
	case askToRe.MatchString(t):
		m := askToRe.FindStringSubmatch(t)
		who, what, due = strings.TrimSpace(m[1]), strings.TrimSpace(m[2]), strings.TrimSpace(m[3])
	default:
		if m := dueTailRe.FindStringSubmatch(t); m != nil {
			due = m[1]
		}
	}
	// the person may be followed by the day ("Mia for Friday") when the sentence has no "by"
	if who != "" {
		if m := dueTailRe.FindStringSubmatch(who); m != nil {
			due = m[1]
			who = strings.TrimSpace(dueTailRe.ReplaceAllString(who, ""))
		}
		if id, ok := resolveOnePerson(who); ok {
			f["person"] = id
			said = append(said, "Person: "+personName(db, id))
		}
	}
	if what != "" {
		f["text"] = what
		said = append(said, "Task: "+what)
	}
	if due != "" {
		if d, ok := secUsecase.ParseDue(due, time.Now()); ok {
			f["due"] = d
			said = append(said, "Due: "+prettyDate(d))
		}
	}
	return said
}

// resolveOnePerson is the one account a typed name clearly means (id as text).
func resolveOnePerson(name string) (string, bool) {
	found := secUsecase.FindPeople(name)
	if len(found) == 0 {
		return "", false
	}
	return idText(found[0].ID), true
}

// ---------------------------------------------------------------- the flows

func secretariatIntelFlows() []flowDef {
	return []flowDef{
		{
			ID: "sec-meeting-brief", Title: "Prepare me for a meeting", Who: secretaryWho,
			Keywords: []string{"meeting brief", "prepare for the meeting", "brief me on the meeting", "prepare me for the meeting", "get me ready for the meeting"},
			Fields:   []fieldDef{{Key: "meeting", Kind: model.KindChoice, Prompt: "Which meeting?", Options: secUpcomingMeetingOptions, Why: "I build the brief from that meeting's own invitations, agenda and history."}},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if m := secUsecase.UpcomingMeetingForBrief(text); m != nil {
					f["meeting"] = idText(m.ID)
					return []string{"Meeting: " + m.Title}
				}
				return nil
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				b, err := secUsecase.MeetingBrief(actor, secIDOf(f, "meeting"))
				if err != nil {
					return result{}, err
				}
				res := result{Messages: b.Lines}
				if b.Meeting.Pending > 0 {
					res.Follow = []model.Option{{Value: "sec-remind-pending", Label: "Remind the ones who have not answered", Flow: "sec-chase-replies",
						Fields: map[string]string{"kind": "meeting", "meeting": idText(b.Meeting.ID)}}}
				}
				return res, nil
			},
		},
		{
			ID: "sec-last-meeting", Title: "What was decided at the last meeting?", Who: everyoneWho,
			Keywords: []string{"last meeting", "previous meeting", "what did we decide last time", "last time we met", "at the last meeting"},
			Fields:   []fieldDef{{Key: "topic", Kind: model.KindText, Prompt: "About which subject? (optional)", Optional: true, SkipLabel: "Any meeting", Default: model.Skip, Check: checkName(120, "subject")}},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				var keep []string
				for _, w := range strings.Fields(normalise(text)) {
					if len(w) >= 4 && !stopTokens[w] && !topicStop[w] && !questionStop[w] {
						keep = append(keep, w)
					}
				}
				if len(keep) > 0 {
					f["topic"] = strings.Join(keep, " ")
				}
				return nil
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				d := secUsecase.LastMeeting(actorOf(f), answered(f, "topic"))
				return result{Messages: d.Lines}, nil
			},
		},
		{
			ID: "sec-who-behind", Title: "Who is behind with their actions?", Who: secretaryWho,
			Keywords: []string{"who is behind", "who is late", "who has not finished", "who is overdue", "who has overdue actions", "who is slow"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				people, noOwner, err := secUsecase.WhoIsBehind(actor)
				if err != nil {
					return result{}, err
				}
				if len(people) == 0 && noOwner == 0 {
					return result{Messages: []string{"Nobody is behind: no action is open."}}, nil
				}
				msgs := []string{fmt.Sprintf("%d people hold open actions (those with late work first):", len(people))}
				for i, p := range people {
					if i >= 12 {
						msgs = append(msgs, fmt.Sprintf("…and %d more (see Actions).", len(people)-12))
						break
					}
					line := fmt.Sprintf("• %s: %d open", p.Name, p.Open)
					if p.Overdue > 0 {
						line += fmt.Sprintf(", %d late (longest %d day(s))", p.Overdue, p.Oldest)
					}
					msgs = append(msgs, line)
				}
				if noOwner > 0 {
					msgs = append(msgs, fmt.Sprintf("• %d action(s) have no owner yet.", noOwner))
				}
				return result{Messages: msgs, Follow: []model.Option{{Value: "sec-open-follow", Label: "Show the open actions", Flow: "sec-open-actions"}}}, nil
			},
		},
		{
			ID: "sec-chase-replies", Title: "Remind the people who have not replied", Who: secretaryWho,
			Keywords: []string{"remind those who have not replied", "chase replies", "chase the replies", "remind who has not replied", "follow up on replies", "remind the ones who have not answered"},
			Fields: []fieldDef{
				{Key: "kind", Kind: model.KindChoice, Prompt: "Who should I remind?", Why: "Replies can mean a meeting invitation, a notice nobody has read, or a letter waiting for an answer: I need to know which.",
					Options: fixedOptions(
						model.Option{Value: "meeting", Label: "People who have not answered a meeting invitation"},
						model.Option{Value: "notice", Label: "People who have not read a notice"},
						model.Option{Value: "letters", Label: "People holding letters that wait for a reply"})},
				{Key: "meeting", Kind: model.KindChoice, Prompt: "Which meeting?", Options: secUpcomingMeetingOptions, When: func(f fields) bool { return f["kind"] == "meeting" }},
				{Key: "notice", Kind: model.KindChoice, Prompt: "Which notice?", Options: secNoticeOptions, When: func(f fields) bool { return f["kind"] == "notice" }},
			},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				n := normalise(text)
				switch {
				case strings.Contains(n, "meeting") || strings.Contains(n, "invit") || strings.Contains(n, "attend") || strings.Contains(n, "come"):
					f["kind"] = "meeting"
				case strings.Contains(n, "notice") || strings.Contains(n, "circular") || strings.Contains(n, "read"):
					f["kind"] = "notice"
				case strings.Contains(n, "letter") || strings.Contains(n, "correspond"):
					f["kind"] = "letters"
				}
				if f["kind"] == "meeting" {
					if opts := secUpcomingMeetingOptions(db, f); len(opts) == 1 {
						f["meeting"] = opts[0].Value
					} else if m := secUsecase.UpcomingMeetingForBrief(text); m != nil && len(opts) > 1 && strings.ContainsAny(strings.ToLower(text), "tomorrow today") {
						f["meeting"] = idText(m.ID)
					}
				}
				return nil
			},
			Summary: func(db *gorm.DB, f fields) []string {
				switch f["kind"] {
				case "meeting":
					names := secUsecase.PendingInviteeNames(secIDOf(f, "meeting"))
					if len(names) == 0 {
						return []string{"Everyone invited has answered: nobody needs a reminder."}
					}
					return []string{fmt.Sprintf("Remind %d people who have not answered the invitation: %s.", len(names), strings.Join(names, ", ")), "Only these people are reminded."}
				case "notice":
					names := secUsecase.UnreadNames(secIDOf(f, "notice"))
					if len(names) == 0 {
						return []string{"Everyone has read that notice: nobody needs a reminder."}
					}
					return []string{fmt.Sprintf("Remind %d people who have not read it: %s.", len(names), shortList(names, 12)), "Only these people are reminded."}
				default:
					holders := secUsecase.WaitingLetterHolders()
					if len(holders) == 0 {
						return []string{"No letter is waiting with anyone: nobody needs a reminder."}
					}
					var names []string
					for id := range holders {
						names = append(names, personName(db, fmt.Sprint(id)))
					}
					return []string{fmt.Sprintf("Remind %d people who hold letters that wait for a reply: %s.", len(names), shortList(names, 12))}
				}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				var n int
				var err error
				switch f["kind"] {
				case "meeting":
					n, err = secUsecase.RemindPendingInvites(actor, secIDOf(f, "meeting"))
				case "notice":
					n, err = secUsecase.RemindUnread(actor, secIDOf(f, "notice"))
				default:
					n, err = secUsecase.RemindAllWaiting(actor)
				}
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. I reminded %d people.", n)}}, nil
			},
			Explain: func(db *gorm.DB, f fields) []string {
				return []string{"I only remind people the records show as outstanding: unanswered invitations, unread notices, or letters still waiting.",
					"A notice reminder is not sent twice to the same person within 12 hours."}
			},
		},
	}
}

func shortList(names []string, max int) string {
	if len(names) <= max {
		return strings.Join(names, ", ")
	}
	return strings.Join(names[:max], ", ") + fmt.Sprintf(" and %d more", len(names)-max)
}
