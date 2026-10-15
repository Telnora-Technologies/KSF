package usecase

// Secretariat common helpers: who may do what, reference numbers, notifications, finding people by typed name.
// 2026-10-14: the Secretariat is the Secretary's alone. The Admin is not a Secretariat user: the Admin only RECEIVES
// notices, invitations, reminders and actions addressed to them, like everyone else. Letters need no approval.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func dbh() *gorm.DB { return database.GetDB() }

func audit(actor userModel.Users, text string) { userrepo.UpdateAuditLog(actor, "secretariat", text) }

// SecretaryOnlyMessage is the plain sentence everyone else gets on a Secretariat route (the Admin included).
const SecretaryOnlyMessage = "Only the Secretary can do that."

// IsSecretary: only the holder of the Secretariat role. The Admin is NOT one.
func IsSecretary(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_SECRETARIAT)
}

func requireSecretary(actor userModel.Users) error {
	if !IsSecretary(actor) {
		return errors.New(SecretaryOnlyMessage)
	}
	return nil
}

func trim(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// WAT is Nigerian time (the clock the force works to).
var WAT = timeutil.WAT

func dayOf(t time.Time) string { return t.In(WAT).Format("2006-01-02") }
func today() string            { return dayOf(time.Now()) }

// nextRef hands out the next reference number: KSF/MIN/2026/0007.
func nextRef(db *gorm.DB, kind string) (string, error) {
	year := time.Now().In(WAT).Year()
	var code string
	err := db.Transaction(func(tx *gorm.DB) error {
		c := model.Counter{Kind: kind, Year: year}
		if err := tx.Where("kind = ? AND year = ?", kind, year).FirstOrCreate(&c).Error; err != nil {
			return err
		}
		c.N++
		if err := tx.Model(&model.Counter{}).Where("id = ?", c.ID).Update("n", c.N).Error; err != nil {
			return err
		}
		code = fmt.Sprintf("KSF/%s/%d/%04d", kind, year, c.N)
		return nil
	})
	return code, err
}

// ---------------------------------------------------------------- people

type person struct {
	ID       uint
	Username string
	First    string
	Last     string
}

func (p person) Name() string { return strings.TrimSpace(p.First + " " + p.Last) }

func personName(db *gorm.DB, id uint) string {
	if id == 0 {
		return ""
	}
	var u userModel.Users
	if err := db.Select("id, firstname, lastname, user_name").First(&u, id).Error; err != nil {
		return "Someone"
	}
	return strings.TrimSpace(u.Firstname + " " + u.Lastname)
}

func activePeople(db *gorm.DB) []person {
	var us []userModel.Users
	db.Select("id, firstname, lastname, user_name").Where("status = ?", userModel.USER_STATUS_ACTIVE).Find(&us)
	out := make([]person, 0, len(us))
	for _, u := range us {
		out = append(out, person{ID: u.ID, Username: u.UserName, First: u.Firstname, Last: u.Lastname})
	}
	return out
}

func lev(a, b string) int {
	ra, rb := []rune(a), []rune(b)
	prev := make([]int, len(rb)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(ra); i++ {
		cur := make([]int, len(rb)+1)
		cur[0] = i
		for j := 1; j <= len(rb); j++ {
			cost := 1
			if ra[i-1] == rb[j-1] {
				cost = 0
			}
			cur[j] = min3(prev[j]+1, cur[j-1]+1, prev[j-1]+cost)
		}
		prev = cur
	}
	return prev[len(rb)]
}

func min3(a, b, c int) int {
	m := a
	if b < m {
		m = b
	}
	if c < m {
		m = c
	}
	return m
}

// score says how well a typed name matches a person (higher is better, 0 is no match). Typos are forgiven.
func score(query string, p person) int {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return 0
	}
	full := strings.ToLower(p.Name())
	user := strings.ToLower(p.Username)
	if q == full || q == user {
		return 100
	}
	if strings.Contains(full, q) || strings.Contains(user, q) {
		return 80
	}
	qt := strings.Fields(q)
	best := 0
	matched := 0
	for _, t := range qt {
		ok := false
		for _, nt := range strings.Fields(full + " " + user) {
			if nt == t || (len(t) >= 4 && lev(nt, t) <= 1) || (len(t) >= 6 && lev(nt, t) <= 2) {
				ok = true
				break
			}
		}
		if ok {
			matched++
		}
	}
	if matched == len(qt) && matched > 0 {
		best = 60 + matched
	} else if matched > 0 && len(qt) > 1 {
		best = 30 + matched
	}
	return best
}

// FindPeople returns the best matches for a typed name, best first (at most 5).
func FindPeople(query string) []person {
	db := dbh()
	type sc struct {
		p person
		s int
	}
	var all []sc
	for _, p := range activePeople(db) {
		if s := score(query, p); s > 0 {
			all = append(all, sc{p, s})
		}
	}
	sort.Slice(all, func(i, j int) bool { return all[i].s > all[j].s })
	out := []person{}
	for _, a := range all {
		if len(out) >= 5 {
			break
		}
		out = append(out, a.p)
	}
	return out
}

// resolveOne is the one person a typed name clearly means, or 0 when it is unknown or ambiguous.
func resolveOne(query string) (person, bool) {
	db := dbh()
	best, second := 0, 0
	var bp person
	for _, p := range activePeople(db) {
		s := score(query, p)
		if s > best {
			second, best, bp = best, s, p
		} else if s > second {
			second = s
		}
	}
	if best >= 60 && best > second {
		return bp, true
	}
	return person{}, false
}

// ---------------------------------------------------------------- notifications

func notify(userID uint, title, body, refType string, refID uint) {
	if userID == 0 {
		return
	}
	var r *uint
	if refID != 0 {
		r = &refID
	}
	_, _ = notificationsUsecase.CreateNotification(userID, notificationsModel.NotifOperationalUpdate, title, body, refType, r)
}

func secretaryIDs(db *gorm.DB) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT u.id FROM users u
		JOIN user_roles ur ON ur.user_id = u.id
		JOIN roles r ON r.id = ur.role_id AND r.name = ?
		WHERE u.deleted_at IS NULL AND u.status = ?`, string(userModel.ROLE_SECRETARIAT), userModel.USER_STATUS_ACTIVE).Scan(&ids)
	return ids
}

// audienceIDs works out who a circular, notice, letter or memo goes to: "all", "role:<name>", "operation:<id>" or
// "user:<id>[,<id>...]" (named people).
func audienceIDs(db *gorm.DB, audience string) ([]uint, string, error) {
	audience = strings.TrimSpace(strings.ToLower(audience))
	var ids []uint
	switch {
	case audience == "" || audience == "all":
		db.Raw(`SELECT id FROM users WHERE deleted_at IS NULL AND status = ?`, userModel.USER_STATUS_ACTIVE).Scan(&ids)
		return ids, "everyone", nil
	case strings.HasPrefix(audience, "role:"):
		name := strings.TrimPrefix(audience, "role:")
		db.Raw(`SELECT DISTINCT u.id FROM users u
			JOIN user_roles ur ON ur.user_id = u.id
			JOIN roles r ON r.id = ur.role_id AND r.name = ?
			WHERE u.deleted_at IS NULL AND u.status = ?`, name, userModel.USER_STATUS_ACTIVE).Scan(&ids)
		if len(ids) == 0 {
			return nil, "", fmt.Errorf("nobody holds the role %q", name)
		}
		return ids, "everyone with the role " + name, nil
	case strings.HasPrefix(audience, "operation:"):
		var opID uint
		fmt.Sscanf(strings.TrimPrefix(audience, "operation:"), "%d", &opID)
		if opID == 0 {
			return nil, "", errors.New("say which operation")
		}
		var name string
		db.Raw(`SELECT name FROM operations WHERE id = ?`, opID).Scan(&name)
		if name == "" {
			return nil, "", errors.New("that operation does not exist")
		}
		db.Raw(`SELECT DISTINCT u.id FROM users u WHERE u.deleted_at IS NULL AND u.status = ? AND
			(u.id IN (SELECT user_id FROM special_role_assignments WHERE operation_id = ?)
			 OR u.id IN (SELECT gideon_id FROM operations WHERE id = ? AND gideon_id > 0))`,
			userModel.USER_STATUS_ACTIVE, opID, opID).Scan(&ids)
		if len(ids) == 0 {
			return nil, "", fmt.Errorf("nobody is on %s yet", name)
		}
		return ids, "the people on " + name, nil
	case strings.HasPrefix(audience, "user:"):
		seen := map[uint]bool{}
		for _, part := range strings.Split(strings.TrimPrefix(audience, "user:"), ",") {
			var id uint
			if _, err := fmt.Sscanf(strings.TrimSpace(part), "%d", &id); err != nil || id == 0 {
				return nil, "", errors.New("say which people (user:<id>,<id>)")
			}
			seen[id] = true
		}
		list := make([]uint, 0, len(seen))
		for id := range seen {
			list = append(list, id)
		}
		sort.Slice(list, func(i, j int) bool { return list[i] < list[j] })
		db.Raw(`SELECT id FROM users WHERE deleted_at IS NULL AND status = ? AND id IN ?`, userModel.USER_STATUS_ACTIVE, list).Scan(&ids)
		if len(ids) != len(list) {
			return nil, "", errors.New("one of the people you chose cannot receive letters (not found or not active)")
		}
		sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
		return ids, fmt.Sprintf("%d named people", len(ids)), nil
	}
	return nil, "", errors.New("the audience must be all, role:<name>, operation:<id> or user:<id>,<id>")
}

// canSee: who may open a record with this confidentiality. Named people are given by the caller.
func canSee(actor userModel.Users, conf string, createdBy uint, named ...uint) bool {
	switch conf {
	case model.ConfAdminOnly:
		// "Admin only" now means the creator and the people named on the record.
		if actor.ID == createdBy {
			return true
		}
		for _, n := range named {
			if n == actor.ID {
				return true
			}
		}
		return false
	case model.ConfRestricted:
		if IsSecretary(actor) || actor.ID == createdBy {
			return true
		}
		for _, n := range named {
			if n == actor.ID {
				return true
			}
		}
		return false
	}
	return IsSecretary(actor)
}

func cleanConf(c string) string {
	switch strings.ToLower(strings.TrimSpace(c)) {
	case model.ConfRestricted:
		return model.ConfRestricted
	case model.ConfAdminOnly, "admin only":
		return model.ConfAdminOnly
	}
	return model.ConfNormal
}
