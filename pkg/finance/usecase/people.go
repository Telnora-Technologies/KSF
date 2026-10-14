package usecase

// The people picker for Finance screens (Give an advance, Record their report). It is Finance-only and shows
// the least possible: an id, a display name and role labels. Never a phone, email, username or photo.

import (
	"sort"
	"strings"

	userModel "github.com/ksf-service/pkg/users/model"
)

// PersonChoice is one person in the picker.
type PersonChoice struct {
	ID         uint     `json:"id"`
	Name       string   `json:"name"`
	RoleLabels []string `json:"role_labels"`
}

const (
	peopleDefaultLimit = 20
	peopleMaxLimit     = 50
)

var peopleRoleWords = map[string]string{
	"quick_response": "QRF", "access_control": "Access Control", "traffic_unit": "Traffic Unit",
	"crowd_control": "Crowd Control", "gideon": "Gideon", "admin": "Admin", "unit_head": "Unit Head",
}

func peopleRoleLabel(role string) string {
	if l, ok := peopleRoleWords[role]; ok {
		return l
	}
	w := strings.ReplaceAll(role, "_", " ")
	if w == "" {
		return w
	}
	return strings.ToUpper(w[:1]) + w[1:]
}

func likeEscape(s string) string {
	r := strings.NewReplacer("!", "!!", "%", "!%", "_", "!_")
	return r.Replace(s)
}

// SearchPeople lists active, non-deleted people whose first, last or other name or username contains every
// word of q (case-insensitive), sorted by name. limit defaults to 20 and is at most 50; offset pages through.
func SearchPeople(actor userModel.Users, q string, limit, offset int) ([]PersonChoice, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	if limit <= 0 {
		limit = peopleDefaultLimit
	}
	if limit > peopleMaxLimit {
		limit = peopleMaxLimit
	}
	if offset < 0 {
		offset = 0
	}
	db := dbh()
	// Soft-deleted rows are left out by the model; suspended or inactive accounts are left out here.
	tx := db.Model(&userModel.Users{}).Where("(status = ? OR status = '' OR status IS NULL)", userModel.USER_STATUS_ACTIVE)
	words := strings.Fields(strings.ToLower(trim(q, 80)))
	if len(words) > 5 {
		words = words[:5]
	}
	for _, w := range words {
		p := "%" + likeEscape(w) + "%"
		tx = tx.Where("(LOWER(firstname) LIKE ? ESCAPE '!' OR LOWER(lastname) LIKE ? ESCAPE '!' OR LOWER(othername) LIKE ? ESCAPE '!' OR LOWER(user_name) LIKE ? ESCAPE '!')", p, p, p, p)
	}
	var rows []userModel.Users
	if err := tx.Select("id, firstname, lastname, user_name").
		Order("LOWER(firstname), LOWER(lastname), id").Limit(limit).Offset(offset).Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]PersonChoice, 0, len(rows))
	ids := make([]uint, 0, len(rows))
	idx := map[uint]int{}
	for _, u := range rows {
		idx[u.ID] = len(out)
		ids = append(ids, u.ID)
		out = append(out, PersonChoice{ID: u.ID, Name: personName(u), RoleLabels: []string{}})
	}
	if len(ids) > 0 {
		var rr []struct {
			UserID uint
			Name   string
		}
		db.Table("user_roles AS ur").Select("ur.user_id AS user_id, r.name AS name").
			Joins("JOIN roles r ON r.id = ur.role_id").Where("ur.user_id IN ?", ids).Scan(&rr)
		seen := map[uint]map[string]bool{}
		for _, x := range rr {
			if seen[x.UserID] == nil {
				seen[x.UserID] = map[string]bool{}
			}
			l := peopleRoleLabel(x.Name)
			if l == "" || seen[x.UserID][l] {
				continue
			}
			seen[x.UserID][l] = true
			i := idx[x.UserID]
			out[i].RoleLabels = append(out[i].RoleLabels, l)
		}
		for i := range out {
			sort.Strings(out[i].RoleLabels)
		}
	}
	return out, nil
}
