package usecase

// The Assistant's side of the interactive tutor (pkg/tutor). The app overlay shows the highlighted button and the step
// card itself; the Assistant STARTS lessons, answers in words, and lets people steer a lesson by typing or speaking
// ("next", "repeat", "stop", "test me"). Where a person is in a lesson lives on the server (the tutor tables), never in
// the Assistant's stateless fields, so every flow here re-reads it. Rule-based, no AI. Nothing here needs a Yes: starting,
// moving and pausing a lesson changes nothing important.
//
// Flows: tutor-menu, tutor-start, tutor-go, tutor-dismiss, tutor-progress, tutor-admin-progress.
// The phrase rules that reach them are in routing_0_tutor.go.

import (
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"

	"github.com/ksf-service/pkg/assistant/model"
	tutorModel "github.com/ksf-service/pkg/tutor/model"
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- small helpers

// tutorSentence turns a plain server message ("answer the question to carry on") into a sentence.
func tutorSentence(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return s
	}
	r := []rune(s)
	r[0] = unicode.ToUpper(r[0])
	s = string(r)
	if !strings.HasSuffix(s, ".") && !strings.HasSuffix(s, "!") && !strings.HasSuffix(s, "?") {
		s += "."
	}
	return s
}

func tutorPlural(n int, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("%d %s", n, one)
	}
	return fmt.Sprintf("%d %s", n, many)
}

func tutorStartButton(label, lesson string) model.Option {
	return model.Option{Value: "tutor-start-" + lesson, Label: label, Flow: "tutor-start", Fields: map[string]string{"lesson": lesson}}
}

func tutorGoButton(label, action string) model.Option {
	return model.Option{Value: "tutor-go-" + action, Label: label, Flow: "tutor-go", Fields: map[string]string{"action": action}}
}

func tutorMenuButton() model.Option {
	return model.Option{Value: "tutor-menu", Label: "Show me the lessons", Flow: "tutor-menu"}
}

// tutorLessonButton is the Follow button for one lesson in a list: it starts (or resumes, or repeats) that lesson.
func tutorLessonButton(l tutorUC.LessonSummary) model.Option {
	label := l.Title
	switch l.Status {
	case tutorModel.StatusInProgress:
		label = "Continue: " + l.Title
	case tutorModel.StatusDone:
		label = "Do again: " + l.Title
	}
	return tutorStartButton(label, l.ID)
}

// tutorLessonButtons puts the recommended lesson first.
func tutorLessonButtons(ls []tutorUC.LessonSummary) []model.Option {
	sorted := append([]tutorUC.LessonSummary{}, ls...)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].Recommended && !sorted[j].Recommended })
	out := make([]model.Option, 0, len(sorted))
	for _, l := range sorted {
		out = append(out, tutorLessonButton(l))
	}
	return out
}

func tutorStatusWords(l tutorUC.LessonSummary) string {
	switch l.Status {
	case tutorModel.StatusDone:
		return "finished"
	case tutorModel.StatusInProgress:
		return fmt.Sprintf("in progress, %d of %d steps done", l.StepsDone, l.StepsTotal)
	}
	return "new"
}

// ---------------------------------------------------------------- aliases: plain words for each lesson

// tutorAliases are plain words people use for each starter lesson. A lesson that is not listed here is still found by
// the words of its title.
var tutorAliases = map[string][]string{
	"first-day":       {"first day", "new here", "getting started", "get started", "welcome", "tour", "show me around", "the app", "introduction", "basics", "beginner", "start here", "around"},
	"change-password": {"password", "passwords", "change password", "passcode"},
	"check-in":        {"check in", "check out", "checking in", "checking out", "check ins", "checkout", "attendance", "arrive", "arriving", "arrival", "clock in", "sign in at work"},
	"admin-problems":  {"problems", "problem", "findings", "watch for problems", "what needs attention"},
	"admin-assistant": {"assistant", "the assistant", "ask the assistant"},
}

var tutorFiller = map[string]bool{"your": true, "the": true, "and": true, "in": true, "of": true, "to": true, "a": true, "for": true, "with": true, "ksf": true}

// tutorLessonIn finds the lesson a sentence is about (any lesson, whether or not this person may take it). It returns ""
// when no lesson fits.
func tutorLessonIn(norm string) string { return tutorLessonInAs(norm, false) }

// tutorLessonInAs is tutorLessonIn that may also name a Finance lesson, which it does ONLY when withFinance is true (the person
// holds the Finance role). Owner rule: for everyone else a Finance lesson does not exist, so no sentence can ever name one.
func tutorLessonInAs(norm string, withFinance bool) string {
	padded := " " + norm + " "
	best, bestScore := "", 0
	for _, l := range tutorModel.Lessons {
		if !withFinance && tutorModel.IsFinanceLesson(l) {
			continue
		}
		score := 0
		phrases := append([]string{normalise(l.Title), strings.ReplaceAll(l.ID, "-", " ")}, tutorAliases[l.ID]...)
		for _, p := range phrases {
			p = normalise(p)
			if p != "" && strings.Contains(padded, " "+p+" ") {
				if n := len(strings.Fields(p))*10 + len(p)/4; n > score {
					score = n
				}
			}
		}
		if score == 0 {
			// A lesson with no aliases: two or more content words of its title in the sentence.
			hit := 0
			for _, w := range strings.Fields(normalise(l.Title)) {
				if len(w) >= 4 && !tutorFiller[w] && strings.Contains(padded, " "+w+" ") {
					hit++
				}
			}
			if hit >= 2 {
				score = hit
			}
		}
		if score > bestScore {
			best, bestScore = l.ID, score
		}
	}
	return best
}

// ---------------------------------------------------------------- what is on screen (words for a step or a question)

func tutorSpeak(av *tutorUC.ActiveView) []string {
	var lines []string
	switch av.Phase {
	case tutorUC.PhaseStep:
		if av.Step == nil {
			return lines
		}
		s := av.Step
		if av.Hint != "" {
			lines = append(lines, "Hint: "+av.Hint)
		}
		lines = append(lines, fmt.Sprintf("Step %d of %d: %s", av.StepIndex+1, av.StepsTotal, s.Text))
		switch s.Kind {
		case tutorModel.KindTap:
			if s.TargetLabel != "" {
				lines = append(lines, fmt.Sprintf("Tap “%s” on the screen. I move on when you do, or say next.", s.TargetLabel))
			} else {
				lines = append(lines, "Do it on the screen. I move on when you do, or say next.")
			}
		case tutorModel.KindScreen:
			lines = append(lines, "Go to that screen. I move on when you arrive, or say next.")
		case tutorModel.KindUnderstand:
			lines = append(lines, "I will not ask you to press it. Read it, then say I understand.")
		default:
			lines = append(lines, "Look at it, then say next.")
		}
	case tutorUC.PhaseQuiz:
		if av.Question == nil {
			return lines
		}
		q := av.Question
		lines = append(lines, fmt.Sprintf("Question %d of %d: %s", q.Index+1, q.Total, q.Text))
		letters := []string{}
		for i, c := range q.Choices {
			lines = append(lines, fmt.Sprintf("%s. %s", tutorLetter(i), c))
			letters = append(letters, tutorLetter(i))
		}
		lines = append(lines, "Tap an answer, or say "+strings.Join(letters, ", ")+".")
	}
	return lines
}

func tutorLetter(i int) string { return string(rune('A' + i)) }

// tutorButtons are the Follow buttons that go with what is on screen.
func tutorButtons(av *tutorUC.ActiveView) []model.Option {
	var out []model.Option
	switch av.Phase {
	case tutorUC.PhaseStep:
		next := "Next"
		if av.Step != nil && av.Step.Kind == tutorModel.KindUnderstand {
			next = "I understand"
		}
		out = append(out, tutorGoButton(next, "next"), tutorGoButton("Repeat", "repeat"))
		if av.Step != nil && av.Step.HasHint {
			out = append(out, tutorGoButton("Hint", "hint"))
		}
		out = append(out, tutorGoButton("Stop", "stop"))
	case tutorUC.PhaseQuiz:
		if av.Question != nil {
			for i, c := range av.Question.Choices {
				out = append(out, model.Option{Value: "tutor-answer-" + strconv.Itoa(i), Label: tutorLetter(i) + ". " + c, Flow: "tutor-go",
					Fields: map[string]string{"action": "answer", "choice": strconv.Itoa(i)}})
			}
		}
		out = append(out, tutorGoButton("Stop", "stop"))
	}
	return out
}

// tutorFinished says a lesson is over: the score, a kind word, and the next lesson to take.
func tutorFinished(actor userModel.Users, title string, score *tutorUC.Score) ([]string, []model.Option) {
	var msgs []string
	var follow []model.Option
	switch {
	case score != nil && score.Answered > 0:
		msgs = append(msgs, fmt.Sprintf("Lesson finished: %s. You got %d of %d.", title, score.Correct, score.Answered))
		if score.Correct == score.Answered {
			msgs = append(msgs, "Well done.")
		} else {
			msgs = append(msgs, "That is fine. You can do this lesson again any time.")
		}
	default:
		msgs = append(msgs, fmt.Sprintf("Lesson finished: %s. Well done.", title))
	}
	if line, err := tutorUC.Progress(actor); err == nil && line != "" {
		msgs = append(msgs, line)
	}
	if next, err := tutorUC.Suggested(actor); err == nil && next != nil {
		msgs = append(msgs, fmt.Sprintf("I suggest this next: “%s” (about %d minutes).", next.Title, next.Minutes))
		follow = append(follow, tutorStartButton("Start: "+next.Title, next.ID))
	} else if err == nil {
		msgs = append(msgs, "You have finished all the lessons for you.")
	}
	follow = append(follow, tutorMenuButton())
	return msgs, follow
}

func tutorNoLesson() result {
	return result{
		Messages: []string{"You are not in a lesson. Say teach me to see the lessons."},
		Follow:   []model.Option{tutorMenuButton()},
	}
}

// ---------------------------------------------------------------- the active lesson, remembered for one sentence

// A phrase rule asks "is a lesson running?" and the flow asks again straight after: one memo slot avoids the repeat when
// both happen for the same sentence. The slot holds the sentence's context, so a stale address can never be mistaken for a new one.
var tutorMemo struct {
	sync.Mutex
	c  *phraseCtx
	av *tutorUC.ActiveView
	ok bool
}

// tutorActiveFor returns the running lesson for the person in this sentence. ok is false when the tutor could not be
// read (a rule that needs a lesson then does not fire).
func tutorActiveFor(c *phraseCtx) (*tutorUC.ActiveView, bool) {
	tutorMemo.Lock()
	defer tutorMemo.Unlock()
	if tutorMemo.c == c {
		return tutorMemo.av, tutorMemo.ok
	}
	if !tutorTablesReady(c.db) {
		tutorMemo.c, tutorMemo.av, tutorMemo.ok = c, nil, false
		return nil, false
	}
	av, err := tutorUC.Active(c.actor)
	tutorMemo.c, tutorMemo.av, tutorMemo.ok = c, av, err == nil
	if err != nil {
		tutorMemo.av = nil
	}
	return tutorMemo.av, tutorMemo.ok
}

// ---------------------------------------------------------------- the flows

func tutorLessonOptions(db *gorm.DB, f fields) []model.Option {
	ls, err := tutorUC.ListLessons(adminActor(db, f))
	if err != nil {
		return nil
	}
	out := make([]model.Option, 0, len(ls))
	for _, l := range ls {
		out = append(out, model.Option{Value: l.ID, Label: l.Title})
	}
	return out
}

func tutorActionOptions(_ *gorm.DB, _ fields) []model.Option {
	return []model.Option{
		{Value: "next", Label: "Next"}, {Value: "back", Label: "Back"}, {Value: "repeat", Label: "Repeat"},
		{Value: "skip", Label: "Skip"}, {Value: "hint", Label: "Hint"}, {Value: "quiz", Label: "Test me"}, {Value: "stop", Label: "Stop"},
	}
}

func tutorChoiceOptions(db *gorm.DB, f fields) []model.Option {
	av, err := tutorUC.Active(adminActor(db, f))
	if err != nil || av == nil || av.Question == nil {
		return nil
	}
	out := make([]model.Option, 0, len(av.Question.Choices))
	for i, c := range av.Question.Choices {
		out = append(out, model.Option{Value: strconv.Itoa(i), Label: tutorLetter(i) + ". " + c})
	}
	return out
}

func lookupTutorMenu(_ *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	ls, err := tutorUC.ListLessons(actor)
	if err != nil {
		return result{Messages: []string{"I could not read your lessons just now. Please try again in a moment."}}, nil
	}
	if len(ls) == 0 {
		return result{Messages: []string{"There are no lessons for you yet."}}, nil
	}
	msgs := []string{"Here are the lessons for you. Tap one and I will point at the real buttons, one step at a time. The one I suggest is first."}
	sorted := append([]tutorUC.LessonSummary{}, ls...)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].Recommended && !sorted[j].Recommended })
	var paused *tutorUC.LessonSummary
	for i, l := range sorted {
		mark := ""
		if l.Recommended {
			mark = " (suggested)"
		}
		msgs = append(msgs, fmt.Sprintf("%d. %s%s: %s. About %s. Status: %s.", i+1, l.Title, mark, strings.TrimRight(l.Summary, " ."), tutorPlural(l.Minutes, "minute", "minutes"), tutorStatusWords(l)))
		if l.Status == tutorModel.StatusInProgress && paused == nil {
			l := l
			paused = &l
		}
	}
	if line, err := tutorUC.Progress(actor); err == nil && line != "" {
		msgs = append(msgs, line)
	}
	if paused != nil {
		msgs = append(msgs, fmt.Sprintf("You have “%s” in progress. Tap Continue to carry on from where you stopped.", paused.Title))
	}
	return result{Messages: msgs, Follow: tutorLessonButtons(ls)}, nil
}

// preTutorStart reads which lesson the sentence names. It is the only judge: whatever the general reader guessed is replaced.
func preTutorStart(db *gorm.DB, text string, f fields) []string {
	delete(f, "lesson")
	actor := adminActor(db, f)
	if id := tutorLessonInAs(spoken(normalise(text)), tutorHoldsFinance(actor)); id != "" {
		f["lesson"] = tutorVariantFor(actor, id)
		return nil
	}
	// Nothing named: carry on with the lesson in progress, otherwise the suggested one.
	ls, err := tutorUC.ListLessons(actor)
	if err != nil {
		return nil
	}
	for _, l := range ls {
		if l.Status == tutorModel.StatusInProgress {
			f["lesson"] = l.ID
			return nil
		}
	}
	if s, err := tutorUC.Suggested(actor); err == nil && s != nil {
		f["lesson"] = s.ID
	}
	return nil
}

func lookupTutorStart(_ *gorm.DB, actor userModel.Users, f fields) (result, error) {
	id := strings.TrimSpace(f["lesson"])
	ls, lerr := tutorUC.ListLessons(actor)
	var cur *tutorUC.LessonSummary
	for i := range ls {
		if ls[i].ID == id {
			cur = &ls[i]
		}
	}
	if lerr != nil || cur == nil {
		// Not a lesson for this person's role (or not a lesson at all): say so kindly and show the ones that are theirs.
		msgs := []string{"That lesson is not one of yours, so I cannot start it."}
		if len(ls) > 0 {
			msgs = append(msgs, "These are the lessons for you. Tap one to begin:")
		}
		return result{Messages: msgs, Follow: append(tutorLessonButtons(ls), tutorMenuButton())}, nil
	}
	av, err := tutorUC.Start(actor, id)
	if err != nil {
		if errors.Is(err, tutorUC.ErrNotFound) {
			return result{Messages: []string{"That lesson is not one of yours, so I cannot start it."}, Follow: append(tutorLessonButtons(ls), tutorMenuButton())}, nil
		}
		return result{Messages: []string{tutorSentence(err.Error()), "You can say teach me to see the lessons."}, Follow: []model.Option{tutorMenuButton()}}, nil
	}
	var msgs []string
	switch {
	case cur.Status == tutorModel.StatusInProgress && cur.StepsDone > 0:
		msgs = append(msgs, fmt.Sprintf("Welcome back. We carry on with “%s” from where you stopped.", cur.Title))
	case cur.Status == tutorModel.StatusDone:
		msgs = append(msgs, fmt.Sprintf("You finished “%s” before, so we start it again.", cur.Title))
		msgs = append(msgs, fmt.Sprintf("Lesson: %s (%s, about %s).", cur.Title, tutorPlural(cur.StepsTotal, "step", "steps"), tutorPlural(cur.Minutes, "minute", "minutes")))
	default:
		msgs = append(msgs, fmt.Sprintf("Lesson: %s (%s, about %s).", cur.Title, tutorPlural(cur.StepsTotal, "step", "steps"), tutorPlural(cur.Minutes, "minute", "minutes")))
	}
	msgs = append(msgs, "Look at the screen: I will point at things.")
	msgs = append(msgs, tutorSpeak(av)...)
	return result{Messages: msgs, Follow: tutorButtons(av)}, nil
}

// ---- tutor-go: move through the running lesson

// The words that steer a lesson, one pattern per action. The same patterns are used by the phrase rules (to decide that a
// sentence is a lesson command) and by preTutorGo (to decide which command it is).
const (
	tutorLead  = `^(?:(?:please|ok|okay|alright|so|now|yes|yeah|yep|then) )*`
	tutorTrail = `(?: (?:please|now|thanks|thank you|sir|madam|oga|for me))*$`
)

func tutorWords(alt string) *regexp.Regexp {
	return regexp.MustCompile(tutorLead + `(?:` + alt + `)` + tutorTrail)
}

// tutorOrder is the order the words are tried in; the first that fits is the command.
// (The word tidier turns "e don" into "has", so "i have done it" reaches the rules as "i havhase it": both are listed.)
var tutorControls = []struct {
	action string
	re     *regexp.Regexp
}{
	{"quiz", tutorWords(`test me|quiz me|start the quiz|go to the quiz|take the quiz|give me the quiz|skip to the quiz|i am ready for the quiz|im ready for the quiz|ask me the questions|ask me questions|questions|test me now`)},
	{"stop", tutorWords(`stop|stop it|stop the lesson|stop lesson|stop teaching me|quit|quit lesson|quit the lesson|pause|pause lesson|pause the lesson|exit|exit lesson|exit the lesson|end lesson|end the lesson|leave the lesson|leave lesson|enough|that is enough|thats enough|i am done for now|im done for now|not now|later|stp|stopp`)},
	{"hint", tutorWords(`hint|a hint|give me a hint|hint please|help|help me|i am stuck|im stuck|stuck|i dont know|i do not know|dont know|show me|where is it|i cant find it|i cannot find it|i cant see it|i cannot see it|hnt|what do i do|what should i do|how|i am lost|im lost|lost`)},
	{"repeat", tutorWords(`again|repeat|repeat that|repeat it|say that again|say it again|say again|one more time|once more|again please|come again|pardon|what did you say|what was that|say what|repeat the step|repeet|repat|read it again|read that again`)},
	{"back", tutorWords(`back|go back|previous|previous step|step back|back one|go to the previous step|the last one|go back one|last step`)},
	{"skip", tutorWords(`skip|skip it|skip this|skip that|skip step|skip this step|skip the step|skip this one|pass|skp`)},
	{"next", tutorWords(`next|next step|next one|go next|nxt|nex|continue|continu|go on|carry on|proceed|move on|ok|okay|alright|done|i am done|im done|got it|i got it|i get it|i understand|understood|i see|i have done it|i havhase it|ive done it|done it|did it|finished|i am ready|im ready|ready|yes|yeah|yep|sure|go ahead|go|ok next|okay next|ok continue|ok go on`)},
}

// tutorControlOf says which command a sentence is ("" when it is none).
func tutorControlOf(norm string) string {
	for _, c := range tutorControls {
		if c.re.MatchString(norm) {
			return c.action
		}
	}
	return ""
}

// Words that show a sentence is about something else: with these present it is not a lesson command.
var tutorOtherNouns = regexp.MustCompile(`\b(operations?|shifts?|roll ?call|broadcasts?|meetings?|notices?|letters?|incidents?|requests?|actions?|tasks?|attendance|roster|team|stock|store|check ?ins?|checks?|user|account|report|message|messages)\b`)

// quizAnswerWords reads "a", "b", "answer c", "the first one", "2", "number two" and gives the zero-based choice.
var quizAnswerRe = regexp.MustCompile(`^(?:(?:please|ok|okay|so|then|yes|well|hmm) )*(?:(?:the |my |its |it is |i think |i think its |i choose |i pick |i say |i will say |pick |choose |select |answer |option |choice |number |letter |is )+)?(a|b|c|d|1|2|3|4|first|second|third|fourth|1st|2nd|3rd|4th|one|two|three|four)(?: one| option| answer| please| choice)?(?: please)?$`)

var quizAnswerIndex = map[string]int{
	"a": 0, "b": 1, "c": 2, "d": 3, "1": 0, "2": 1, "3": 2, "4": 3,
	"first": 0, "second": 1, "third": 2, "fourth": 3, "1st": 0, "2nd": 1, "3rd": 2, "4th": 3,
	"one": 0, "two": 1, "three": 2, "four": 3,
}

// tutorAnswerWords is the zero-based choice named by letter, number or order ("b", "the second one"), or -1.
func tutorAnswerWords(norm string) int {
	m := quizAnswerRe.FindStringSubmatch(norm)
	if m == nil {
		return -1
	}
	return quizAnswerIndex[m[1]]
}

// tutorAnswerText is the choice a short sentence says in words (the choice's own text, nearly), or -1.
func tutorAnswerText(norm string, q *tutorUC.QuestionView) int {
	if q == nil {
		return -1
	}
	words := strings.Fields(norm)
	if len(words) < 2 || len(words) > 14 {
		return -1
	}
	stop := map[string]bool{"the": true, "a": true, "an": true, "to": true, "of": true, "it": true, "is": true, "you": true, "your": true, "i": true, "and": true, "in": true, "on": true, "for": true, "my": true, "at": true, "be": true}
	content := func(ws []string) map[string]bool {
		m := map[string]bool{}
		for _, w := range ws {
			if !stop[w] && len(w) > 1 {
				m[w] = true
			}
		}
		return m
	}
	said := content(words)
	if len(said) == 0 {
		return -1
	}
	best, bestScore, second := -1, 0.0, 0.0
	for i, c := range q.Choices {
		cw := content(strings.Fields(normalise(c)))
		if len(cw) == 0 {
			continue
		}
		hit := 0
		for w := range said {
			if cw[w] {
				hit++
			}
		}
		// every word said must be in the choice, and it must be a real share of the choice
		if hit != len(said) {
			continue
		}
		score := float64(hit) / float64(len(cw))
		if score > bestScore {
			best, second, bestScore = i, bestScore, score
		} else if score > second {
			second = score
		}
	}
	if best >= 0 && bestScore >= 0.5 && bestScore > second {
		return best
	}
	return -1
}

func preTutorGo(db *gorm.DB, text string, f fields) []string {
	delete(f, "action")
	delete(f, "choice")
	n := spoken(normalise(text))
	if av, err := tutorUC.Active(adminActor(db, f)); err == nil && av != nil && av.Phase == tutorUC.PhaseQuiz && av.Question != nil {
		idx := tutorAnswerWords(n)
		if idx < 0 && tutorControlOf(n) == "" {
			idx = tutorAnswerText(n, av.Question)
		}
		if idx >= 0 {
			f["action"], f["choice"] = "answer", strconv.Itoa(idx)
			return nil
		}
	}
	if a := tutorControlOf(n); a != "" {
		f["action"] = a
		return nil
	}
	f["action"] = "repeat"
	return nil
}

func lookupTutorGo(_ *gorm.DB, actor userModel.Users, f fields) (result, error) {
	av, err := tutorUC.Active(actor)
	if err != nil {
		return result{Messages: []string{"I could not read your lesson just now. Please try again in a moment."}}, nil
	}
	if av == nil {
		return tutorNoLesson(), nil
	}
	action := strings.TrimSpace(f["action"])

	show := func(prefix []string, v *tutorUC.ActiveView) result {
		return result{Messages: append(prefix, tutorSpeak(v)...), Follow: tutorButtons(v)}
	}

	switch action {
	case "stop":
		if err := tutorUC.Stop(actor); err != nil {
			return result{Messages: []string{"I could not pause the lesson just now. Please try again."}}, nil
		}
		return result{
			Messages: []string{fmt.Sprintf("OK. I have paused “%s”. Your place is saved.", av.Title), "Say teach me, then tap Continue, to carry on later."},
			Follow:   []model.Option{tutorStartButton("Continue: "+av.Title, av.LessonID), tutorMenuButton()},
		}, nil

	case "answer":
		if av.Phase != tutorUC.PhaseQuiz || av.Question == nil {
			return show([]string{"The questions come after the last step. Read this step first."}, av), nil
		}
		idx, convErr := strconv.Atoi(strings.TrimSpace(f["choice"]))
		if convErr != nil || idx < 0 || idx >= len(av.Question.Choices) {
			return show([]string{fmt.Sprintf("Please pick one of the answers, %s to %s.", tutorLetter(0), tutorLetter(len(av.Question.Choices)-1))}, av), nil
		}
		res, err := tutorUC.Answer(actor, av.Question.Index, idx)
		if err != nil {
			return show([]string{tutorSentence(err.Error())}, av), nil
		}
		var msgs []string
		switch {
		case res.AlreadyAnswer:
			msgs = append(msgs, "You already answered that one.")
		case res.Correct:
			msgs = append(msgs, "Yes! "+strings.TrimSpace(res.Explanation))
		default:
			msgs = append(msgs, fmt.Sprintf("Good try. The right answer is “%s”. %s", res.CorrectText, strings.TrimSpace(res.Explanation)))
		}
		if res.Finished {
			more, follow := tutorFinished(actor, av.Title, &res.Score)
			return result{Messages: append(msgs, more...), Follow: follow}, nil
		}
		next, err := tutorUC.Active(actor)
		if err != nil || next == nil {
			return result{Messages: msgs, Follow: []model.Option{tutorMenuButton()}}, nil
		}
		return show(msgs, next), nil

	case "quiz":
		if av.Phase == tutorUC.PhaseQuiz {
			return show([]string{"Here is the question."}, av), nil
		}
		lv, err := tutorUC.GetLesson(actor, av.LessonID)
		if err != nil || len(lv.Questions) == 0 {
			return show([]string{"This lesson has no questions. Finish the steps and it is done."}, av), nil
		}
		cur := av
		for i := 0; i < 60 && cur != nil && cur.Phase == tutorUC.PhaseStep; i++ {
			nx, err := tutorUC.Advance(actor, "skip")
			if err != nil {
				break
			}
			cur = nx
		}
		if cur == nil || cur.Phase != tutorUC.PhaseQuiz {
			return show([]string{"I could not get to the questions just now."}, av), nil
		}
		return show([]string{"OK, here are the questions. You can still say back to see the steps again."}, cur), nil

	case "next", "skip", "back", "repeat", "hint":
		nv, err := tutorUC.Advance(actor, action)
		if err != nil {
			return show([]string{tutorSentence(err.Error())}, av), nil
		}
		if nv.Phase == tutorUC.PhaseFinished {
			more, follow := tutorFinished(actor, nv.Title, nil)
			return result{Messages: more, Follow: follow}, nil
		}
		var prefix []string
		switch action {
		case "skip":
			prefix = []string{"Skipped."}
		case "back":
			if nv.Phase == tutorUC.PhaseStep && av.Phase == tutorUC.PhaseStep && nv.StepIndex == av.StepIndex {
				prefix = []string{"This is the first step."}
			}
		case "hint":
			// the hint text arrives inside the view and is spoken by tutorSpeak
		}
		if nv.Phase == tutorUC.PhaseQuiz && av.Phase == tutorUC.PhaseStep && (action == "next" || action == "skip") {
			prefix = append(prefix, "That was the last step. Now a few easy questions.")
		}
		return show(prefix, nv), nil
	}
	return show(nil, av), nil
}

// ---- tutor-dismiss: "no thanks" to the first-day offer

func lookupTutorDismiss(_ *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	if err := tutorUC.DismissFirstDay(actor); err != nil {
		return result{Messages: []string{"I could not save that just now. Please try again."}}, nil
	}
	return result{
		Messages: []string{"No problem. I will not offer the tour again. Say teach me any time you want it."},
		Follow:   []model.Option{tutorMenuButton()},
	}, nil
}

// tutorOfferedRecently is true while the first-day offer is on the table: it was shown in the last day, not dismissed,
// and the person has not begun a lesson. Only then does "no thanks" mean "no thanks to the tour".
func tutorOfferedRecently(c *phraseCtx) bool {
	if !tutorTablesReady(c.db) {
		return false
	}
	var p tutorModel.Profile
	rows := []tutorModel.Profile{}
	if err := c.db.Where("user_id = ?", c.actor.ID).Limit(1).Find(&rows).Error; err != nil || len(rows) == 0 {
		return false
	}
	p = rows[0]
	if p.FirstDayDismissed || p.FirstDayOfferedAt == nil || time.Since(*p.FirstDayOfferedAt) > 24*time.Hour {
		return false
	}
	var n int64
	if err := c.db.Model(&tutorModel.Progress{}).Where("user_id = ?", c.actor.ID).Count(&n).Error; err != nil {
		return false
	}
	return n == 0
}

// ---- tutor-progress: your own lessons

func lookupTutorProgress(_ *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	ls, err := tutorUC.ListLessons(actor)
	if err != nil {
		return result{Messages: []string{"I could not read your lessons just now. Please try again in a moment."}}, nil
	}
	if len(ls) == 0 {
		return result{Messages: []string{"There are no lessons for you yet."}}, nil
	}
	var done, going, fresh []string
	var follow []model.Option
	for _, l := range ls {
		switch l.Status {
		case tutorModel.StatusDone:
			done = append(done, l.Title)
		case tutorModel.StatusInProgress:
			going = append(going, fmt.Sprintf("%s (%d of %d steps)", l.Title, l.StepsDone, l.StepsTotal))
			follow = append(follow, tutorLessonButton(l))
		default:
			fresh = append(fresh, fmt.Sprintf("%s (about %s)", l.Title, tutorPlural(l.Minutes, "minute", "minutes")))
		}
	}
	var msgs []string
	if line, err := tutorUC.Progress(actor); err == nil && line != "" {
		msgs = append(msgs, line)
	}
	if len(done) > 0 {
		msgs = append(msgs, "Finished: "+strings.Join(done, "; ")+".")
	}
	if len(going) > 0 {
		msgs = append(msgs, "In progress: "+strings.Join(going, "; ")+".")
	}
	if len(fresh) > 0 {
		msgs = append(msgs, "Still to learn: "+strings.Join(fresh, "; ")+".")
	}
	if next, err := tutorUC.Suggested(actor); err == nil && next != nil {
		if next.Status != tutorModel.StatusInProgress {
			follow = append([]model.Option{tutorStartButton("Start: "+next.Title, next.ID)}, follow...)
		}
		msgs = append(msgs, fmt.Sprintf("I suggest this next: “%s”.", next.Title))
	} else if err == nil {
		msgs = append(msgs, "You have finished all of them. Well done.")
	}
	return result{Messages: msgs, Follow: append(follow, tutorMenuButton())}, nil
}

// ---- tutor-admin-progress: the Admin sees who has done which lesson

func preTutorAdminProgress(_ *gorm.DB, text string, f fields) []string {
	delete(f, "lesson")
	if id := tutorLessonIn(spoken(normalise(text))); id != "" {
		f["lesson"] = id
	}
	return nil
}

func lookupTutorAdminProgress(_ *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return result{}, tutorUC.ErrOnlyAdmin
	}
	sum, err := tutorUC.GetAdminSummary(actor)
	if err != nil {
		return result{}, err
	}
	only := strings.TrimSpace(f["lesson"])
	msgs := []string{}
	shown := 0
	for _, l := range sum.Lessons {
		if only != "" && l.LessonID != only {
			continue
		}
		shown++
		line := fmt.Sprintf("%s: %d finished, %d in progress.", l.Title, l.Done, l.InProgress)
		msgs = append(msgs, line)
		if len(l.Finished) > 0 {
			names := l.Finished
			more := 0
			if len(names) > 15 {
				more = l.Done - 15
				names = names[:15]
			}
			tail := ""
			if more > 0 {
				tail = fmt.Sprintf(" and %d more", more)
			}
			msgs = append(msgs, "   Finished: "+strings.Join(names, ", ")+tail+".")
		}
	}
	if shown == 0 {
		msgs = append(msgs, "There are no lessons to report on.")
	}
	msgs = append(msgs, fmt.Sprintf("%d of %d active people have not started any lesson.", sum.NotStartedPeople, sum.TotalPeople))
	return result{Messages: msgs}, nil
}

// ---------------------------------------------------------------- opening: the first-day offer

// withTutorOffer adds ONE short line to the greeting for a person who is new to the lessons, and writes down that the
// offer was made so it is never made again. For everyone else it changes nothing. If the tutor cannot be read (no tables,
// a database error) the opening is left exactly as it was.
func withTutorOffer(db *gorm.DB, actor userModel.Users, resp model.Response) model.Response {
	if !tutorTablesReady(db) {
		return resp
	}
	offer, err := tutorUC.ShouldOfferFirstDay(actor)
	if err != nil || !offer {
		return resp
	}
	ls, err := tutorUC.ListLessons(actor)
	if err != nil || len(ls) == 0 {
		return resp
	}
	if err := tutorUC.MarkFirstDayOffered(actor); err != nil {
		return resp
	}
	line := "New here? Say teach me and I will show you around, 5 minutes."
	if len(resp.Messages) == 0 {
		resp.Messages = []string{line}
	} else {
		msgs := append([]string{}, resp.Messages[:1]...)
		msgs = append(msgs, line)
		resp.Messages = append(msgs, resp.Messages[1:]...)
	}
	for _, l := range ls {
		if l.ID == "first-day" {
			resp.Menu = append([]model.Option{tutorStartButton("Show me around (about 5 minutes)", l.ID)}, resp.Menu...)
			break
		}
	}
	return resp
}

// ---------------------------------------------------------------- registration

func init() {
	flows = append(flows,
		flowDef{
			ID: "tutor-menu", Title: "Teach me how to use the app", Who: everyoneWho,
			Keywords: []string{"teach me", "tutorial", "show me the lessons", "my lessons", "what can i learn", "train me"},
			Lookup:   lookupTutorMenu,
		},
		flowDef{
			ID: "tutor-start", Title: "Start a lesson", Who: everyoneWho,
			Fields: []fieldDef{
				{Key: "lesson", Kind: model.KindChoice, Prompt: "Which lesson would you like?", Options: tutorLessonOptions},
			},
			Pre:    preTutorStart,
			Lookup: lookupTutorStart,
		},
		flowDef{
			ID: "tutor-go", Title: "Carry on with the lesson", Who: everyoneWho,
			Fields: []fieldDef{
				{Key: "action", Kind: model.KindChoice, Prompt: "What now?", Options: tutorActionOptions, Default: "repeat"},
				{Key: "choice", Kind: model.KindChoice, Prompt: "Which answer?", Options: tutorChoiceOptions, When: func(f fields) bool { return f["action"] == "answer" }},
			},
			Pre:    preTutorGo,
			Lookup: lookupTutorGo,
		},
		flowDef{
			ID: "tutor-dismiss", Title: "No thanks to the tour", Who: everyoneWho,
			Lookup: lookupTutorDismiss,
		},
		flowDef{
			ID: "tutor-progress", Title: "How am I doing with the lessons?", Who: everyoneWho,
			Lookup: lookupTutorProgress,
		},
		flowDef{
			// Who is left empty on purpose: Admin only. The lookup checks the role again, and so does the tutor package.
			ID: "tutor-admin-progress", Title: "Who has done the lessons?", Sensitive: true,
			Fields: []fieldDef{
				{Key: "lesson", Kind: model.KindChoice, Prompt: "Which lesson?", Options: tutorLessonOptions, Silent: true},
			},
			Pre:    preTutorAdminProgress,
			Lookup: lookupTutorAdminProgress,
		},
	)
}

// tutorTablesReady says whether the tutor's tables exist. Once they have been seen they are not asked about again; where they
// are missing (a copy of the database from before the tutor) the tutor simply stays quiet.
var tutorTablesSeen atomic.Pointer[gorm.DB]

func tutorTablesReady(db *gorm.DB) bool {
	if tutorTablesSeen.Load() == db {
		return true
	}
	if db.Migrator().HasTable(&tutorModel.Profile{}) && db.Migrator().HasTable(&tutorModel.Progress{}) {
		tutorTablesSeen.Store(db)
		return true
	}
	return false
}
