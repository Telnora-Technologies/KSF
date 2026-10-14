package usecase

// "Activity": what was done around the operation. Built from the shared audit log (only lines that are about this
// operation) and from records that carry the operation's id. Each source that cannot be read is left out and the
// summary says so; it never stops the rest of the record.
//
// Kinds used (the "kind" of an activity row, also the filter value):
//
//	operation_change      the operation was created, edited, started, ended, archived, cancelled, reactivated...
//	roster_added          a person was added to the roster          roster_removed     a person was taken off
//	team_lead_set         a team lead was named                     team_lead_removed  a team lead was unset
//	gideon_removed        the Gideon was removed
//	incident_closed / incident_note / incident_released / incident_reassigned   Admin-side incident handling
//	broadcast_sent        a broadcast addressed to the operation
//	shift_scheduled       a shift was planned for the operation     shift_missed       a planned check-in never happened
//	rule_triggered        an alert rule fired about the operation
//	equipment_issue / equipment_return / equipment_lost / equipment_writeoff / equipment_adjust / equipment_undo
//	equipment_requested   equipment was asked for                   equipment_request_decided   the store decided
//	roll_call_taken       a roll call was started                   roll_call_closed   it was closed
//	transport_program_planned   a transport programme was linked to the operation
//	group_chat_opened     a group chat was made for the operation
//	check_refused         a check-in or check-out was refused (outside the venue, weak signal, wrong phone...)
//	audit_<action>        any other audit line that names the operation

import (
	"fmt"
	"log"
	"sort"
	"strconv"
	"strings"
	"time"

	attModel "github.com/ksf-service/pkg/attendance/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	"github.com/ksf-service/pkg/opsrecord/repository"
	shModel "github.com/ksf-service/pkg/shifts/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func (b *builder) activityRows() ([]Row, error) {
	var rows []Row
	b.optional("the audit log", func() error { r, e := b.auditRows(); rows = append(rows, r...); return e })
	b.optional("broadcasts", func() error { r, e := b.broadcastRows(); rows = append(rows, r...); return e })
	b.optional("shifts", func() error { r, e := b.shiftRows(); rows = append(rows, r...); return e })
	b.optional("alert rules", func() error { r, e := b.ruleRows(); rows = append(rows, r...); return e })
	b.optional("equipment", func() error { r, e := b.equipmentRows(); rows = append(rows, r...); return e })
	b.optional("roll calls", func() error { r, e := b.rollCallRows(); rows = append(rows, r...); return e })
	b.optional("transport", func() error { r, e := b.transportRows(); rows = append(rows, r...); return e })
	b.optional("group chats", func() error { r, e := b.chatRows(); rows = append(rows, r...); return e })
	b.optional("refused check-ins", func() error { r, e := b.attemptRows(); rows = append(rows, r...); return e })
	return rows, nil
}

func (b *builder) optional(label string, fn func() error) {
	if err := fn(); err != nil {
		log.Println("opsrecord: could not read", label+":", err)
		b.note("Some " + label + " could not be read, so they are left out of the activity list.")
	}
}

// ---------------------------------------------------------------- the audit log

var auditKinds = map[string][3]string{ // action -> kind, source, title
	"operation":         {"operation_change", "Operation", "The operation was changed"},
	"roster_add":        {"roster_added", "Roster", "Someone was added to the roster"},
	"roster_remove":     {"roster_removed", "Roster", "Someone was taken off the roster"},
	"roster_lead_set":   {"team_lead_set", "Roster", "A team lead was named"},
	"roster_lead_unset": {"team_lead_removed", "Roster", "A team lead was removed"},
	"gideon_removed":    {"gideon_removed", "Operation", "The Gideon was removed"},
	"incident_close":    {"incident_closed", "Incidents", "An incident was closed"},
	"incident_note":     {"incident_note", "Incidents", "A note was added to an incident"},
	"incident_release":  {"incident_released", "Incidents", "An incident was released back to the queue"},
	"incident_reassign": {"incident_reassigned", "Incidents", "An incident was handed to another team"},
}

// skippedAudit are lines that are about reading the record, not about the operation itself.
var skippedAudit = map[string]bool{"opsrecord": true, "operation_export": true, "incident_export": true}

// Finance is private to the Steward: no line of its trail, and no line about money, is ever shown here. The shared
// audit log does not hold Finance lines at all; this is a second lock in case one ever appears.
var financeActions = map[string]bool{
	"advance_given": true, "advance_retirement": true, "advance_retired": true, "advance_sent_back": true, "advance_confirmed": true,
	"budget_created": true, "budget_changed": true, "allocation": true, "allocation_received": true, "income": true, "payment": true,
	"receipt_replaced": true, "receipt_added": true, "transfer": true, "reversal": true, "cash_count": true, "bank_check": true,
	"document_issued": true,
}

var financeWords = []string{"finance", "steward", "naira", "₦", " ngn", "ledger", "petty cash", "voucher", "cash count", "bank check"}

// isFinanceAudit says whether an audit line belongs to Finance. The operation's own name is taken out of the text first, so an
// operation that happens to be called "Finance Retreat" is not hidden.
func isFinanceAudit(action, details, opName string) bool {
	a := strings.ToLower(action)
	if financeActions[a] || strings.Contains(a, "financ") || strings.Contains(a, "steward") || strings.HasPrefix(a, "fin_") {
		return true
	}
	d := strings.ToLower(details)
	if opName != "" {
		d = strings.ReplaceAll(d, strings.ToLower(opName), "")
	}
	for _, w := range financeWords {
		if strings.Contains(d, w) {
			return true
		}
	}
	return false
}

func (b *builder) auditAboutOperation(a userModel.Audit, codes []string) bool {
	d := a.Details
	n := b.op.Name
	if strings.HasSuffix(d, ": "+n) || strings.Contains(d, "operation: "+n+" to gideon: ") || strings.Contains(d, strconv.Quote(n)) {
		return true
	}
	if strings.HasPrefix(a.Action, "incident") {
		for _, c := range codes {
			if c != "" && strings.Contains(d, c) {
				return true
			}
		}
	}
	return false
}

func (b *builder) auditRows() ([]Row, error) {
	var until *time.Time
	if b.op.Status != "active" && b.op.Status != "scheduled" {
		u := b.winEnd.Add(30 * 24 * time.Hour)
		if b.op.UpdatedAt.After(u) {
			u = b.op.UpdatedAt.Add(24 * time.Hour)
		}
		until = &u
	}
	list, err := repository.AuditForOperation(b.op, until)
	if err != nil {
		return nil, err
	}
	incs, err := repository.Incidents(b.op.ID)
	if err != nil {
		return nil, err
	}
	codes := make([]string, 0, len(incs))
	for _, in := range incs {
		codes = append(codes, in.IncidentCode)
	}
	var rows []Row
	for _, a := range list {
		if skippedAudit[a.Action] || isFinanceAudit(a.Action, a.Details, b.op.Name) || !b.auditAboutOperation(a, codes) {
			continue
		}
		k, ok := auditKinds[a.Action]
		kind, source, title := "audit_"+a.Action, "Audit log", "Recorded in the audit log"
		if ok {
			kind, source, title = k[0], k[1], k[2]
		}
		people := []uint{a.UserId}
		if a.TargetUserId != nil {
			people = append(people, *a.TargetUserId)
		}
		rows = append(rows, Row{Cat: "activity", Kind: kind, ID: fmt.Sprintf("activity:audit:%d", a.ID), At: a.CreatedAt,
			People: people, Title: title, Detail: a.Details, RefType: "audit", RefID: a.ID,
			Extra: map[string]interface{}{"action": a.Action, "source": source, "description": a.Details}})
	}
	return rows, nil
}

// ---------------------------------------------------------------- other sources

func act(kind, source string, id string, at time.Time, people []uint, title, detail, severity, status, refType string, refID uint, action string) Row {
	return Row{Cat: "activity", Kind: kind, ID: "activity:" + id, At: at, People: people, Title: title, Detail: detail,
		Severity: severity, Status: status, RefType: refType, RefID: refID,
		Extra: map[string]interface{}{"action": action, "source": source, "description": detail}}
}

func (b *builder) broadcastRows() ([]Row, error) {
	list, err := repository.BroadcastsForOperation(b.op.ID)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, x := range list {
		sev := ""
		if x.Type == "emergency" {
			sev = "critical"
		}
		rows = append(rows, act("broadcast_sent", "Broadcasts", fmt.Sprintf("broadcast:%d", x.ID), x.CreatedAt, []uint{x.CreatorId},
			"Broadcast sent: "+x.Title, x.Message, sev, "", "broadcast", x.ID, "broadcast"))
	}
	return rows, nil
}

func (b *builder) shiftRows() ([]Row, error) {
	list, err := repository.Shifts(b.op.ID)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, s := range list {
		var who uint
		if s.AssignedPersonnelId != nil {
			who = *s.AssignedPersonnelId
		}
		people := []uint{who, s.CreatorId}
		detail := atLocal(s.StartTime) + " to " + atLocal(s.EndTime)
		if s.DutyLocation != "" {
			detail += " at " + s.DutyLocation
		}
		rows = append(rows, act("shift_scheduled", "Shifts", fmt.Sprintf("shift:%d", s.ID), s.CreatedAt, people,
			"A shift was planned", detail, "", s.Status, "shift", s.ID, "shift"))
		if s.Status == shModel.ShiftStatusMissedCheckIn {
			rows = append(rows, act("shift_missed", "Shifts", fmt.Sprintf("shift-missed:%d", s.ID), s.StartTime, people,
				"A planned check-in did not happen", detail, "moderate", s.Status, "shift", s.ID, "shift"))
		}
	}
	return rows, nil
}

func (b *builder) ruleRows() ([]Row, error) {
	incs, err := repository.Incidents(b.op.ID)
	if err != nil {
		return nil, err
	}
	var incIDs []uint
	for _, in := range incs {
		incIDs = append(incIDs, uint(in.ID))
	}
	att, err := repository.Attendance(b.op.ID)
	if err != nil {
		return nil, err
	}
	seen := map[uint]bool{}
	var userIDs []uint
	for _, a := range att {
		if !seen[a.UserId] {
			seen[a.UserId] = true
			userIDs = append(userIDs, a.UserId)
		}
	}
	logs, err := repository.RuleLogs(incIDs, userIDs, b.winStart, b.winEnd)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, l := range logs {
		name := "An alert rule"
		if l.Trigger != nil && l.Trigger.Name != "" {
			name = l.Trigger.Name
		}
		var who uint
		if l.RelatedUserID != nil {
			who = *l.RelatedUserID
		}
		rows = append(rows, act("rule_triggered", "Alert rules", fmt.Sprintf("rule:%d", l.ID), l.CreatedAt, []uint{who},
			"Alert rule fired: "+name, l.Details, "", "", "rule_log", l.ID, "rule_triggered"))
	}
	return rows, nil
}

func (b *builder) equipmentRows() ([]Row, error) {
	moves, err := repository.InventoryMoves(b.op.ID)
	if err != nil {
		return nil, err
	}
	reqs, err := repository.InventoryRequests(b.op.ID)
	if err != nil {
		return nil, err
	}
	var itemIDs []uint
	for _, m := range moves {
		itemIDs = append(itemIDs, m.ItemID)
	}
	items, err := repository.InventoryItems(itemIDs)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, m := range moves {
		it := items[m.ItemID]
		name := it.Name
		if name == "" {
			name = "an item"
		}
		verb := map[string]string{invModel.MoveIssue: "issued", invModel.MoveReturn: "returned", invModel.MoveLost: "lost",
			invModel.MoveWriteOff: "written off", invModel.MoveAdjust: "adjusted", invModel.MoveUndo: "move undone"}[m.Kind]
		if verb == "" {
			verb = m.Kind
		}
		qty := m.Quantity
		if qty < 0 {
			qty = -qty
		}
		title := fmt.Sprintf("Equipment %s: %d x %s", verb, qty, name)
		detail := strings.TrimSpace(strings.Join(nonEmpty(m.Note, ifs(m.Condition != "", "Condition: "+m.Condition)), ". "))
		who := m.ActorID
		if m.HolderType == invModel.HolderUser && m.HolderID != 0 {
			who = m.HolderID
		}
		rows = append(rows, act("equipment_"+m.Kind, "Equipment",
			fmt.Sprintf("move:%d", m.ID), m.CreatedAt, []uint{who, m.ActorID}, title, detail, "", "", "inventory_move", m.ID, "equipment"))
	}
	for _, r := range reqs {
		rows = append(rows, act("equipment_requested", "Equipment", fmt.Sprintf("invreq:%d", r.ID), r.CreatedAt, []uint{r.RequesterID},
			"Equipment was asked for", r.Note, "", r.Status, "inventory_request", r.ID, "equipment_request"))
		if r.DecidedAt != nil {
			rows = append(rows, act("equipment_request_decided", "Equipment", fmt.Sprintf("invreq-decided:%d", r.ID), *r.DecidedAt,
				[]uint{r.DecidedByID, r.RequesterID}, "The equipment request was decided: "+r.Status, r.DecisionNote, "", r.Status, "inventory_request", r.ID, "equipment_request"))
		}
	}
	return rows, nil
}

func ifs(ok bool, s string) string {
	if ok {
		return s
	}
	return ""
}

func (b *builder) rollCallRows() ([]Row, error) {
	list, err := repository.RollCalls(b.op.ID)
	if err != nil {
		return nil, err
	}
	var ids []uint
	for _, r := range list {
		ids = append(ids, r.ID)
	}
	counts, err := repository.RollCallCounts(ids)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, r := range list {
		var parts []string
		keys := make([]string, 0, len(counts[r.ID]))
		for k := range counts[r.ID] {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			parts = append(parts, fmt.Sprintf("%s %d", k, counts[r.ID][k]))
		}
		detail := "Roll call for " + r.Day
		if len(parts) > 0 {
			detail += ": " + strings.Join(parts, ", ")
		}
		rows = append(rows, act("roll_call_taken", "Roll calls", fmt.Sprintf("rollcall:%d", r.ID), r.CreatedAt, []uint{r.TakenBy},
			"Roll call: "+r.Title, detail, "", r.Status, "roll_call", r.ID, "roll_call"))
		if r.ClosedAt != nil {
			rows = append(rows, act("roll_call_closed", "Roll calls", fmt.Sprintf("rollcall-closed:%d", r.ID), *r.ClosedAt, []uint{r.TakenBy},
				"Roll call closed: "+r.Title, detail, "", r.Status, "roll_call", r.ID, "roll_call"))
		}
	}
	return rows, nil
}

func (b *builder) transportRows() ([]Row, error) {
	list, err := repository.TransportPrograms(b.op.ID)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, p := range list {
		detail := fmt.Sprintf("Pick-up %s, return %s.", p.PickupWindow, p.ReturnWindow)
		rows = append(rows, act("transport_program_planned", "Transport", fmt.Sprintf("transport:%d", p.ID), p.CreatedAt, []uint{p.CreatorId},
			"Transport programme planned: "+p.Name, detail, "", string(p.Status), "transport_program", p.ID, "transport"))
	}
	return rows, nil
}

func (b *builder) chatRows() ([]Row, error) {
	list, err := repository.GroupChats(b.op.ID)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, c := range list {
		name := c.Name
		if name == "" {
			name = "(no name)"
		}
		rows = append(rows, act("group_chat_opened", "Chat", fmt.Sprintf("chat:%d", c.ID), c.CreatedAt, []uint{c.CreatedByID},
			"Group chat opened: "+name, "", "", "", "chat", c.ID, "chat"))
	}
	return rows, nil
}

var refusalWords = map[string]string{
	attModel.ReasonOutside: "outside the venue", attModel.ReasonWeakSignal: "weak GPS signal", attModel.ReasonMockLocation: "fake location",
	attModel.ReasonWrongPhone: "a different phone", attModel.ReasonNoUnlock: "phone lock not confirmed",
}

func (b *builder) attemptRows() ([]Row, error) {
	list, err := repository.CheckAttempts(b.op.ID)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, a := range list {
		what := "check-in"
		if a.Kind == "out" {
			what = "check-out"
		}
		why := refusalWords[a.Reason]
		if why == "" {
			why = a.Reason
		}
		rows = append(rows, act("check_refused", "Check-in", fmt.Sprintf("attempt:%d", a.ID), a.CreatedAt, []uint{a.UserId},
			"A "+what+" was refused ("+why+")", a.Message, "", "", "check_attempt", a.ID, "check_refused"))
	}
	return rows, nil
}
