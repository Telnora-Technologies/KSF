package usecase

import (
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operation_map/model"
	presenceUsecase "github.com/ksf-service/pkg/presence/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
)

// findPersonMaxResults caps one search so it cannot be used to list everybody.
const findPersonMaxResults = 10

// staleAfter: a position older than this is flagged, so nobody is sent to
// where somebody was an hour ago without being told it is old.
const staleAfter = 15 * time.Minute

// FindPerson answers "where is this person?" by name (or username). It follows
// the same visibility rules as the map:
//   - Admin and M&E: any active account;
//   - an operation's Gideon: the people on that running operation;
//   - a team lead: the people of the team(s) they lead on a running operation;
//   - everybody else: refused.
//
// A person outside the asker's reach is simply not found.
func FindPerson(actor userModel.Users, query string) ([]model.FoundPerson, error) {
	query = strings.ToLower(strings.TrimSpace(query))
	query = strings.NewReplacer("%", "", "_", "").Replace(query)
	if len([]rune(query)) < 2 {
		return nil, errors.New("type at least 2 letters of the name")
	}
	db := database.GetDB()
	like := "%" + query + "%"
	nameMatch := "(LOWER(CONCAT(users.firstname, ' ', users.lastname)) LIKE ? OR LOWER(users.user_name) LIKE ?)"

	// Who may be looked up, and the running-operation row to describe each by.
	type reach struct {
		UserID        uint
		Role          string
		OperationID   uint
		OperationName string
	}
	var reaches []reach
	allAccounts := userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING)

	if allAccounts {
		// Running-operation rows (roster and Gideons) for describing matches.
		if err := db.Raw(`SELECT sra.user_id AS user_id, sra.role AS role, op.id AS operation_id, op.name AS operation_name
			FROM special_role_assignments sra
			JOIN operations op ON op.id = sra.operation_id AND op.status = ?
			UNION ALL
			SELECT op.gideon_id, 'gideon', op.id, op.name FROM operations op WHERE op.status = ? AND op.gideon_id <> 0`,
			operationActive, operationActive).Scan(&reaches).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
	} else {
		// Operations the actor is Gideon of, and the (operation, role) teams they lead.
		type led struct {
			OperationID uint
			Role        string
		}
		var ledTeams []led
		if err := db.Raw(`SELECT sra.operation_id AS operation_id, sra.role AS role
			FROM special_role_assignments sra
			JOIN operations op ON op.id = sra.operation_id AND op.status = ?
			WHERE sra.user_id = ? AND sra.is_lead = true`, operationActive, actor.ID).Scan(&ledTeams).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		var gideonOps []uint
		if err := db.Table("operations").Where("gideon_id = ? AND status = ?", actor.ID, operationActive).Pluck("id", &gideonOps).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		if len(ledTeams) == 0 && len(gideonOps) == 0 {
			return nil, errors.New("only Admin, M&E, an operation's Gideon and team leads can search for a person")
		}
		if len(gideonOps) > 0 {
			var rows []reach
			if err := db.Raw(`SELECT sra.user_id AS user_id, sra.role AS role, op.id AS operation_id, op.name AS operation_name
				FROM special_role_assignments sra JOIN operations op ON op.id = sra.operation_id
				WHERE op.id IN ?`, gideonOps).Scan(&rows).Error; err != nil {
				return nil, exception.HandleDBError(err)
			}
			reaches = append(reaches, rows...)
		}
		for _, t := range ledTeams {
			var rows []reach
			if err := db.Raw(`SELECT sra.user_id AS user_id, sra.role AS role, op.id AS operation_id, op.name AS operation_name
				FROM special_role_assignments sra JOIN operations op ON op.id = sra.operation_id
				WHERE op.id = ? AND sra.role = ?`, t.OperationID, t.Role).Scan(&rows).Error; err != nil {
				return nil, exception.HandleDBError(err)
			}
			reaches = append(reaches, rows...)
		}
		if len(reaches) == 0 {
			return []model.FoundPerson{}, nil
		}
	}

	describe := map[uint]reach{}
	reachableIDs := make([]uint, 0, len(reaches))
	for _, r := range reaches {
		if _, ok := describe[r.UserID]; !ok {
			describe[r.UserID] = r
			reachableIDs = append(reachableIDs, r.UserID)
		}
	}

	type userRow struct {
		ID        uint
		Firstname string
		Lastname  string
		Username  string
		Latitude  *float64
		Longitude *float64
		Address   string
		UpdatedAt *time.Time
	}
	var users []userRow
	q := db.Table("users").Scopes(userModel.ActiveAccounts).
		Select("users.id AS id, users.firstname AS firstname, users.lastname AS lastname, users.user_name AS username, current_locations.latitude AS latitude, current_locations.longitude AS longitude, current_locations.address AS address, current_locations.updated_at AS updated_at").
		Joins("LEFT JOIN current_locations ON current_locations.id = users.current_location_id").
		Where(nameMatch, like, like)
	if !allAccounts {
		q = q.Where("users.id IN ?", reachableIDs)
	}
	if err := q.Order("users.firstname ASC").Limit(50).Scan(&users).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	online := presenceUsecase.OnlineSet()
	now := time.Now()
	out := make([]model.FoundPerson, 0, len(users))
	for _, u := range users {
		name := strings.TrimSpace(u.Firstname + " " + u.Lastname)
		if name == "" {
			name = u.Username
		}
		p := model.FoundPerson{UserID: u.ID, Name: name, Online: online[u.ID], Address: u.Address}
		if d, ok := describe[u.ID]; ok {
			p.Role, p.OperationID, p.OperationName = d.Role, d.OperationID, d.OperationName
		}
		if u.Latitude != nil && u.Longitude != nil && !(*u.Latitude == 0 && *u.Longitude == 0) {
			p.HasPosition = true
			p.Latitude, p.Longitude = u.Latitude, u.Longitude
			if u.UpdatedAt != nil {
				p.LastSeenAt = u.UpdatedAt
				mins := int(now.Sub(*u.UpdatedAt).Minutes())
				if mins < 0 {
					mins = 0
				}
				p.MinutesAgo = &mins
				p.Stale = now.Sub(*u.UpdatedAt) > staleAfter
			}
		}
		out = append(out, p)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Online != out[j].Online {
			return out[i].Online
		}
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	if len(out) > findPersonMaxResults {
		out = out[:findPersonMaxResults]
	}
	return out, nil
}
