package usecase

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func timeutilWAT() *time.Location { return timeutil.WAT }

// ---------------------------------------------------------------- lines like "vest 20, radio 5"

var segmentSplit = regexp.MustCompile(`\s*(?:,|;|\band\b|\n)\s*`)

// splitSegments breaks "vest 20, radio 5 and torch 10" into its parts.
func splitSegments(text string) []string {
	var out []string
	for _, s := range segmentSplit.Split(strings.ToLower(text), -1) {
		if strings.TrimSpace(s) != "" {
			out = append(out, s)
		}
	}
	return out
}

// checkLines reads "vest 20, radio 5" and keeps it as "Vest:20;Radio:5".
func checkLines(db *gorm.DB, v string, _ fields) (string, error) {
	items := activeItems(db)
	var parts []string
	for _, seg := range splitSegments(v) {
		toks := strings.Fields(normalise(seg))
		m, ok := findItemIn(items, toks)
		if !ok {
			return "", fmt.Errorf("I did not find an item in “%s”. Type like: vest 20, radio 5", strings.TrimSpace(seg))
		}
		q := quantityNear(toks, m)
		if q == 0 || m.Code {
			q = 1
		}
		parts = append(parts, fmt.Sprintf("%s:%d", m.Name, q))
	}
	if len(parts) == 0 {
		return "", fmt.Errorf("Please type what you need, like: vest 20, radio 5")
	}
	return strings.Join(parts, ";"), nil
}

func parseLineText(s string) []invUsecase.LineIn {
	var out []invUsecase.LineIn
	for _, p := range strings.Split(s, ";") {
		kv := strings.SplitN(p, ":", 2)
		if len(kv) != 2 {
			continue
		}
		n, _ := strconv.Atoi(kv[1])
		out = append(out, invUsecase.LineIn{Name: kv[0], Quantity: n})
	}
	return out
}

// ---------------------------------------------------------------- counts like "vest 40, cone 12"

func countNear(toks []string, m invMatch) (int, bool) {
	for i, t := range toks {
		if i >= m.Start && i < m.Start+m.Len {
			continue
		}
		if n, ok := tokenNumber(t); ok {
			return n, true
		}
	}
	return 0, false
}

func checkCounts(db *gorm.DB, v string, _ fields) (string, error) {
	items := activeItems(db)
	var parts []string
	for _, seg := range splitSegments(v) {
		toks := strings.Fields(normalise(seg))
		m, ok := findItemIn(items, toks)
		if !ok {
			return "", fmt.Errorf("I did not find an item in “%s”. Type like: vest 40, cone 12", strings.TrimSpace(seg))
		}
		if m.Kind != invModel.KindCounted {
			return "", fmt.Errorf("%s is followed one by one, so it is not counted here", m.Label)
		}
		n, has := countNear(toks, m)
		if !has {
			return "", fmt.Errorf("How many %s did you count?", m.Name)
		}
		parts = append(parts, fmt.Sprintf("%s:%d", m.Name, n))
	}
	if len(parts) == 0 {
		return "", fmt.Errorf("Please type what you counted, like: vest 40, cone 12")
	}
	return strings.Join(parts, ";"), nil
}

func parseCountText(s string) []invUsecase.CountIn {
	var out []invUsecase.CountIn
	for _, p := range strings.Split(s, ";") {
		kv := strings.SplitN(p, ":", 2)
		if len(kv) != 2 {
			continue
		}
		n, _ := strconv.Atoi(kv[1])
		out = append(out, invUsecase.CountIn{Name: kv[0], Counted: n})
	}
	return out
}

func stockTakeSummary(db *gorm.DB, f fields) []string {
	diffs, err := invUsecase.PreviewCount(parseCountText(f["counts"]))
	if err != nil {
		return []string{err.Error()}
	}
	lines := []string{"Compare your count with the records:"}
	changes := 0
	for _, d := range diffs {
		lines = append(lines, fmt.Sprintf("• %s: counted %d, records say %d: %s", d.Name, d.Counted, d.Expected, d.Explain))
		if d.Difference != 0 {
			changes++
		}
	}
	if changes == 0 {
		return append(lines, "Everything matches. Nothing will change.")
	}
	return append(lines, fmt.Sprintf("If you say Yes, the records for %d item(s) are corrected to your count (each correction is recorded, nothing is overwritten).", changes))
}

// ---------------------------------------------------------------- option lists (no role needed: read-only lists)

func requestLabel(db *gorm.DB, id uint) string {
	var r invModel.Request
	if err := db.First(&r, id).Error; err != nil {
		return "that request"
	}
	var lines []invModel.RequestLine
	db.Where("request_id = ?", id).Order("id").Find(&lines)
	parts := make([]string, 0, len(lines))
	for _, l := range lines {
		parts = append(parts, fmt.Sprintf("%d %s", l.Quantity, l.Name))
	}
	var op, who string
	db.Table("operations").Select("name").Where("id = ?", r.OperationID).Scan(&op)
	who = personName(db, idText(r.RequesterID))
	label := fmt.Sprintf("%s for %s, asked by %s", strings.Join(parts, ", "), op, who)
	if r.Note != "" {
		label += " (" + r.Note + ")"
	}
	return label
}

func requestOptions(db *gorm.DB, f fields) []model.Option {
	if !db.Migrator().HasTable("inventory_requests") {
		return nil
	}
	var rs []invModel.Request
	db.Where("status = ?", invModel.ReqRequested).Order("id").Limit(20).Find(&rs)
	out := make([]model.Option, 0, len(rs))
	for _, r := range rs {
		out = append(out, model.Option{Value: idText(r.ID), Label: "#" + idText(r.ID) + ": " + requestLabel(db, r.ID)})
	}
	return out
}

func kitOptions(db *gorm.DB, f fields) []model.Option {
	if !db.Migrator().HasTable("inventory_kits") {
		return nil
	}
	var ks []invModel.Kit
	db.Order("name").Limit(30).Find(&ks)
	out := make([]model.Option, 0, len(ks))
	for _, k := range ks {
		out = append(out, model.Option{Value: k.Name, Label: k.Name})
	}
	return out
}

func kitSummary(db *gorm.DB, f fields) []string {
	plan, err := invUsecase.PreviewKit(f["kit"], opID(f), nil)
	if err != nil {
		return []string{err.Error()}
	}
	lines := []string{fmt.Sprintf("Issue the %s to %s on %s:", plan.Kit, peopleCount(plan.People), opName(db, f["operation"]))}
	for _, n := range plan.Need {
		lines = append(lines, fmt.Sprintf("• %d %s", n.Quantity, n.Name))
	}
	if len(plan.Short) > 0 {
		lines = append(lines, "Warning: not enough in the store: "+strings.Join(plan.Short, "; ")+". Nothing will be issued until stock is added.")
	} else {
		lines = append(lines, "Each person is asked to confirm what they received. One Undo reverses all of it.")
	}
	return lines
}

func chaseSummary(db *gorm.DB, f fields) []string {
	res, err := invUsecase.PreviewCollect(opID(f))
	if err != nil {
		return []string{err.Error()}
	}
	lines := []string{res.Message}
	if res.Out == 0 {
		return append(lines, "Nothing to chase.")
	}
	if len(res.People) > 0 {
		lines = append(lines, "Still holding: "+strings.Join(res.People, ", ")+".")
	}
	return append(lines, "I will message each of them, report overdue items to their team lead, and tell the Gideon what the operation still holds.")
}

// ---------------------------------------------------------------- look-up bodies

func inventoryAttention(actor userModel.Users) (result, error) {
	a, err := invUsecase.AttentionNow(actor)
	if err != nil {
		return result{}, err
	}
	var msgs []string
	var follow []model.Option
	if a.Requests > 0 {
		msgs = append(msgs, fmt.Sprintf("• %d equipment request(s) are waiting for your decision.", a.Requests))
		follow = append(follow, model.Option{Value: "decide", Label: "Decide the requests", Flow: "inv-decide"})
	}
	for _, l := range a.Low {
		msgs = append(msgs, fmt.Sprintf("• %s is low: %s.", l.Name, l.Reason))
	}
	for _, h := range a.Overdue {
		msgs = append(msgs, fmt.Sprintf("• %s has %d %s overdue (was due %s).", h.HolderName, h.Quantity, h.ItemCode, h.DueAt.Format("2 Jan")))
	}
	for _, s := range a.Service {
		msgs = append(msgs, fmt.Sprintf("• %s is %s.", s.Name, s.Reason))
	}
	for _, d := range a.Damaged {
		msgs = append(msgs, fmt.Sprintf("• %s is damaged.", d.Name))
	}
	if p, err := invUsecase.Patterns(actor); err == nil {
		for _, line := range p {
			msgs = append(msgs, "• "+line)
		}
	}
	if len(msgs) == 0 {
		return result{Messages: []string{"Nothing in the store needs your attention right now."}}, nil
	}
	return result{Messages: append([]string{fmt.Sprintf("%d thing(s) need your attention:", len(msgs))}, msgs...), Follow: follow}, nil
}

func stockLookup(actor userModel.Users, what string) (result, error) {
	items, err := invUsecase.ListItems(actor, what, "")
	if err != nil {
		return result{}, err
	}
	if len(items) == 0 {
		return result{Messages: []string{"I found nothing in the store for “" + strings.TrimSpace(what) + "”."}}, nil
	}
	// group the numbered ones under their name
	type row struct {
		name           string
		kind           string
		onHand, out, n int
		loc            string
		low, service   bool
	}
	order := []string{}
	rows := map[string]*row{}
	for _, it := range items {
		r, ok := rows[it.Name]
		if !ok {
			r = &row{name: it.Name, kind: it.Kind, loc: it.LocationName}
			rows[it.Name] = r
			order = append(order, it.Name)
		}
		r.onHand += it.OnHand
		r.out += it.Out
		r.n++
		r.low = r.low || it.Low
		r.service = r.service || it.DueService || it.Condition != invModel.CondGood
	}
	var msgs []string
	for i, name := range order {
		if i >= 10 {
			msgs = append(msgs, fmt.Sprintf("…and %d more kinds of item.", len(order)-10))
			break
		}
		r := rows[name]
		line := fmt.Sprintf("• %s: %d in the store, %d out", r.name, r.onHand, r.out)
		if r.kind == invModel.KindTracked {
			line = fmt.Sprintf("• %s (%d numbered): %d in the store, %d out", r.name, r.n, r.onHand, r.out)
		}
		if r.loc != "" {
			line += " (" + r.loc + ")"
		}
		if r.low {
			line += " (LOW)"
		}
		if r.service {
			line += " (some need service or repair)"
		}
		msgs = append(msgs, line)
	}
	sort.SliceStable(msgs, func(i, j int) bool { return false })
	return result{Messages: msgs}, nil
}

func readinessLookup(actor userModel.Users, op uint) (result, error) {
	r, err := invUsecase.ReadinessFor(actor, op)
	if err != nil {
		return result{}, err
	}
	msgs := []string{r.Summary}
	for _, l := range r.Lines {
		status := "OK"
		if l.Short > 0 {
			status = fmt.Sprintf("SHORT by %d", l.Short)
		} else if l.ToIssue == 0 {
			status = "already issued"
		}
		msgs = append(msgs, fmt.Sprintf("• %s: needs %d (%s), %d already out, %d in the store: %s", l.Name, l.Need, l.Note, l.Out, l.Have, status))
	}
	if len(r.ServiceDue) > 0 {
		msgs = append(msgs, "Due for service or repair (not issued): "+strings.Join(r.ServiceDue, ", ")+".")
	}
	follow := []model.Option{}
	for _, l := range r.Lines {
		if l.Short > 0 {
			follow = append(follow, model.Option{Value: "restock-" + l.Name, Label: "Add " + l.Name + " stock", Flow: "inv-add-stock", Fields: map[string]string{"item": l.Name}})
			if len(follow) == 2 {
				break
			}
		}
	}
	return result{Messages: msgs, Follow: follow}, nil
}

// inventoryOpening adds what the Guardian needs to see when the Assistant opens: the morning view of the store.
func inventoryOpening(actor userModel.Users) ([]string, []model.Option) {
	a, err := invUsecase.AttentionNow(actor)
	if err != nil {
		return nil, nil
	}
	var lines []string
	var fixes []model.Option
	if a.Requests > 0 {
		lines = append(lines, fmt.Sprintf("• %d equipment request(s) are waiting for you.", a.Requests))
		fixes = append(fixes, model.Option{Value: "fix-decide", Label: "Decide the requests", Flow: "inv-decide"})
	}
	if len(a.Overdue) > 0 {
		lines = append(lines, fmt.Sprintf("• %d item(s) are overdue for return.", len(a.Overdue)))
	}
	if len(a.Low) > 0 {
		names := make([]string, 0, len(a.Low))
		for _, l := range a.Low {
			names = append(names, l.Name)
		}
		lines = append(lines, "• Running low: "+strings.Join(names, ", ")+".")
	}
	if len(a.Service)+len(a.Damaged) > 0 {
		lines = append(lines, fmt.Sprintf("• %d item(s) need service or repair.", len(a.Service)+len(a.Damaged)))
	}
	if len(lines) > 0 {
		fixes = append(fixes, model.Option{Value: "fix-low", Label: "Show the details", Flow: "inv-low"})
	}
	return lines, fixes
}
