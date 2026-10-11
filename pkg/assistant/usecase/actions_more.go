package usecase

// Four more things the Assistant can do for the Admin: send a broadcast, put a traffic officer on a
// parking zone, set an operation's venue pin, and put one person on several teams at once. Each is
// an ordinary flow: questions, a summary with warnings, Yes, and the same server function the
// normal screen uses (so the same rules, notifications and audit lines apply).

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	opUsecase "github.com/ksf-service/pkg/operations/usecase"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	srUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	tcUsecase "github.com/ksf-service/pkg/traffic_control/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	choiceSynonyms["audience"] = map[string][]string{
		"everyone":  {"everyone", "everybody", "all staff", "all users", "all people", "the whole organisation", "all of them"},
		"operation": {"operation", "roster", "everyone on", "whole operation"},
		"team":      {"team", "whole team", "the team"},
		"leads":     {"team leads", "all team leads", "team leaders", "the leads"},
	}
}

func rosterRoleOptions() []model.Option {
	out := make([]model.Option, 0, len(userModel.RosterGrantedRoles))
	for _, r := range userModel.RosterGrantedRoles {
		out = append(out, model.Option{Value: string(r), Label: roleLabel(string(r))})
	}
	return out
}

// rolesIn lists the teams named in a sentence, each once, in the order they appear.
func rolesIn(toks []string) []string {
	type hit struct {
		role string
		pos  int
	}
	best := map[string]hit{}
	for role, phrases := range choiceSynonyms["role"] {
		for _, p := range phrases {
			if pos, ok := findPhraseCareful(toks, strings.Fields(p)); ok {
				if h, seen := best[role]; !seen || pos < h.pos {
					best[role] = hit{role, pos}
				}
			}
		}
	}
	// "access control" also contains "access", "transport lead" contains "lead": a shorter team word
	// that sits inside a longer team name that was also found does not count twice.
	ordered := make([]hit, 0, len(best))
	for _, h := range best {
		ordered = append(ordered, h)
	}
	for i := 1; i < len(ordered); i++ {
		for j := i; j > 0 && ordered[j].pos < ordered[j-1].pos; j-- {
			ordered[j], ordered[j-1] = ordered[j-1], ordered[j]
		}
	}
	out := make([]string, 0, len(ordered))
	for _, h := range ordered {
		out = append(out, h.role)
	}
	return out
}

func rolesLabels(csv string) string {
	var out []string
	for _, r := range strings.Split(csv, ",") {
		if r = strings.TrimSpace(r); r != "" {
			out = append(out, roleLabel(r))
		}
	}
	return strings.Join(out, " and ")
}

// guessAudience reads who a broadcast is for.
func guessAudience(toks []string, opWords map[string]bool) (string, bool) {
	for _, p := range choiceSynonyms["audience"]["leads"] {
		if _, ok := findPhraseCareful(toks, strings.Fields(p)); ok {
			return "leads", true
		}
	}
	for _, p := range choiceSynonyms["audience"]["everyone"] {
		if _, ok := findPhraseCareful(toks, strings.Fields(p)); ok {
			return "everyone", true
		}
	}
	if len(opWords) > 0 {
		return "operation", true
	}
	if len(rolesIn(toks)) > 0 {
		return "team", true
	}
	return "", false
}

func zoneName(db *gorm.DB, id string) string {
	n, ok := num(id)
	if !ok {
		return "that zone"
	}
	var name string
	db.Table("parking_zones").Select("name").Where("id = ?", n).Scan(&name)
	if name == "" {
		return "that zone"
	}
	return name
}

func zoneOptions(db *gorm.DB, f fields) []model.Option {
	if !db.Migrator().HasTable("parking_zones") {
		return nil
	}
	var rows []struct {
		ID   uint
		Name string
	}
	db.Table("parking_zones").Select("id, name").Order("name").Limit(60).Scan(&rows)
	out := make([]model.Option, 0, len(rows))
	for _, r := range rows {
		out = append(out, model.Option{Value: idText(r.ID), Label: r.Name})
	}
	return out
}

// broadcastAudienceSize estimates how many active people a broadcast reaches.
func broadcastAudienceSize(db *gorm.DB, f fields) int {
	var n int64
	switch f["audience"] {
	case "everyone":
		db.Table("users").Where("deleted_at IS NULL AND status = ?", userModel.USER_STATUS_ACTIVE).Count(&n)
	case "operation":
		oid, _ := num(f["operation"])
		var ids []uint
		db.Table("special_role_assignments").Where("operation_id = ?", oid).Distinct().Pluck("user_id", &ids)
		var g uint
		db.Table("operations").Select("gideon_id").Where("id = ?", oid).Scan(&g)
		if g != 0 {
			ids = append(ids, g)
		}
		seen := map[uint]bool{}
		for _, id := range ids {
			seen[id] = true
		}
		return len(seen)
	case "team":
		var ids []uint
		db.Table("special_role_assignments").Where("role = ?", f["role"]).Distinct().Pluck("user_id", &ids)
		var perm []uint
		db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("roles.name = ?", f["role"]).Distinct().Pluck("user_roles.user_id", &perm)
		seen := map[uint]bool{}
		for _, id := range append(ids, perm...) {
			seen[id] = true
		}
		return len(seen)
	case "leads":
		var ids []uint
		db.Table("special_role_assignments").Where("is_lead = ?", true).Distinct().Pluck("user_id", &ids)
		return len(ids)
	}
	return int(n)
}

func audienceWords(db *gorm.DB, f fields) string {
	switch f["audience"] {
	case "everyone":
		return "everyone in the app"
	case "operation":
		return "everyone on " + opName(db, f["operation"])
	case "team":
		return "everyone in the " + roleLabel(f["role"]) + " team"
	case "leads":
		return "all current team leads"
	}
	return "nobody"
}

var coordsRe = regexp.MustCompile(`(-?\d{1,2}(?:\.\d+)?)\s*[,;/ ]\s*(-?\d{1,3}(?:\.\d+)?)`)

func parseCoords(v string) (float64, float64, error) {
	m := coordsRe.FindStringSubmatch(strings.TrimSpace(v))
	if m == nil {
		return 0, 0, errors.New("I could not read that. Type the latitude and longitude, for example 7.4855, 9.0596.")
	}
	lat, _ := strconv.ParseFloat(m[1], 64)
	lng, _ := strconv.ParseFloat(m[2], 64)
	if lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat == 0 && lng == 0) {
		return 0, 0, errors.New("That is not a real position. Latitude is between -90 and 90, longitude between -180 and 180.")
	}
	return lat, lng, nil
}

func moreActionFlows() []flowDef {
	activeOrScheduled := operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled)
	matchOps := opOptionsMany(opModel.OperationStatusActive, opModel.OperationStatusScheduled)
	return []flowDef{
		{
			ID: "send-broadcast", Title: "Send a broadcast message",
			Keywords: []string{"send a broadcast", "send broadcast", "broadcast", "send a message to", "message everyone", "tell everyone", "announce", "announcement", "notify everyone", "send everyone a message", "message the team"},
			Fields: []fieldDef{
				{Key: "audience", Kind: model.KindChoice, Prompt: "Who is it for?", Options: fixedOptions(
					model.Option{Value: "everyone", Label: "Everyone in the app"},
					model.Option{Value: "operation", Label: "Everyone on one operation"},
					model.Option{Value: "team", Label: "One whole team"},
					model.Option{Value: "leads", Label: "All team leads"},
				)},
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: activeOrScheduled, Match: matchOps,
					When: func(f fields) bool { return f["audience"] == "operation" }},
				{Key: "role", Kind: model.KindChoice, Prompt: "Which team?", Options: func(*gorm.DB, fields) []model.Option { return rosterRoleOptions() },
					When: func(f fields) bool { return f["audience"] == "team" }},
				{Key: "title", Kind: model.KindText, Prompt: "A short title? (optional)", Optional: true, SkipLabel: "Use a standard title", Check: checkName(80, "title")},
				{Key: "message", Kind: model.KindText, Prompt: "What should the message say?", Check: checkName(500, "message")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				title := f["title"]
				if title == "" || title == model.Skip {
					title = "Message from Admin"
				}
				return []string{
					"Send a message to " + audienceWords(db, f) + ".",
					"Title: " + title,
					"Message: " + f["message"],
					fmt.Sprintf("About %s will be notified.", peopleCount(broadcastAudienceSize(db, f))),
				}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				title := f["title"]
				if title == "" || title == model.Skip {
					title = "Message from Admin"
				}
				item := broadcastModel.Broadcast{Title: title, Type: "text", Message: f["message"]}
				switch f["audience"] {
				case "operation":
					oid, _ := num(f["operation"])
					item.Targets = []broadcastModel.BroadcastTarget{{OperationId: &oid}}
				case "team":
					role := f["role"]
					item.Targets = []broadcastModel.BroadcastTarget{{RoleName: &role}}
				case "leads":
					item.Targets = []broadcastModel.BroadcastTarget{{TeamLeadsOnly: true}}
				}
				item = broadcastUsecase.NewBroadcastFromRequest(item)
				if err := item.Validate(); err != nil {
					return result{}, err
				}
				if _, err := broadcastUsecase.BroadCastMessage(item, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The message was sent to " + audienceWords(db, f) + "."}}, nil
			},
		},
		{
			ID: "assign-zone-officer", Title: "Put a traffic officer on a parking zone",
			Keywords: []string{"assign officer to zone", "put officer on zone", "assign traffic officer", "zone officer", "assign to parking zone", "officer to zone", "put on parking zone", "assign officer to parking zone", "traffic officer to zone", "assign zone"},
			Fields: []fieldDef{
				{Key: "zone", Kind: model.KindChoice, Prompt: "Which parking zone?", Options: zoneOptions},
				{Key: "person", Kind: model.KindPerson, Prompt: "Which officer? Type a name to search."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{personName(db, f["person"]) + " will be assigned to " + zoneName(db, f["zone"]) + ".", "They are told. An officer covers one zone at a time, so any earlier zone of theirs ends."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				zid, _ := num(f["zone"])
				pid, _ := num(f["person"])
				if _, err := tcUsecase.AssignOfficerToZone(zid, pid, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + personName(db, f["person"]) + " is now on " + zoneName(db, f["zone"]) + "."}}, nil
			},
		},
		{
			ID: "set-venue-pin", Title: "Set an operation's venue pin",
			Keywords: []string{"set venue pin", "venue pin", "venue location", "pin the venue", "set venue coordinates", "set the location of", "venue radius", "geofence", "set venue location", "venue coordinates", "set the venue"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: activeOrScheduled, Match: matchOps},
				{Key: "coords", Kind: model.KindText, Prompt: "Where is the venue? Type its latitude and longitude, for example 7.4855, 9.0596.",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						lat, lng, err := parseCoords(v)
						if err != nil {
							return "", err
						}
						return fmt.Sprintf("%.6f, %.6f", lat, lng), nil
					}},
				{Key: "radius", Kind: model.KindText, Prompt: "How far around it still counts as at the venue, in metres? (20 to 5000)", Optional: true, SkipLabel: "Standard (150 m)",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						n, err := strconv.Atoi(strings.TrimSpace(strings.TrimSuffix(strings.ToLower(strings.TrimSpace(v)), "m")))
						if err != nil || n < int(opModel.MinVenueRadiusM) || n > int(opModel.MaxVenueRadiusM) {
							return "", fmt.Errorf("Type a whole number of metres between %d and %d.", opModel.MinVenueRadiusM, opModel.MaxVenueRadiusM)
						}
						return strconv.Itoa(n), nil
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				r := "the standard 150 m"
				if v := f["radius"]; v != "" && v != model.Skip {
					r = v + " m"
				}
				return []string{"Set the venue pin of " + opName(db, f["operation"]) + " to " + f["coords"] + ", with a radius of " + r + ".", "Check-in distance, the operation map and left-the-area alerts use it."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				oid, _ := num(f["operation"])
				lat, lng, err := parseCoords(f["coords"])
				if err != nil {
					return result{}, err
				}
				var op opModel.Operations
				if err := db.First(&op, oid).Error; err != nil {
					return result{}, errors.New("I could not find that operation")
				}
				op.VenueLatitude, op.VenueLongitude = &lat, &lng
				op.VenueRadiusM = nil
				if v := f["radius"]; v != "" && v != model.Skip {
					n, _ := strconv.Atoi(v)
					r := uint(n)
					op.VenueRadiusM = &r
				}
				op.ClearVenueLocation = false
				if err := op.Validate(); err != nil {
					return result{}, err
				}
				if _, err := opUsecase.UpdateOperation(oid, op, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The venue pin of “" + op.Name + "” is set."}}, nil
			},
		},
		{
			ID: "add-to-teams", Title: "Put a person on several teams at once",
			Keywords: []string{"add to teams", "several teams", "multiple teams", "both teams", "two teams", "add to both", "on two teams", "more than one team", "add to several teams"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: activeOrScheduled, Match: matchOps},
				{Key: "person", Kind: model.KindPerson, Prompt: "Who is joining? Type a name to search."},
				{Key: "roles", Kind: model.KindText, Prompt: "Which teams? List them, for example: traffic and surveillance.",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						var roles []string
						seen := map[string]bool{}
						for _, r := range strings.Split(v, ",") { // already normal: "traffic_unit,surveillance"
							r = strings.TrimSpace(r)
							for _, ok := range userModel.RosterGrantedRoles {
								if string(ok) == r && !seen[r] {
									seen[r] = true
									roles = append(roles, r)
								}
							}
						}
						if len(roles) == 0 {
							for _, r := range rolesIn(strings.Fields(normalise(v))) {
								if !seen[r] {
									seen[r] = true
									roles = append(roles, r)
								}
							}
						}
						if len(roles) == 0 {
							return "", errors.New("I did not recognise any team. Use names like traffic, surveillance, access control, crowd control or QRF.")
						}
						return strings.Join(roles, ","), nil
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Add " + personName(db, f["person"]) + " to " + opName(db, f["operation"]) + " in these teams: " + rolesLabels(f["roles"]) + ".", "They are told for each team they are added to."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				uid, _ := num(f["person"])
				oid, _ := num(f["operation"])
				var added, skipped []string
				for _, role := range strings.Split(f["roles"], ",") {
					req := srModel.CreateSpecialRoleAssignmentRequest{Role: srModel.SpecialRole(role), UserID: uid, OperationID: oid}
					if err := req.Validate(); err != nil {
						return result{}, err
					}
					if _, err := srUsecase.CreateSpecialRoleAssignment(req, actor); err != nil {
						skipped = append(skipped, roleLabel(role)+" ("+err.Error()+")")
						continue
					}
					added = append(added, roleLabel(role))
				}
				if len(added) == 0 {
					return result{}, errors.New("nothing was added: " + strings.Join(skipped, "; "))
				}
				msgs := []string{"Done. " + personName(db, f["person"]) + " is now on " + opName(db, f["operation"]) + " in: " + strings.Join(added, " and ") + "."}
				if len(skipped) > 0 {
					msgs = append(msgs, "Not added: "+strings.Join(skipped, "; ")+".")
				}
				return result{Messages: msgs}, nil
			},
		},
	}
}
