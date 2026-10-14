package usecase

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/routine_check/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

const operationActive = "active"

// requestWindow: how far back requests are listed and can still be answered.
const requestWindow = 48 * time.Hour

func isAdmin(u userModel.Users) bool { return userUsecase.CallerHasRole(u, userModel.ROLE_ADMIN) }
func isME(u userModel.Users) bool    { return userUsecase.CallerHasRole(u, userModel.ROLE_MONITORING) }

func viewsQuery(db *gorm.DB) *gorm.DB {
	return db.Table("routine_checks").
		Select("routine_checks.*, users.firstname AS firstname, users.lastname AS lastname, COALESCE(operations.name, '') AS operation_name").
		Joins("JOIN users ON users.id = routine_checks.user_id").
		Joins("LEFT JOIN operations ON operations.id = routine_checks.operation_id")
}

// usersWithRoles: every active account holding any of the named roles.
func usersWithRoles(db *gorm.DB, names ...string) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT u.id FROM users u
		JOIN user_roles ur ON ur.user_id = u.id
		JOIN roles r ON r.id = ur.role_id AND r.name IN ?
		WHERE u.deleted_at IS NULL`, names).Scan(&ids)
	return ids
}

func gideonOf(db *gorm.DB, operationID uint) uint {
	if operationID == 0 {
		return 0
	}
	var id uint
	db.Table("operations").Select("gideon_id").Where("id = ?", operationID).Scan(&id)
	return id
}

// teamLeadsOf: the team leads of the same role and operation as this person.
func teamLeadsOf(db *gorm.DB, userID, operationID uint) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT tl.user_id FROM special_role_assignments mine
		JOIN special_role_assignments tl ON tl.operation_id = mine.operation_id AND tl.role = mine.role AND tl.is_lead = true
		WHERE mine.user_id = ? AND mine.operation_id = ?`, userID, operationID).Scan(&ids)
	return ids
}

// unique drops duplicates, zeros and the excluded person.
func unique(ids []uint, exclude uint) []uint {
	seen := map[uint]bool{}
	out := make([]uint, 0, len(ids))
	for _, id := range ids {
		if id == 0 || id == exclude || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	return out
}

func notify(ids []uint, title, body, refType string, refID uint) int {
	sent := 0
	for _, id := range ids {
		r := refID
		if _, err := notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate, title, body, refType, &r); err == nil {
			sent++
		}
	}
	return sent
}

// Create files a routine check. An "issue" tells the operation's Gideon, the
// sender's team lead(s) and every Admin (a Gideon's own report goes to Admin and
// M&E instead); the answer says whether anyone was told, so the sender is never
// led to believe an alert went out when it did not. Sending a check also answers
// any open request that asked this person for one.
func Create(actor userModel.Users, req model.CreateRequest) (model.View, error) {
	if err := req.Validate(); err != nil {
		return model.View{}, err
	}
	opID, err := attendanceUsecase.PickOperation(actor, req.OperationId)
	if err != nil {
		return model.View{}, err
	}
	// Owner decision 2026-10-07: a routine check belongs to a running operation. Someone
	// who is on no running operation (no roster line, not a Gideon of one) cannot send one,
	// because there would be nobody to alert and no team to show it to.
	if opID == 0 {
		return model.View{}, errors.New("you are not on a running operation, so a routine check cannot be sent")
	}
	db := database.GetDB()
	rec := model.RoutineCheck{
		UserId:      actor.ID,
		OperationId: opID,
		Day:         attendanceModel.DayKey(time.Now()),
		Status:      req.Status,
		Notes:       req.Notes,
	}
	if err := db.Create(&rec).Error; err != nil {
		return model.View{}, exception.HandleDBError(err)
	}

	askers := answerOpenRequests(db, actor.ID, opID, rec.ID)

	senderIsGideon := opID != 0 && gideonOf(db, opID) == actor.ID
	alerted := false
	var told []uint // who already got a message about this check (the askers are not told twice)
	switch {
	case rec.Status == model.StatusIssue:
		alerted, told = alertIssue(db, actor, rec, senderIsGideon)
	case senderIsGideon:
		// A Gideon's periodic report goes to Admin and M&E even when all is well.
		who, opName := names(db, actor, opID)
		to := unique(usersWithRoles(db, string(userModel.ROLE_ADMIN), string(userModel.ROLE_MONITORING)), actor.ID)
		notify(to, "Routine check from Gideon", fmt.Sprintf("%s sent a routine check for %s: all OK. %s", who, opName, rec.Notes), "routine_check", rec.ID)
		told = to
	}
	tellAskers(db, actor, rec, askers, told)

	var view model.View
	if err := viewsQuery(db).Where("routine_checks.id = ?", rec.ID).Scan(&view).Error; err != nil {
		return model.View{}, exception.HandleDBError(err)
	}
	view.Alerted = alerted
	return view, nil
}

func names(db *gorm.DB, actor userModel.Users, opID uint) (who, opName string) {
	who = strings.TrimSpace(actor.Firstname + " " + actor.Lastname)
	if opID != 0 {
		db.Table("operations").Select("name").Where("id = ?", opID).Scan(&opName)
	}
	if opName == "" {
		opName = "no operation"
	}
	return
}

// answerOpenRequests marks every still-open request that asked this person (on
// this operation, within the window) as answered by this check.
// It returns the people who asked (once each), so they can be told the answer arrived.
func answerOpenRequests(db *gorm.DB, userID, opID, checkID uint) []uint {
	now := time.Now()
	var askers []uint
	db.Raw(`SELECT DISTINCT r.requester_id
		FROM routine_check_request_targets t
		JOIN routine_check_requests r ON r.id = t.request_id
		WHERE t.user_id = ? AND t.answered_at IS NULL AND r.operation_id = ? AND r.created_at >= ?`,
		userID, opID, now.Add(-requestWindow)).Scan(&askers)
	db.Exec(`UPDATE routine_check_request_targets t
		JOIN routine_check_requests r ON r.id = t.request_id
		SET t.answered_at = ?, t.check_id = ?
		WHERE t.user_id = ? AND t.answered_at IS NULL AND r.operation_id = ? AND r.created_at >= ?`,
		now, checkID, userID, opID, now.Add(-requestWindow))
	return askers
}

// tellAskers sends each person who asked for this check a short note that the answer
// arrived: who answered and whether all is OK or an issue was reported. The note text
// itself is not copied into the notification (they open the check to read it). Nobody
// is told twice (someone already alerted about the same check, such as Gideon or an
// Admin getting an issue alert, is skipped) and never the sender.
func tellAskers(db *gorm.DB, actor userModel.Users, rec model.RoutineCheck, askers, alreadyTold []uint) {
	skip := map[uint]bool{actor.ID: true}
	for _, id := range alreadyTold {
		skip[id] = true
	}
	var to []uint
	for _, id := range askers {
		if id != 0 && !skip[id] {
			skip[id] = true
			to = append(to, id)
		}
	}
	if len(to) == 0 {
		return
	}
	who, opName := names(db, actor, rec.OperationId)
	verdict := "all is OK"
	if rec.Status == model.StatusIssue {
		verdict = "an issue was reported"
	}
	notify(to, "Routine check answered", fmt.Sprintf("%s answered your routine check request on %s: %s.", who, opName, verdict), "routine_check", rec.ID)
}

// alertIssue tells Gideon, team leads, Admins and M&E of an issue (for a Gideon's
// own issue, Admin and M&E). Nobody is told twice, and never the sender.
func alertIssue(db *gorm.DB, actor userModel.Users, rec model.RoutineCheck, senderIsGideon bool) (bool, []uint) {
	var to []uint
	if senderIsGideon {
		to = usersWithRoles(db, string(userModel.ROLE_ADMIN), string(userModel.ROLE_MONITORING))
	} else {
		if rec.OperationId != 0 {
			to = append(to, gideonOf(db, rec.OperationId))
			to = append(to, teamLeadsOf(db, actor.ID, rec.OperationId)...)
		}
		// Owner decision 2026-10-09: M&E is alerted about every reported issue too.
		to = append(to, usersWithRoles(db, string(userModel.ROLE_ADMIN), string(userModel.ROLE_MONITORING))...)
	}
	to = unique(to, actor.ID)
	who, opName := names(db, actor, rec.OperationId)
	return notify(to, "Routine check: issue reported", fmt.Sprintf("%s reported an issue on %s: %s", who, opName, rec.Notes), "routine_check", rec.ID) > 0, to
}

// List returns the routine checks the person may see for one day:
//   - Admin and M&E: everyone's, including a Gideon's own;
//   - Gideon: everyone's on the operations they command, and their own;
//   - team lead and team member: their own and their team's (same operation and
//     role) - never a Gideon's own report;
//
// operationID 0 = all visible operations; day "" = today; status "" = both kinds.
func List(actor userModel.Users, operationID uint, day, status string) ([]model.View, error) {
	if day == "" {
		day = attendanceModel.DayKey(time.Now())
	} else if _, err := time.Parse("2006-01-02", day); err != nil {
		return nil, fmt.Errorf("day must look like 2026-10-05")
	}
	if status != "" && status != model.StatusOK && status != model.StatusIssue {
		return nil, fmt.Errorf("status must be \"ok\" or \"issue\"")
	}
	db := database.GetDB()
	q := viewsQuery(db).Where("routine_checks.day = ?", day)
	if operationID != 0 {
		q = q.Where("routine_checks.operation_id = ?", operationID)
	}
	if status != "" {
		q = q.Where("routine_checks.status = ?", status)
	}
	if !isAdmin(actor) && !isME(actor) {
		q = q.Where(`(
				routine_checks.user_id = ?
				OR routine_checks.operation_id IN (SELECT id FROM operations WHERE gideon_id = ?)
				OR EXISTS (SELECT 1 FROM special_role_assignments mine
					JOIN special_role_assignments mb ON mb.operation_id = mine.operation_id AND mb.role = mine.role
					WHERE mine.user_id = ? AND mine.operation_id = routine_checks.operation_id AND mb.user_id = routine_checks.user_id)
			)
			AND NOT (routine_checks.user_id <> ?
				AND routine_checks.user_id = COALESCE((SELECT o.gideon_id FROM operations o WHERE o.id = routine_checks.operation_id), 0))`,
			actor.ID, actor.ID, actor.ID, actor.ID)
	}
	var views []model.View
	if err := q.Order("routine_checks.created_at DESC").Scan(&views).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if views == nil {
		views = []model.View{}
	}
	return views, nil
}

// ---------------------------------------------------------------- requests

type member struct {
	UserID uint
	Role   string
	IsLead bool
}

func rosterOf(db *gorm.DB, operationID uint) []member {
	var m []member
	db.Table("special_role_assignments").Select("user_id, role, is_lead").Where("operation_id = ?", operationID).Scan(&m)
	return m
}

// CreateRequest asks people for a routine check now.
//   - Team lead: one member of their team, or their whole team;
//   - Gideon: one person, or everybody on their operation;
//   - Admin: one person, or everybody, on a running operation;
//   - M&E and everyone else: not allowed.
func CreateRequest(actor userModel.Users, req model.CreateRequestRequest) (model.RequestView, error) {
	if err := req.Validate(); err != nil {
		return model.RequestView{}, err
	}
	db := database.GetDB()
	var op struct {
		ID       uint
		Name     string
		Status   string
		GideonID uint
	}
	if err := db.Table("operations").Select("id, name, status, gideon_id").Where("id = ?", req.OperationId).Scan(&op).Error; err != nil {
		return model.RequestView{}, exception.HandleDBError(err)
	}
	if op.ID == 0 {
		return model.RequestView{}, errors.New("operation not found")
	}
	if op.Status != operationActive {
		return model.RequestView{}, errors.New("that operation is not running")
	}

	requesterRole, allowed, ok := askScope(db, actor, op.ID, op.GideonID)
	if !ok {
		return model.RequestView{}, errors.New("only team leads, the operation's Gideon and Admin can ask for routine checks")
	}
	var targets []uint
	switch req.Scope {
	case model.ScopeEveryone:
		if requesterRole == "team_lead" {
			return model.RequestView{}, errors.New("a team lead can ask one member or the whole team, not everybody")
		}
		targets = allowed
	case model.ScopeTeam:
		if requesterRole != "team_lead" {
			return model.RequestView{}, errors.New("choose one person or everybody")
		}
		targets = allowed
	case model.ScopePerson:
		ok := false
		for _, id := range allowed {
			if id == req.UserId {
				ok = true
			}
		}
		if !ok {
			return model.RequestView{}, errors.New("you cannot ask that person on this operation")
		}
		targets = []uint{req.UserId}
	}
	if len(targets) == 0 {
		return model.RequestView{}, errors.New("there is nobody to ask")
	}

	rq := model.Request{RequesterId: actor.ID, OperationId: op.ID, Scope: req.Scope, Message: req.Message, RequesterRole: requesterRole}
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&rq).Error; err != nil {
			return err
		}
		rows := make([]model.RequestTarget, 0, len(targets))
		for _, id := range targets {
			rows = append(rows, model.RequestTarget{RequestId: rq.ID, UserId: id})
		}
		return tx.Create(&rows).Error
	})
	if err != nil {
		return model.RequestView{}, exception.HandleDBError(err)
	}

	who := strings.TrimSpace(actor.Firstname + " " + actor.Lastname)
	body := fmt.Sprintf("%s asked for a routine check on %s.", who, op.Name)
	if req.Message != "" {
		body += " " + req.Message
	}
	notify(targets, "Routine check requested", body, "routine_check_request", rq.ID)

	views, err := requestViews(db, actor, []model.Request{rq})
	if err != nil || len(views) == 0 {
		return model.RequestView{}, err
	}
	return views[0], nil
}

// ListRequests returns recent requests (last 48 h) the person may see:
//   - Admin: all of them;
//   - Gideon: those on the operations they command (whoever asked);
//   - anyone: those they asked, and those that asked them.
//
// operationID 0 = every visible operation.
func ListRequests(actor userModel.Users, operationID uint) ([]model.RequestView, error) {
	db := database.GetDB()
	q := db.Model(&model.Request{}).Where("created_at >= ?", time.Now().Add(-requestWindow))
	if operationID != 0 {
		q = q.Where("operation_id = ?", operationID)
	}
	if !isAdmin(actor) {
		q = q.Where(`requester_id = ?
			OR operation_id IN (SELECT id FROM operations WHERE gideon_id = ?)
			OR id IN (SELECT request_id FROM routine_check_request_targets WHERE user_id = ?)`, actor.ID, actor.ID, actor.ID)
	}
	var reqs []model.Request
	if err := q.Order("created_at DESC").Limit(100).Find(&reqs).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return requestViews(db, actor, reqs)
}

func requestViews(db *gorm.DB, actor userModel.Users, reqs []model.Request) ([]model.RequestView, error) {
	out := make([]model.RequestView, 0, len(reqs))
	if len(reqs) == 0 {
		return out, nil
	}
	ids := make([]uint, 0, len(reqs))
	opIDs := []uint{}
	for _, r := range reqs {
		ids = append(ids, r.ID)
		opIDs = append(opIDs, r.OperationId)
	}

	var targets []model.RequestTarget
	if err := db.Where("request_id IN ?", ids).Find(&targets).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	userIDs := []uint{}
	checkIDs := []uint{}
	for _, t := range targets {
		userIDs = append(userIDs, t.UserId)
		if t.CheckId != nil {
			checkIDs = append(checkIDs, *t.CheckId)
		}
	}
	for _, r := range reqs {
		userIDs = append(userIDs, r.RequesterId)
	}

	type person struct {
		ID        uint
		Firstname string
		Lastname  string
	}
	var people []person
	db.Table("users").Select("id, firstname, lastname").Where("id IN ?", userIDs).Scan(&people)
	nameOf := map[uint]string{}
	for _, p := range people {
		nameOf[p.ID] = strings.TrimSpace(p.Firstname + " " + p.Lastname)
	}

	type opRow struct {
		ID       uint
		Name     string
		GideonID uint
	}
	var ops []opRow
	db.Table("operations").Select("id, name, gideon_id").Where("id IN ?", opIDs).Scan(&ops)
	opName := map[uint]string{}
	gideon := map[uint]uint{}
	for _, o := range ops {
		opName[o.ID] = o.Name
		gideon[o.ID] = o.GideonID
	}

	type roleRow struct {
		OperationID uint
		UserID      uint
		Role        string
	}
	var roles []roleRow
	db.Table("special_role_assignments").Select("operation_id, user_id, role").Where("operation_id IN ?", opIDs).Scan(&roles)
	roleOf := map[[2]uint]string{}
	for _, r := range roles {
		if _, ok := roleOf[[2]uint{r.OperationID, r.UserID}]; !ok {
			roleOf[[2]uint{r.OperationID, r.UserID}] = r.Role
		}
	}

	type checkRow struct {
		ID     uint
		Status string
		Notes  string
	}
	checks := map[uint]checkRow{}
	if len(checkIDs) > 0 {
		var rows []checkRow
		db.Table("routine_checks").Select("id, status, notes").Where("id IN ?", checkIDs).Scan(&rows)
		for _, c := range rows {
			checks[c.ID] = c
		}
	}

	byRequest := map[uint][]model.RequestTarget{}
	for _, t := range targets {
		byRequest[t.RequestId] = append(byRequest[t.RequestId], t)
	}

	for _, r := range reqs {
		v := model.RequestView{
			ID: r.ID, CreatedAt: r.CreatedAt, RequesterId: r.RequesterId, RequesterName: nameOf[r.RequesterId],
			OperationId: r.OperationId, OperationName: opName[r.OperationId], Scope: r.Scope, Message: r.Message,
			Targets: []model.RequestTargetView{},
		}
		switch {
		case r.RequesterRole != "":
			v.RequesterRole = r.RequesterRole
		case gideon[r.OperationId] == r.RequesterId:
			v.RequesterRole = "gideon"
		case roleOf[[2]uint{r.OperationId, r.RequesterId}] != "":
			v.RequesterRole = "team_lead"
		default:
			v.RequesterRole = "admin"
		}
		for _, t := range byRequest[r.ID] {
			role := roleOf[[2]uint{r.OperationId, t.UserId}]
			if role == "" && gideon[r.OperationId] == t.UserId {
				role = string(userModel.ROLE_GIDEON)
			}
			tv := model.RequestTargetView{UserId: t.UserId, Name: nameOf[t.UserId], Role: role, AnsweredAt: t.AnsweredAt, CheckId: t.CheckId}
			if t.CheckId != nil {
				if c, ok := checks[*t.CheckId]; ok {
					tv.Status, tv.Notes = c.Status, c.Notes
				}
			}
			if t.AnsweredAt != nil {
				v.Answered++
			}
			if t.UserId == actor.ID {
				v.ForMe = true
				v.MyAnsweredAt = t.AnsweredAt
			}
			v.Targets = append(v.Targets, tv)
		}
		sort.SliceStable(v.Targets, func(i, j int) bool {
			// Not yet answered first, then by name.
			ai, aj := v.Targets[i].AnsweredAt == nil, v.Targets[j].AnsweredAt == nil
			if ai != aj {
				return ai
			}
			return strings.ToLower(v.Targets[i].Name) < strings.ToLower(v.Targets[j].Name)
		})
		// A person asked only sees the request as it concerns them: not the other
		// people's notes. Admin, the operation's Gideon and the asker see everything.
		if v.ForMe && r.RequesterId != actor.ID && !isAdmin(actor) && gideon[r.OperationId] != actor.ID {
			for i := range v.Targets {
				if v.Targets[i].UserId != actor.ID {
					v.Targets[i].Status, v.Targets[i].Notes, v.Targets[i].CheckId = "", "", nil
				}
			}
		}
		out = append(out, v)
	}
	return out, nil
}

// askScope works out how the person may ask on one operation: their capacity
// ("admin", "gideon" or "team_lead"), and the people they may ask. ok is false
// when they may not ask at all (M&E, ordinary members).
func askScope(db *gorm.DB, actor userModel.Users, opID, gideonID uint) (role string, allowed []uint, ok bool) {
	roster := rosterOf(db, opID)
	ledRoles := map[string]bool{}
	for _, m := range roster {
		if m.UserID == actor.ID && m.IsLead {
			ledRoles[m.Role] = true
		}
	}
	switch {
	case isAdmin(actor):
		role = "admin"
		for _, m := range roster {
			allowed = append(allowed, m.UserID)
		}
		allowed = append(allowed, gideonID)
	case gideonID != 0 && gideonID == actor.ID:
		role = "gideon"
		for _, m := range roster {
			allowed = append(allowed, m.UserID)
		}
	case len(ledRoles) > 0:
		role = "team_lead"
		for _, m := range roster {
			if ledRoles[m.Role] {
				allowed = append(allowed, m.UserID)
			}
		}
	default:
		return "", nil, false
	}
	return role, unique(allowed, actor.ID), true
}

// AskOption is one operation the person may ask on, who they may ask, and how.
type AskOption struct {
	OperationId   uint        `json:"operation_id"`
	OperationName string      `json:"operation_name"`
	Capacity      string      `json:"capacity"` // admin, gideon or team_lead
	Scopes        []string    `json:"scopes"`   // person + team (team lead) or everyone (Gideon, Admin)
	People        []AskPerson `json:"people"`
}

type AskPerson struct {
	UserId uint   `json:"user_id"`
	Name   string `json:"name"`
	Role   string `json:"role"`
}

// GetAskOptions tells the app whether to show "Ask for a routine check" and what
// to offer in it. An empty list means this person cannot ask.
func GetAskOptions(actor userModel.Users) ([]AskOption, error) {
	db := database.GetDB()
	var ops []struct {
		ID       uint
		Name     string
		GideonID uint
	}
	if err := db.Table("operations").Select("id, name, gideon_id").Where("status = ?", operationActive).Order("id").Scan(&ops).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	out := []AskOption{}
	for _, o := range ops {
		capacity, allowed, ok := askScope(db, actor, o.ID, o.GideonID)
		if !ok || len(allowed) == 0 {
			continue
		}
		var users []struct {
			ID        uint
			Firstname string
			Lastname  string
		}
		db.Table("users").Select("id, firstname, lastname").Where("id IN ?", allowed).Scan(&users)
		nameOf := map[uint]string{}
		for _, u := range users {
			nameOf[u.ID] = strings.TrimSpace(u.Firstname + " " + u.Lastname)
		}
		roleOf := map[uint]string{}
		for _, m := range rosterOf(db, o.ID) {
			if _, seen := roleOf[m.UserID]; !seen {
				roleOf[m.UserID] = m.Role
			}
		}
		people := make([]AskPerson, 0, len(allowed))
		for _, id := range allowed {
			role := roleOf[id]
			if role == "" && id == o.GideonID {
				role = string(userModel.ROLE_GIDEON)
			}
			people = append(people, AskPerson{UserId: id, Name: nameOf[id], Role: role})
		}
		sort.SliceStable(people, func(i, j int) bool { return strings.ToLower(people[i].Name) < strings.ToLower(people[j].Name) })
		scopes := []string{model.ScopePerson, model.ScopeEveryone}
		if capacity == "team_lead" {
			scopes = []string{model.ScopePerson, model.ScopeTeam}
		}
		out = append(out, AskOption{OperationId: o.ID, OperationName: o.Name, Capacity: capacity, Scopes: scopes, People: people})
	}
	return out, nil
}