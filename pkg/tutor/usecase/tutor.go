package usecase

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	guideUsecase "github.com/ksf-service/pkg/guide/usecase"
	"github.com/ksf-service/pkg/tutor/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Phases of the active lesson.
const (
	PhaseStep     = "step"
	PhaseQuiz     = "quiz"
	PhaseFinished = "finished"
)

// Errors with plain sentences. The API maps ErrNotFound to 404, ErrOnlyAdmin to 403 and the rest to 400.
var (
	ErrNotFound  = errors.New("that lesson was not found")
	ErrOnlyAdmin = errors.New("only the Admin can do that")
	ErrNoActive  = errors.New("no lesson is running. Start one first")
)

// ---------------------------------------------------------------------------------------------- views

type LessonSummary struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Category    string `json:"category"`
	Summary     string `json:"summary"`
	Minutes     int    `json:"minutes"`
	Status      string `json:"status"`
	StepsDone   int    `json:"steps_done"`
	StepsTotal  int    `json:"steps_total"`
	Recommended bool   `json:"recommended"`
}

type StepView struct {
	ID          string `json:"id"`
	Text        string `json:"text"`
	HasHint     bool   `json:"has_hint"`
	Target      string `json:"target"`
	TargetLabel string `json:"target_label,omitempty"`
	Risky       bool   `json:"target_risky"`
	Screen      string `json:"screen"`
	Kind        string `json:"kind"`
}

type QuestionView struct {
	Index   int      `json:"index"`
	Total   int      `json:"total"`
	Text    string   `json:"text"`
	Choices []string `json:"choices"`
}

type Score struct {
	Answered int `json:"answered"`
	Correct  int `json:"correct"`
}

type LessonView struct {
	LessonSummary
	Steps     []StepView      `json:"steps"`
	Questions []QuestionView  `json:"questions"`
	Progress  *model.Progress `json:"progress,omitempty"`
}

type ActiveView struct {
	LessonID   string        `json:"lesson_id"`
	Title      string        `json:"title"`
	StepIndex  int           `json:"step_index"`
	StepsTotal int           `json:"steps_total"`
	Step       *StepView     `json:"step"`
	Phase      string        `json:"phase"`
	Question   *QuestionView `json:"question,omitempty"`
	Score      Score         `json:"score"`
	Hint       string        `json:"hint,omitempty"`
}

type AnswerResult struct {
	Correct       bool   `json:"correct"`
	Explanation   string `json:"explanation"`
	CorrectChoice int    `json:"correct_choice"`
	CorrectText   string `json:"correct_text"`
	AlreadyAnswer bool   `json:"already_answered,omitempty"`
	Finished      bool   `json:"finished"`
	Score         Score  `json:"score"`
}

type LessonStats struct {
	LessonID   string   `json:"lesson_id"`
	Title      string   `json:"title"`
	Done       int      `json:"done"`
	InProgress int      `json:"in_progress"`
	Finished   []string `json:"finished_names"`
}

type AdminSummary struct {
	Lessons          []LessonStats `json:"lessons"`
	NotStartedPeople int64         `json:"not_started_people"`
	TotalPeople      int64         `json:"total_active_people"`
}

// Next is what the app asks for when deciding what to suggest.
type Next struct {
	Suggested     *LessonSummary `json:"suggested"`
	OfferFirstDay bool           `json:"offer_first_day"`
	ProgressLine  string         `json:"progress_line"`
}

// --------------------------------------------------------------------------------------------- helpers

func db() *gorm.DB { return database.GetDB() }

func lessonByID(id string) (model.Lesson, bool) {
	for _, l := range model.Lessons {
		if l.ID == id {
			return l, true
		}
	}
	return model.Lesson{}, false
}

// allowedLessons are the lessons this person may see, in catalog order, using the Guide's audiences.
func allowedLessons(actor userModel.Users) ([]model.Lesson, error) {
	aud, isLead, err := guideUsecase.Audiences(actor)
	if err != nil {
		return nil, err
	}
	var out []model.Lesson
	for _, l := range model.Lessons {
		if l.LeadOnly && !isLead {
			continue
		}
		for _, a := range l.Audience {
			if aud[a] {
				out = append(out, l)
				break
			}
		}
	}
	return out, nil
}

func allowedLesson(actor userModel.Users, id string) (model.Lesson, error) {
	ls, err := allowedLessons(actor)
	if err != nil {
		return model.Lesson{}, err
	}
	for _, l := range ls {
		if l.ID == id {
			return l, nil
		}
	}
	return model.Lesson{}, ErrNotFound
}

func progressMap(userID uint) (map[string]model.Progress, error) {
	var rows []model.Progress
	if err := db().Where("user_id = ?", userID).Find(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	m := map[string]model.Progress{}
	for _, r := range rows {
		m[r.LessonID] = r
	}
	return m, nil
}

func summaryOf(l model.Lesson, p *model.Progress) LessonSummary {
	s := LessonSummary{ID: l.ID, Title: l.Title, Category: l.Category, Summary: l.Summary, Minutes: l.Minutes,
		Status: model.StatusNew, StepsTotal: len(l.Steps)}
	if p != nil {
		s.Status = p.Status
		switch {
		case p.Status == model.StatusDone:
			s.StepsDone = len(l.Steps)
		case p.StepIndex > len(l.Steps):
			s.StepsDone = len(l.Steps)
		default:
			s.StepsDone = p.StepIndex
		}
	}
	return s
}

func stepView(s model.Step) *StepView {
	v := &StepView{ID: s.ID, Text: s.Text, HasHint: s.Hint != "", Target: s.Target, Screen: s.Screen, Kind: s.Kind}
	if t, ok := model.TargetByID(s.Target); ok {
		v.TargetLabel, v.Risky = t.Label, t.Risky
	}
	return v
}

func questionView(l model.Lesson, i int) *QuestionView {
	q := l.Quiz[i]
	return &QuestionView{Index: i, Total: len(l.Quiz), Text: q.Text, Choices: append([]string{}, q.Choices...)}
}

func getProfile(userID uint) (model.Profile, error) {
	p := model.Profile{UserID: userID}
	if err := db().Clauses(clause.OnConflict{DoNothing: true}).Create(&p).Error; err != nil {
		return p, exception.HandleDBError(err)
	}
	if err := db().Where("user_id = ?", userID).First(&p).Error; err != nil {
		return p, exception.HandleDBError(err)
	}
	return p, nil
}

func saveProfile(p *model.Profile) error {
	p.UpdatedAt = time.Now()
	return exception.HandleDBError(db().Save(p).Error)
}

func getProgress(userID uint, lessonID string) (*model.Progress, error) {
	var rows []model.Progress
	if err := db().Where("user_id = ? AND lesson_id = ?", userID, lessonID).Limit(1).Find(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if len(rows) == 0 {
		return nil, nil
	}
	return &rows[0], nil
}

func saveProgress(p *model.Progress) error {
	p.UpdatedAt = time.Now()
	return exception.HandleDBError(db().Save(p).Error)
}

// -------------------------------------------------------------------------------------------- reading

// ListLessons lists the lessons for this person with where they stand.
func ListLessons(actor userModel.Users) ([]LessonSummary, error) {
	ls, err := allowedLessons(actor)
	if err != nil {
		return nil, err
	}
	pm, err := progressMap(actor.ID)
	if err != nil {
		return nil, err
	}
	rec := suggestedFrom(ls, pm)
	out := make([]LessonSummary, 0, len(ls))
	for _, l := range ls {
		var pp *model.Progress
		if p, ok := pm[l.ID]; ok {
			pp = &p
		}
		s := summaryOf(l, pp)
		s.Recommended = rec != nil && rec.ID == l.ID
		out = append(out, s)
	}
	return out, nil
}

// GetLesson returns one lesson (without quiz answers) and the person's progress on it.
func GetLesson(actor userModel.Users, id string) (LessonView, error) {
	l, err := allowedLesson(actor, id)
	if err != nil {
		return LessonView{}, err
	}
	p, err := getProgress(actor.ID, id)
	if err != nil {
		return LessonView{}, err
	}
	v := LessonView{LessonSummary: summaryOf(l, p), Steps: []StepView{}, Questions: []QuestionView{}, Progress: p}
	for _, s := range l.Steps {
		v.Steps = append(v.Steps, *stepView(s))
	}
	for i := range l.Quiz {
		v.Questions = append(v.Questions, *questionView(l, i))
	}
	return v, nil
}

func suggestedFrom(ls []model.Lesson, pm map[string]model.Progress) *model.Lesson {
	notDone := func(l model.Lesson) bool { return pm[l.ID].Status != model.StatusDone }
	for _, l := range ls {
		if l.ID == "first-day" && notDone(l) {
			l := l
			return &l
		}
	}
	for _, l := range ls {
		if notDone(l) {
			l := l
			return &l
		}
	}
	return nil
}

// Suggested is the lesson to recommend next (nil when everything is done).
func Suggested(actor userModel.Users) (*LessonSummary, error) {
	ls, err := allowedLessons(actor)
	if err != nil {
		return nil, err
	}
	pm, err := progressMap(actor.ID)
	if err != nil {
		return nil, err
	}
	l := suggestedFrom(ls, pm)
	if l == nil {
		return nil, nil
	}
	var pp *model.Progress
	if p, ok := pm[l.ID]; ok {
		pp = &p
	}
	s := summaryOf(*l, pp)
	s.Recommended = true
	return &s, nil
}

// Progress is a short line for the Assistant, such as "You have finished 2 of 5 lessons."
func Progress(actor userModel.Users) (string, error) {
	ls, err := allowedLessons(actor)
	if err != nil {
		return "", err
	}
	pm, err := progressMap(actor.ID)
	if err != nil {
		return "", err
	}
	done := 0
	for _, l := range ls {
		if pm[l.ID].Status == model.StatusDone {
			done++
		}
	}
	switch {
	case len(ls) == 0:
		return "There are no lessons for you yet.", nil
	case done == 0:
		return fmt.Sprintf("You have not finished a lesson yet. There are %d for you.", len(ls)), nil
	case done == 1 && len(ls) == 1:
		return "You have finished your 1 lesson.", nil
	}
	return fmt.Sprintf("You have finished %d of %d lessons.", done, len(ls)), nil
}

// GetNext bundles what the app needs to suggest a lesson.
func GetNext(actor userModel.Users) (Next, error) {
	s, err := Suggested(actor)
	if err != nil {
		return Next{}, err
	}
	line, err := Progress(actor)
	if err != nil {
		return Next{}, err
	}
	offer, err := ShouldOfferFirstDay(actor)
	if err != nil {
		return Next{}, err
	}
	return Next{Suggested: s, OfferFirstDay: offer, ProgressLine: line}, nil
}

// ---------------------------------------------------------------------------------------- the lesson

// Start begins a lesson, resumes it, or restarts it when it was finished. Starting another lesson
// pauses the one that was running (its step is kept). Calling it twice changes nothing.
func Start(actor userModel.Users, id string) (*ActiveView, error) {
	l, err := allowedLesson(actor, id)
	if err != nil {
		return nil, err
	}
	p, err := getProgress(actor.ID, id)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	switch {
	case p == nil:
		np := model.Progress{UserID: actor.ID, LessonID: id, Status: model.StatusInProgress, StartedAt: now}
		if err := db().Clauses(clause.OnConflict{DoNothing: true}).Create(&np).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		if p, err = getProgress(actor.ID, id); err != nil {
			return nil, err
		}
	case p.Status == model.StatusDone:
		p.Status, p.StepIndex, p.QuizAnswered, p.QuizCorrect = model.StatusInProgress, 0, 0, 0
		p.StartedAt = now
		if err := saveProgress(p); err != nil {
			return nil, err
		}
	}
	prof, err := getProfile(actor.ID)
	if err != nil {
		return nil, err
	}
	prof.ActiveLessonID = id
	if err := saveProfile(&prof); err != nil {
		return nil, err
	}
	return activeView(l, p, ""), nil
}

func activeView(l model.Lesson, p *model.Progress, hint string) *ActiveView {
	v := &ActiveView{LessonID: l.ID, Title: l.Title, StepIndex: p.StepIndex, StepsTotal: len(l.Steps),
		Score: Score{Answered: p.QuizAnswered, Correct: p.QuizCorrect}, Hint: hint}
	switch {
	case p.Status == model.StatusDone || (p.StepIndex >= len(l.Steps) && p.QuizAnswered >= len(l.Quiz)):
		v.Phase = PhaseFinished
		v.StepIndex = len(l.Steps)
	case p.StepIndex >= len(l.Steps):
		v.Phase = PhaseQuiz
		v.StepIndex = len(l.Steps)
		v.Question = questionView(l, p.QuizAnswered)
	default:
		v.Phase = PhaseStep
		v.Step = stepView(l.Steps[p.StepIndex])
	}
	return v
}

// activeState loads the running lesson and the person's progress on it.
func activeState(actor userModel.Users) (model.Lesson, *model.Progress, *model.Profile, error) {
	prof, err := getProfile(actor.ID)
	if err != nil {
		return model.Lesson{}, nil, nil, err
	}
	if prof.ActiveLessonID == "" {
		return model.Lesson{}, nil, &prof, ErrNoActive
	}
	l, ok := lessonByID(prof.ActiveLessonID)
	if !ok {
		return model.Lesson{}, nil, &prof, ErrNoActive
	}
	p, err := getProgress(actor.ID, l.ID)
	if err != nil {
		return l, nil, &prof, err
	}
	if p == nil {
		return l, nil, &prof, ErrNoActive
	}
	return l, p, &prof, nil
}

// Active returns the running lesson's current step or question, or nil when none is running.
func Active(actor userModel.Users) (*ActiveView, error) {
	l, p, _, err := activeState(actor)
	if errors.Is(err, ErrNoActive) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if _, err := allowedLesson(actor, l.ID); err != nil {
		return nil, nil // the person's role changed: the lesson is no longer theirs
	}
	return activeView(l, p, ""), nil
}

// Advance moves the running lesson. Actions: next, back, skip, repeat, hint, tapped, arrived.
func Advance(actor userModel.Users, action string) (*ActiveView, error) {
	action = strings.ToLower(strings.TrimSpace(action))
	l, p, prof, err := activeState(actor)
	if err != nil {
		return nil, err
	}
	if _, err := allowedLesson(actor, l.ID); err != nil {
		return nil, err
	}
	inQuiz := p.StepIndex >= len(l.Steps)
	if p.Status == model.StatusDone {
		return activeView(l, p, ""), nil
	}

	switch action {
	case "repeat":
		return activeView(l, p, ""), nil
	case "hint":
		if inQuiz {
			return nil, errors.New("there is no hint for a question. Pick the answer you think is right")
		}
		h := l.Steps[p.StepIndex].Hint
		if h == "" {
			return nil, errors.New("there is no hint for this step. Read the instruction again, or tap Back")
		}
		return activeView(l, p, h), nil
	case "back":
		switch {
		case !inQuiz:
			if p.StepIndex > 0 {
				p.StepIndex--
			}
		case p.QuizAnswered == 0 && len(l.Steps) > 0:
			p.StepIndex = len(l.Steps) - 1
		}
		if err := saveProgress(p); err != nil {
			return nil, err
		}
		return activeView(l, p, ""), nil
	case "tapped", "arrived", "next", "skip":
		if inQuiz {
			return nil, errors.New("answer the question to carry on")
		}
		kind := l.Steps[p.StepIndex].Kind
		if action == "tapped" && kind != model.KindTap {
			return nil, errors.New("this step is not completed by tapping")
		}
		if action == "arrived" && kind != model.KindScreen {
			return nil, errors.New("this step is not completed by arriving at a screen")
		}
		p.StepIndex++
		if p.StepIndex >= len(l.Steps) && len(l.Quiz) == 0 {
			finish(p, prof)
			if err := saveProfile(prof); err != nil {
				return nil, err
			}
		}
		if err := saveProgress(p); err != nil {
			return nil, err
		}
		return activeView(l, p, ""), nil
	}
	return nil, errors.New("unknown action. Use next, back, skip, repeat, hint, tapped or arrived")
}

func finish(p *model.Progress, prof *model.Profile) {
	now := time.Now()
	p.Status = model.StatusDone
	p.FinishedAt = &now
	prof.ActiveLessonID = ""
}

// Answer records an answer to the current quiz question. A wrong answer explains and never fails.
func Answer(actor userModel.Users, questionIndex, choice int) (*AnswerResult, error) {
	l, p, prof, err := activeState(actor)
	if err != nil {
		return nil, err
	}
	if _, err := allowedLesson(actor, l.ID); err != nil {
		return nil, err
	}
	if p.Status == model.StatusDone || p.StepIndex < len(l.Steps) {
		return nil, errors.New("the quiz starts after the last step")
	}
	if questionIndex < 0 || questionIndex >= len(l.Quiz) || questionIndex > p.QuizAnswered {
		return nil, errors.New("that is not the current question")
	}
	q := l.Quiz[questionIndex]
	if choice < 0 || choice >= len(q.Choices) {
		return nil, errors.New("pick one of the choices")
	}
	res := &AnswerResult{Correct: choice == q.Correct, Explanation: q.Explanation, CorrectChoice: q.Correct, CorrectText: q.Choices[q.Correct]}
	if questionIndex < p.QuizAnswered { // answered before: nothing changes
		res.AlreadyAnswer = true
		res.Score = Score{Answered: p.QuizAnswered, Correct: p.QuizCorrect}
		return res, nil
	}
	p.QuizAnswered++
	if res.Correct {
		p.QuizCorrect++
	}
	if p.QuizAnswered >= len(l.Quiz) {
		finish(p, prof)
		res.Finished = true
		if err := saveProfile(prof); err != nil {
			return nil, err
		}
	}
	if err := saveProgress(p); err != nil {
		return nil, err
	}
	res.Score = Score{Answered: p.QuizAnswered, Correct: p.QuizCorrect}
	return res, nil
}

// Stop pauses the running lesson. Progress is kept.
func Stop(actor userModel.Users) error {
	prof, err := getProfile(actor.ID)
	if err != nil {
		return err
	}
	prof.ActiveLessonID = ""
	return saveProfile(&prof)
}

// ------------------------------------------------------------------------------------- first-day offer

// ShouldOfferFirstDay is true for a person with no progress at all who was never offered and did not dismiss it.
func ShouldOfferFirstDay(actor userModel.Users) (bool, error) {
	prof, err := getProfile(actor.ID)
	if err != nil {
		return false, err
	}
	if prof.FirstDayDismissed || prof.FirstDayOfferedAt != nil {
		return false, nil
	}
	var n int64
	if err := db().Model(&model.Progress{}).Where("user_id = ?", actor.ID).Count(&n).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return n == 0, nil
}

// MarkFirstDayOffered records that the offer was shown, so it is not shown again.
func MarkFirstDayOffered(actor userModel.Users) error {
	prof, err := getProfile(actor.ID)
	if err != nil {
		return err
	}
	if prof.FirstDayOfferedAt == nil {
		now := time.Now()
		prof.FirstDayOfferedAt = &now
		return saveProfile(&prof)
	}
	return nil
}

// DismissFirstDay says the person does not want the first-day offer.
func DismissFirstDay(actor userModel.Users) error {
	prof, err := getProfile(actor.ID)
	if err != nil {
		return err
	}
	prof.FirstDayDismissed = true
	return saveProfile(&prof)
}

// ------------------------------------------------------------------------------------------- Admin only

// GetAdminSummary shows the Admin who has done which lesson.
func GetAdminSummary(actor userModel.Users) (*AdminSummary, error) {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil, ErrOnlyAdmin
	}
	type row struct {
		LessonID  string
		Status    string
		Firstname string
		Lastname  string
	}
	var rows []row
	if err := db().Raw(`SELECT p.lesson_id AS lesson_id, p.status AS status, u.firstname AS firstname, u.lastname AS lastname
		FROM tutor_progress p JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL
		ORDER BY p.finished_at, p.id`).Scan(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	stats := map[string]*LessonStats{}
	out := &AdminSummary{Lessons: []LessonStats{}}
	// OWNER RULE: Finance lessons (and the people's progress on them) are not part of the Admin's report at all.
	for _, l := range model.Lessons {
		if model.IsFinanceLesson(l) {
			continue
		}
		stats[l.ID] = &LessonStats{LessonID: l.ID, Title: l.Title, Finished: []string{}}
	}
	for _, r := range rows {
		s := stats[r.LessonID]
		if s == nil {
			continue
		}
		switch r.Status {
		case model.StatusDone:
			s.Done++
			if len(s.Finished) < 30 {
				s.Finished = append(s.Finished, strings.TrimSpace(r.Firstname+" "+r.Lastname))
			}
		case model.StatusInProgress:
			s.InProgress++
		}
	}
	for _, l := range model.Lessons {
		if st := stats[l.ID]; st != nil {
			out.Lessons = append(out.Lessons, *st)
		}
	}
	if err := db().Model(&userModel.Users{}).Where("status = ?", userModel.USER_STATUS_ACTIVE).Count(&out.TotalPeople).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	// A person whose only progress is on Finance lessons still counts as "not started": those rows are left out.
	skip := model.FinanceLessonIDs()
	if len(skip) == 0 {
		skip = []string{""}
	}
	if err := db().Raw(`SELECT COUNT(*) FROM users u WHERE u.deleted_at IS NULL AND u.status = ?
		AND NOT EXISTS (SELECT 1 FROM tutor_progress p WHERE p.user_id = u.id AND p.lesson_id NOT IN ?)`, userModel.USER_STATUS_ACTIVE, skip).Scan(&out.NotStartedPeople).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return out, nil
}

// ------------------------------------------------------------------------------------------- history

// HistoryItem is one lesson the person has started, for their own "Your history" list.
type HistoryItem struct {
	LessonID     string     `json:"lesson_id"`
	Title        string     `json:"title"`
	Category     string     `json:"category"`
	Status       string     `json:"status"` // in_progress or done
	StartedAt    time.Time  `json:"started_at"`
	FinishedAt   *time.Time `json:"finished_at"` // kept as "last finished" when the lesson was restarted
	StepsDone    int        `json:"steps_done"`
	StepsTotal   int        `json:"steps_total"`
	QuizCorrect  int        `json:"quiz_correct"`
	QuizAnswered int        `json:"quiz_answered"`
	Minutes      int        `json:"minutes"`
	lastActivity time.Time
}

// History lists every lesson this person has started (finished or in progress), newest activity first.
// Lessons that are no longer in the catalog are skipped.
func History(actor userModel.Users) ([]HistoryItem, error) {
	pm, err := progressMap(actor.ID)
	if err != nil {
		return nil, err
	}
	out := []HistoryItem{}
	var mine map[string]bool // the lessons this person may take, read only when a Finance lesson turns up
	for id, p := range pm {
		l, ok := lessonByID(id)
		if !ok {
			continue
		}
		if model.IsFinanceLesson(l) {
			if mine == nil {
				al, err := allowedLessons(actor)
				if err != nil {
					return nil, err
				}
				mine = map[string]bool{}
				for _, x := range al {
					mine[x.ID] = true
				}
			}
			if !mine[id] {
				continue // not (or no longer) a Finance holder: the lesson is not theirs
			}
		}
		s := summaryOf(l, &p)
		status := model.StatusInProgress
		if p.Status == model.StatusDone {
			status = model.StatusDone
		}
		last := p.UpdatedAt
		if p.FinishedAt != nil && p.FinishedAt.After(last) {
			last = *p.FinishedAt
		}
		if p.StartedAt.After(last) {
			last = p.StartedAt
		}
		out = append(out, HistoryItem{LessonID: l.ID, Title: l.Title, Category: l.Category, Status: status,
			StartedAt: p.StartedAt, FinishedAt: p.FinishedAt, StepsDone: s.StepsDone, StepsTotal: s.StepsTotal,
			QuizCorrect: p.QuizCorrect, QuizAnswered: p.QuizAnswered, Minutes: l.Minutes, lastActivity: last})
	}
	sort.Slice(out, func(i, j int) bool {
		if !out[i].lastActivity.Equal(out[j].lastActivity) {
			return out[i].lastActivity.After(out[j].lastActivity)
		}
		return out[i].LessonID < out[j].LessonID
	})
	return out, nil
}
