package usecase

// Slice B, incidents: list the open ones, see one in full, add a note, close, hand to another team.
// Escalating is deliberately not here (see the note above sbIncidentFlows).

import (
	"errors"
	"fmt"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	incidentUsecase "github.com/ksf-service/pkg/incident/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

// There is no "escalate" flow on purpose. "Escalate to Admin" is a push to the Admin, and the person
// asking IS the Admin, so it would only force the severity to critical and message themselves.
// "Escalate to QRF" is exactly what "hand it to a team" (adm-incident-reassign, team = QRF) does, so
// a second flow would be a duplicate with a worse name.

const sbOpenWhere = "archived = ? AND LOWER(status) IN ('open','in progress')"

var sbSeverityOptions = []model.Option{
	{Value: "any", Label: "Any severity"},
	{Value: "critical", Label: "Critical"},
	{Value: "high", Label: "High"},
	{Value: "moderate", Label: "Moderate"},
	{Value: "minor", Label: "Minor"},
}

func sbOpenIncidents(db *gorm.DB, severity string, opID uint, limit int) ([]incidentModel.Incident, int64) {
	q := db.Model(&incidentModel.Incident{}).Where(sbOpenWhere, false)
	if severity != "" && severity != "any" && severity != model.Skip {
		q = q.Where("LOWER(severity) = ?", severity)
	}
	if opID != 0 {
		q = q.Where("operation_id = ?", opID)
	}
	var total int64
	q.Session(&gorm.Session{}).Count(&total)
	var rows []incidentModel.Incident
	q.Session(&gorm.Session{}).Order("created_at DESC, id DESC").Limit(limit).Find(&rows)
	return rows, total
}

func sbIncidentTitle(in incidentModel.Incident) string {
	if t := strings.TrimSpace(in.Title); t != "" {
		return t
	}
	if t := strings.TrimSpace(in.Type); t != "" {
		return t
	}
	return "incident"
}

func sbIncidentOptions(limit int) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		rows, _ := sbOpenIncidents(db, "", 0, limit)
		out := make([]model.Option, 0, len(rows))
		for _, in := range rows {
			out = append(out, model.Option{
				Value: fmt.Sprintf("%d", in.ID),
				Label: fmt.Sprintf("#%d %s, %s, %s", in.ID, sbCut(sbIncidentTitle(in), 40), strings.ToLower(in.Severity), sbAgo(in.CreatedAt)),
			})
		}
		return out
	}
}

func sbIncidentField(prompt string) fieldDef {
	return fieldDef{Key: "incident", Kind: model.KindChoice, Prompt: prompt,
		Options: sbIncidentOptions(30), Match: sbIncidentOptions(100),
		Why: "Only incidents that are still open or in progress can be changed. A closed incident is a closed record."}
}

// sbReadIncident re-reads one incident straight from the database.
func sbReadIncident(db *gorm.DB, id string) (incidentModel.Incident, bool) {
	n, ok := num(id)
	if !ok {
		return incidentModel.Incident{}, false
	}
	var in incidentModel.Incident
	if err := db.First(&in, n).Error; err != nil {
		return incidentModel.Incident{}, false
	}
	return in, true
}

func sbIncRef(in incidentModel.Incident) string {
	return fmt.Sprintf("#%d (%s)", in.ID, sbCut(sbIncidentTitle(in), 50))
}

func sbIncidentLine(db *gorm.DB, in incidentModel.Incident) string {
	op := "no operation"
	if in.OperationId != nil {
		op = opName(db, idText(*in.OperationId))
	}
	who := "nobody yet"
	switch {
	case in.AssignedTo != 0:
		who = "assigned to " + sbUserName(db, in.AssignedTo)
	case in.EscalatedToQRF:
		who = "waiting in the QRF queue, nobody yet"
	case in.EscalatedRole != nil && *in.EscalatedRole != "":
		who = "waiting in the " + roleLabel(*in.EscalatedRole) + " queue, nobody yet"
	}
	return fmt.Sprintf("• #%d %s, %s, %s, %s, %s, %s, %s",
		in.ID, in.IncidentCode, sbCut(sbIncidentTitle(in), 40), strings.ToLower(in.Severity), strings.ToLower(in.Status), op, sbAgo(in.CreatedAt), who)
}

// sbIncidentPre reads "incident 12" / "#12" out of the sentence.
func sbIncidentPre(anyStatus bool) func(db *gorm.DB, text string, f fields) []string {
	return func(db *gorm.DB, text string, f fields) []string {
		id, ok := sbIDIn(text)
		if !ok {
			return nil
		}
		in, found := sbReadIncident(db, idText(id))
		if !found {
			return []string{"I could not find incident #" + idText(id) + "."}
		}
		if !anyStatus && !strings.EqualFold(in.Status, "open") && !strings.EqualFold(in.Status, "in progress") {
			return []string{"Incident #" + idText(id) + " is " + strings.ToLower(in.Status) + ", and a closed incident cannot be changed."}
		}
		f["incident"] = idText(id)
		return nil
	}
}

// sbIncidentError words the backend's refusals for a person who is not a developer.
func sbIncidentError(err error) error {
	if err == nil {
		return nil
	}
	m := err.Error()
	switch {
	case strings.Contains(m, "already closed"):
		return errors.New("that incident is already closed, and a closed incident cannot be reopened or changed")
	case strings.Contains(m, "your own report"):
		return errors.New("you filed this incident yourself, so the system will not let you hand it on. Another Admin or the reporter's team lead must do it")
	case strings.Contains(m, "incident not found") || strings.Contains(m, "not found"):
		return errors.New("I could not find that incident any more")
	}
	return err
}

// sbFollowFor offers the next steps for one open incident.
func sbFollowFor(in incidentModel.Incident) []model.Option {
	id := idText(uint(in.ID))
	given := map[string]string{"incident": id}
	return []model.Option{
		{Value: "adm-incident-detail", Label: fmt.Sprintf("See everything about #%d", in.ID), Flow: "adm-incident-detail", Fields: given},
		{Value: "adm-incident-note", Label: fmt.Sprintf("Add a note to #%d", in.ID), Flow: "adm-incident-note", Fields: given},
		{Value: "adm-incident-reassign", Label: fmt.Sprintf("Hand #%d to a team", in.ID), Flow: "adm-incident-reassign", Fields: given},
		{Value: "adm-incident-close", Label: fmt.Sprintf("Close #%d", in.ID), Flow: "adm-incident-close", Fields: given},
	}
}

func sbTeamLabel(team string) string {
	switch team {
	case "qrf":
		return "QRF"
	case "traffic":
		return "Traffic"
	}
	return roleLabel(team)
}

func lookupSBOpenIncidents(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	sev := f["severity"]
	var oid uint
	if f["operation"] != model.Skip && f["operation"] != "" {
		oid, _ = num(f["operation"])
	}
	rows, total := sbOpenIncidents(db, sev, oid, 15)
	what := "open incident(s)"
	if sev != "" && sev != "any" && sev != model.Skip {
		what = sev + " open incident(s)"
	}
	where := ""
	if oid != 0 {
		where = " on " + opName(db, idText(oid))
	}
	if len(rows) == 0 {
		return result{Messages: []string{"There are no " + what + where + " right now."}}, nil
	}
	msgs := []string{fmt.Sprintf("%d %s%s, newest first:", total, what, where)}
	for _, in := range rows {
		msgs = append(msgs, sbIncidentLine(db, in))
	}
	if total > int64(len(rows)) {
		msgs = append(msgs, fmt.Sprintf("…and %d more. Narrow it down by severity or operation to see them.", total-int64(len(rows))))
	}
	msgs = append(msgs, "Tap a button to act on the newest one, or tell me a number, for example “close incident 12”.")
	return result{Messages: msgs, Follow: sbFollowFor(rows[0])}, nil
}

func lookupSBIncidentDetail(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	n, _ := num(f["incident"])
	in, err := incidentUsecase.GetIncidentByIDFor(n, actor)
	if err != nil {
		return result{}, errors.New("I could not find that incident")
	}
	msgs := []string{fmt.Sprintf("Incident #%d, %s", in.ID, in.IncidentCode)}
	msgs = append(msgs, fmt.Sprintf("What: %s (%s). Severity: %s. Status: %s.", sbIncidentTitle(in), in.Type, strings.ToLower(in.Severity), in.Status))
	if d := strings.TrimSpace(in.Description); d != "" {
		msgs = append(msgs, "Description: "+sbCut(d, 300))
	}
	if in.CreatorId != 0 {
		msgs = append(msgs, fmt.Sprintf("Reported by %s, %s (%s).", sbUserName(db, in.CreatorId), sbAgo(in.CreatedAt), in.CreatedAt.Format("2 Jan 3:04 pm")))
	}
	if in.IncidentLocation != nil && strings.TrimSpace(in.IncidentLocation.Address) != "" {
		loc := in.IncidentLocation.Address
		if r := strings.TrimSpace(in.IncidentLocation.Region); r != "" {
			loc += ", " + r
		}
		msgs = append(msgs, "Where: "+loc)
	}
	if in.OperationId != nil {
		msgs = append(msgs, "Operation: "+opName(db, idText(*in.OperationId)))
	}
	switch {
	case in.AssignedTo != 0:
		msgs = append(msgs, "Assigned to: "+sbUserName(db, in.AssignedTo))
	case in.EscalatedToQRF:
		msgs = append(msgs, "Assigned to: nobody yet (waiting in the QRF queue).")
	case in.EscalatedRole != nil && *in.EscalatedRole != "":
		msgs = append(msgs, "Assigned to: nobody yet (waiting in the "+roleLabel(*in.EscalatedRole)+" queue).")
	default:
		msgs = append(msgs, "Assigned to: nobody yet.")
	}
	notes := 0
	last := ""
	for _, l := range strings.Split(in.Notes, "\n") {
		if strings.TrimSpace(l) != "" {
			notes++
			last = l
		}
	}
	line := fmt.Sprintf("Notes: %d entry(ies).", notes)
	if last != "" {
		line += " Latest: " + sbCut(last, 160)
	}
	msgs = append(msgs, line)
	if in.TimeAccepted != nil {
		msgs = append(msgs, "Accepted: "+in.TimeAccepted.In(timeutil.WAT).Format("2 Jan 3:04 pm"))
	}
	if in.TimeOnScene != nil {
		msgs = append(msgs, "On scene: "+in.TimeOnScene.In(timeutil.WAT).Format("2 Jan 3:04 pm"))
	}
	if in.TimeResolved != nil {
		msgs = append(msgs, fmt.Sprintf("Closed: %s as %s.", in.TimeResolved.In(timeutil.WAT).Format("2 Jan 3:04 pm"), strings.TrimSpace(in.ResolutionType)))
	}
	res := result{Messages: msgs}
	if strings.EqualFold(in.Status, "closed") {
		res.Messages = append(res.Messages, "It is closed, and a closed incident cannot be reopened.")
	} else {
		res.Follow = sbFollowFor(in)[1:]
	}
	return res, nil
}

func sbIncidentFlows() []flowDef {
	return []flowDef{
		{
			ID: "adm-incidents-open", Title: "Open incidents, newest first",
			Keywords: []string{"open incident list", "incident queue", "incidents waiting", "incidents needing action", "incidents still open", "which incidents are open", "incidents in progress", "unresolved incidents", "unclosed incidents", "incidents not closed", "incidents to close", "list the incidents", "incident list", "critical incidents", "high severity incidents", "which incidents need"},
			Fields: []fieldDef{
				{Key: "severity", Kind: model.KindChoice, Prompt: "Which severity?", Default: "any", Options: sbFixed(sbSeverityOptions...)},
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation? (or all of them)", Optional: true, SkipLabel: "All operations", Default: model.Skip,
					Options: operationOptions(), Match: opOptionsMany()},
			},
			Lookup: lookupSBOpenIncidents,
		},
		{
			ID: "adm-incident-detail", Title: "Everything about one incident",
			Keywords: []string{"incident details", "details of the incident", "show the incident", "tell me about the incident", "about incident", "open incident number", "show incident", "look up the incident", "see the incident", "incident detail"},
			Fields:   []fieldDef{sbIncidentField("Which incident?")},
			Pre:      sbIncidentPre(true),
			Lookup:   lookupSBIncidentDetail,
		},
		{
			ID: "adm-incident-note", Title: "Add a note to an incident",
			Keywords: []string{"add a note to the incident", "note on the incident", "incident note", "add incident note", "add a note to incident", "write a note on the incident", "note to the incident", "update the incident", "comment on the incident"},
			Fields: []fieldDef{
				sbIncidentField("Which incident should get the note?"),
				{Key: "inote", Kind: model.KindText, Prompt: "What should the note say?", Check: checkName(500, "note"),
					Why: "The note is added to the incident's record with the time, and everyone who can see the incident can read it."},
			},
			Pre: sbIncidentPre(false),
			Summary: func(db *gorm.DB, f fields) []string {
				in, _ := sbReadIncident(db, f["incident"])
				return []string{
					"Add a note to incident " + sbIncRef(in) + ", " + strings.ToLower(in.Severity) + ", " + strings.ToLower(in.Status) + ".",
					"Note: " + f["inote"],
					"It is stamped with the time and added below the earlier notes. Nothing is overwritten.",
				}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				id, _ := num(f["incident"])
				if _, err := incidentUsecase.AddIncidentNote(id, f["inote"], actor); err != nil {
					return result{}, sbIncidentError(err)
				}
				return result{Messages: []string{"Done. The note was added to incident #" + idText(id) + "."},
					Follow: sbFollowFor(incidentModel.Incident{ID: int(id)})[:1]}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				in, ok := sbReadIncident(db, f["incident"])
				if !ok {
					return []string{"Problem: I cannot find that incident any more."}
				}
				if !strings.Contains(in.Notes, f["inote"]) {
					return []string{"Problem: the incident's notes do not contain the note I just added."}
				}
				return []string{"the note is on incident #" + fmt.Sprintf("%d", in.ID) + " (" + strings.ToLower(in.Status) + ")."}
			},
		},
		{
			ID: "adm-incident-close", Title: "Close an incident",
			Keywords: []string{"close the incident", "close an incident", "close incident", "resolve the incident", "resolve incident", "mark the incident closed", "mark the incident resolved", "finish the incident", "end the incident", "incident is resolved"},
			Fields: []fieldDef{
				sbIncidentField("Which incident do you want to close?"),
				{Key: "resolution", Kind: model.KindChoice, Prompt: "How did it end?", Options: sbFixed(
					model.Option{Value: "Resolved", Label: "Resolved"},
					model.Option{Value: "Transferred", Label: "Transferred (handed to someone else)"},
					model.Option{Value: "False Alarm", Label: "False alarm"},
				), Why: "The way it ended is kept on the record and used in the reports."},
				{Key: "notes", Kind: model.KindText, Prompt: "A closing note: what happened in the end?", Check: checkName(500, "closing note"),
					Why: "It is added to the incident's notes with the time. The earlier notes stay."},
				{Key: "action", Kind: model.KindText, Prompt: "What action was taken? (optional)", Optional: true, SkipLabel: "Nothing to add", Check: checkName(300, "action taken")},
			},
			Pre: sbIncidentPre(false),
			Summary: func(db *gorm.DB, f fields) []string {
				in, _ := sbReadIncident(db, f["incident"])
				lines := []string{
					"Close incident " + sbIncRef(in) + ", " + strings.ToLower(in.Severity) + ", now " + strings.ToLower(in.Status) + ".",
					"How it ended: " + f["resolution"],
					"Closing note: " + f["notes"],
				}
				if v := f["action"]; v != "" && v != model.Skip {
					lines = append(lines, "Action taken: "+v)
				}
				if in.AssignedTo != 0 {
					lines = append(lines, "Warning: it is assigned to "+sbUserName(db, in.AssignedTo)+", who will see it closed.")
				}
				lines = append(lines, "Warning: a closed incident cannot be reopened. If something new happens, a new incident must be reported.", "The people following it are told it is closed.")
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				id, _ := num(f["incident"])
				action := f["action"]
				if action == model.Skip {
					action = ""
				}
				switch f["resolution"] {
				case "Resolved", "Transferred", "False Alarm":
				default:
					return result{}, errors.New("how the incident ended must be Resolved, Transferred or False Alarm")
				}
				if _, err := incidentUsecase.CloseIncident(id, f["resolution"], f["notes"], action, "", actor); err != nil {
					return result{}, sbIncidentError(err)
				}
				return result{Messages: []string{"Done. Incident #" + idText(id) + " is closed as " + f["resolution"] + ". It cannot be reopened."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				in, ok := sbReadIncident(db, f["incident"])
				if !ok {
					return []string{"Problem: I cannot find that incident any more."}
				}
				if !strings.EqualFold(in.Status, "closed") || in.ResolutionType != f["resolution"] {
					return []string{fmt.Sprintf("Problem: incident #%d shows as %s (%s), not closed as %s.", in.ID, in.Status, in.ResolutionType, f["resolution"])}
				}
				if !strings.Contains(in.Notes, f["notes"]) {
					return []string{"Problem: the incident is closed but the closing note is missing from its notes."}
				}
				return []string{fmt.Sprintf("incident #%d is Closed as %s, and the closing note is on the record.", in.ID, in.ResolutionType)}
			},
		},
		{
			ID: "adm-incident-reassign", Title: "Hand an incident to a team",
			Keywords: []string{"reassign the incident", "reassign incident", "reassign an incident", "hand the incident to", "hand incident to", "give the incident to", "send the incident to", "pass the incident to", "move the incident to", "escalate the incident", "escalate incident", "escalate an incident"},
			Fields: []fieldDef{
				sbIncidentField("Which incident do you want to hand over?"),
				{Key: "team", Kind: model.KindChoice, Prompt: "Which team should take it?", Options: sbFixed(
					model.Option{Value: "qrf", Label: "QRF"},
					model.Option{Value: "access_control", Label: "Access Control"},
					model.Option{Value: "crowd_control", Label: "Crowd Control"},
					model.Option{Value: "surveillance", Label: "Surveillance"},
					model.Option{Value: "traffic", Label: "Traffic"},
				), Why: "The incident goes into that team's shared queue. The first member who accepts it takes it."},
			},
			Pre: sbIncidentPre(false),
			Summary: func(db *gorm.DB, f fields) []string {
				in, _ := sbReadIncident(db, f["incident"])
				team := sbTeamLabel(f["team"])
				lines := []string{
					"Hand incident " + sbIncRef(in) + " to the " + team + " team.",
					"It goes into their shared queue with nobody assigned. Everyone with that role is told, and the first to accept it takes it.",
					"You cannot accept it yourself: as Admin you hand it on, and a team member accepts.",
				}
				if in.AssignedTo != 0 {
					lines = append(lines, "Warning: it is assigned to "+sbUserName(db, in.AssignedTo)+" now. That assignment is cleared.")
				}
				if in.CreatorId == actorOf(f).ID {
					lines = append(lines, "Warning: you reported this incident yourself, and the system refuses to let a reporter hand on their own report.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				id, _ := num(f["incident"])
				if _, err := incidentUsecase.ReassignIncidentToRole(id, f["team"], actor); err != nil {
					return result{}, sbIncidentError(err)
				}
				return result{Messages: []string{"Done. Incident #" + idText(id) + " is in the " + f["team"] + " queue, and that team has been told."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				in, ok := sbReadIncident(db, f["incident"])
				if !ok {
					return []string{"Problem: I cannot find that incident any more."}
				}
				inQueue := false
				if f["team"] == "qrf" {
					inQueue = in.EscalatedToQRF
				} else {
					inQueue = in.EscalatedRole != nil && *in.EscalatedRole == f["team"]
				}
				if !inQueue || in.AssignedTo != 0 {
					return []string{fmt.Sprintf("Problem: incident #%d does not show as waiting in the %s queue with nobody assigned.", in.ID, f["team"])}
				}
				return []string{fmt.Sprintf("incident #%d is waiting in the %s queue with nobody assigned.", in.ID, f["team"])}
			},
		},
		{
			ID: "adm-incident-reopen", Title: "Can a closed incident be reopened?",
			Keywords: []string{"reopen the incident", "reopen incident", "reactivate the incident", "reactivate incident", "open the closed incident", "undo closing the incident", "undo the incident close"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{
					"No. A closed incident cannot be reopened: that is a rule of the system, so the record of what happened stays trustworthy.",
					"If something new happens, report a new incident. You can still read a closed incident, and I can show you its details.",
				}}, nil
			},
		},
	}
}

func init() { sbAppend(sbIncidentFlows()...) }
