package usecase

// The Steward's PRIVATE smart warnings: rule-based, explainable, and shown to nobody but the Finance holders.
// This deliberately does not use or touch pkg/findings (the Admin's problems engine) or the shared job tables.
//
// How it works: each check (see checks.go) looks at the books and returns "hits", each with a stable subject key,
// a severity, a plain title and a "why" that carries the exact numbers. The engine then:
//   - creates a warning the first time a hit appears (status open),
//   - refreshes the text and last_seen while the hit keeps appearing (an "understood" warning stays understood),
//   - re-opens a resolved warning if the hit comes back, and re-opens an understood one if it got more serious,
//   - marks a warning resolved when its hit has gone away (or its check was switched off).
// Nothing is ever deleted.

import (
	"encoding/json"
	"fmt"
	"log"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/safego"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type paramDef struct {
	Name, Label   string
	Min, Max, Def int64
}

type hit struct {
	Subject  string
	Severity string
	Title    string
	Why      string
	Data     map[string]interface{}
}

type checkCtx struct {
	db    *gorm.DB
	t     time.Time // the moment the round runs (Nigerian time)
	today string
	p     map[string]int64
}

func (c *checkCtx) dayOffset(days int) string {
	return c.t.In(wat).AddDate(0, 0, days).Format("2006-01-02")
}

type checkDef struct {
	Key            string
	Label          string
	Description    string
	DefaultEnabled bool
	Params         []paramDef
	Run            func(c *checkCtx) []hit
}

func sevRank(s string) int {
	switch s {
	case model.SevSerious:
		return 3
	case model.SevWarning:
		return 2
	}
	return 1
}

func findDef(key string) *checkDef {
	for i := range checkDefs {
		if checkDefs[i].Key == key {
			return &checkDefs[i]
		}
	}
	return nil
}

// ---------------------------------------------------------------- settings

func loadCheckSetting(db *gorm.DB, d *checkDef) (bool, map[string]int64) {
	enabled := d.DefaultEnabled
	params := map[string]int64{}
	for _, p := range d.Params {
		params[p.Name] = p.Def
	}
	var rows []model.WarningSetting
	db.Where("check_key = ?", d.Key).Limit(1).Find(&rows)
	if len(rows) == 1 {
		enabled = rows[0].Enabled
		var saved map[string]int64
		if json.Unmarshal([]byte(rows[0].Params), &saved) == nil {
			for _, p := range d.Params {
				if v, ok := saved[p.Name]; ok && v >= p.Min && v <= p.Max {
					params[p.Name] = v
				}
			}
		}
	}
	return enabled, params
}

type ParamView struct {
	Name    string `json:"name"`
	Label   string `json:"label"`
	Min     int64  `json:"min"`
	Max     int64  `json:"max"`
	Default int64  `json:"default"`
	Value   int64  `json:"value"`
	// Reading aids: Unit is naira/days/percent/times/count/hour/day. The numbers above are stored values
	// (kobo for naira limits). The *_text fields are the same numbers in the unit the Steward reads and types.
	Unit        string `json:"unit"`
	Help        string `json:"help"`
	MinText     string `json:"min_text"`
	MaxText     string `json:"max_text"`
	DefaultText string `json:"default_text"`
	ValueText   string `json:"value_text"`
}

type WarningSettingView struct {
	CheckKey       string      `json:"check_key"`
	Label          string      `json:"label"`
	Description    string      `json:"description"`
	Enabled        bool        `json:"enabled"`
	DefaultEnabled bool        `json:"default_enabled"`
	Params         []ParamView `json:"params"`
}

func settingView(db *gorm.DB, d *checkDef) WarningSettingView {
	enabled, params := loadCheckSetting(db, d)
	v := WarningSettingView{CheckKey: d.Key, Label: d.Label, Description: d.Description, Enabled: enabled, DefaultEnabled: d.DefaultEnabled, Params: []ParamView{}}
	for _, p := range d.Params {
		m := infoFor(p.Name)
		v.Params = append(v.Params, ParamView{Name: p.Name, Label: limitLabel(p), Min: p.Min, Max: p.Max, Default: p.Def, Value: params[p.Name],
			Unit: m.Unit, Help: m.Help, MinText: DisplayValue(m.Unit, p.Min), MaxText: DisplayValue(m.Unit, p.Max), DefaultText: DisplayValue(m.Unit, p.Def), ValueText: DisplayValue(m.Unit, params[p.Name])})
	}
	return v
}

func ListWarningSettings(actor userModel.Users) ([]WarningSettingView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	out := make([]WarningSettingView, 0, len(checkDefs))
	for i := range checkDefs {
		out = append(out, settingView(db, &checkDefs[i]))
	}
	return out, nil
}

// SaveWarningSetting switches a check on or off and/or changes its limits (each within its allowed range).
func SaveWarningSetting(actor userModel.Users, key string, enabled *bool, params map[string]int64) (WarningSettingView, error) {
	if err := requireFinance(actor); err != nil {
		return WarningSettingView{}, err
	}
	d := findDef(key)
	if d == nil {
		return WarningSettingView{}, refuse("I do not know the check " + trim(key, 40) + ".")
	}
	for name, v := range params {
		var pd *paramDef
		for i := range d.Params {
			if d.Params[i].Name == name {
				pd = &d.Params[i]
			}
		}
		if pd == nil {
			return WarningSettingView{}, refuse("I do not know the limit " + trim(name, 40) + " for this check.")
		}
		if v < pd.Min || v > pd.Max {
			return WarningSettingView{}, refuse(boundsMessage(limitLabel(*pd), infoFor(pd.Name).Unit, pd.Min, pd.Max))
		}
	}
	db := dbh()
	cur, curParams := loadCheckSetting(db, d)
	if enabled != nil {
		cur = *enabled
	}
	for k, v := range params {
		curParams[k] = v
	}
	raw, _ := json.Marshal(curParams)
	err := finTx(db, func(tx *gorm.DB) error {
		if err := tx.Save(&model.WarningSetting{CheckKey: d.Key, Enabled: cur, Params: string(raw)}).Error; err != nil {
			return err
		}
		audit(tx, actor, "warning_setting", fmt.Sprintf("set check %s: enabled %v, limits %s", d.Key, cur, raw))
		return nil
	})
	if err != nil {
		return WarningSettingView{}, err
	}
	runOneCheck(db, d, now())
	return settingView(db, d), nil
}

// ---------------------------------------------------------------- the engine

type RunResult struct {
	Created  int `json:"created"`
	Updated  int `json:"updated"`
	Resolved int `json:"resolved"`
	Open     int `json:"open"`
}

func runOneCheck(db *gorm.DB, d *checkDef, t time.Time) (res RunResult) {
	enabled, params := loadCheckSetting(db, d)
	var hits []hit
	if enabled {
		ok := func() (ok bool) {
			defer func() {
				if r := recover(); r != nil {
					log.Printf("finance: check %s crashed: %v", d.Key, r)
					ok = false
				}
			}()
			c := &checkCtx{db: db, t: t, today: t.In(wat).Format("2006-01-02"), p: params}
			hits = d.Run(c)
			return true
		}()
		if !ok {
			return res // a crashed check changes nothing (its warnings are not resolved by mistake)
		}
	}
	nowT := t
	seen := map[string]bool{}
	for _, h := range hits {
		if seen[h.Subject] {
			continue
		}
		seen[h.Subject] = true
		data, _ := json.Marshal(h.Data)
		var existing []model.Warning
		db.Where("check_key = ? AND subject_ref = ?", d.Key, h.Subject).Limit(1).Find(&existing)
		if len(existing) == 0 {
			w := model.Warning{CheckKey: d.Key, SubjectRef: h.Subject, Severity: h.Severity, Title: trim(h.Title, 200), Why: h.Why, Data: string(data),
				Status: model.WarnOpen, FirstSeen: nowT, LastSeen: nowT}
			if db.Create(&w).Error == nil {
				res.Created++
			}
			continue
		}
		w := existing[0]
		upd := map[string]interface{}{"title": trim(h.Title, 200), "why": h.Why, "data": string(data), "severity": h.Severity, "last_seen": nowT}
		switch {
		case w.Status == model.WarnResolved:
			upd["status"], upd["resolved_at"], upd["understood_note"] = model.WarnOpen, nil, ""
		case w.Status == model.WarnUnderstood && sevRank(h.Severity) > sevRank(w.Severity):
			upd["status"], upd["understood_note"] = model.WarnOpen, ""
		}
		if db.Model(&model.Warning{}).Where("id = ?", w.ID).Updates(upd).Error == nil {
			res.Updated++
		}
	}
	// whatever was open or understood but did not come back has cleared
	var live []model.Warning
	db.Where("check_key = ? AND status IN ?", d.Key, []string{model.WarnOpen, model.WarnUnderstood}).Find(&live)
	for _, w := range live {
		if !seen[w.SubjectRef] {
			if db.Model(&model.Warning{}).Where("id = ?", w.ID).Updates(map[string]interface{}{"status": model.WarnResolved, "resolved_at": nowT}).Error == nil {
				res.Resolved++
			}
		}
	}
	return res
}

// runAllChecks runs every check once and returns the totals.
func runAllChecks(db *gorm.DB, t time.Time) RunResult {
	var total RunResult
	for i := range checkDefs {
		r := runOneCheck(db, &checkDefs[i], t)
		total.Created += r.Created
		total.Updated += r.Updated
		total.Resolved += r.Resolved
	}
	var n int64
	db.Model(&model.Warning{}).Where("status = ?", model.WarnOpen).Count(&n)
	total.Open = int(n)
	markChecksRun(db, t)
	return total
}

func markChecksRun(db *gorm.DB, t time.Time) {
	var rows []model.JobRun
	db.Where("job = ? AND day = ?", "checks", "last").Limit(1).Find(&rows)
	if len(rows) == 0 {
		db.Create(&model.JobRun{Job: "checks", Day: "last", At: t})
		return
	}
	db.Model(&model.JobRun{}).Where("id = ?", rows[0].ID).Update("at", t)
}

// RunWarningsNow lets the Steward run the checks at once. At most once a minute.
func RunWarningsNow(actor userModel.Users) (RunResult, error) {
	if err := requireFinance(actor); err != nil {
		return RunResult{}, err
	}
	db := dbh()
	t := now()
	var rows []model.JobRun
	db.Where("job = ? AND day = ?", "checks", "last").Limit(1).Find(&rows)
	if len(rows) == 1 && t.Sub(rows[0].At) >= 0 && t.Sub(rows[0].At) < time.Minute {
		return RunResult{}, refuse("The checks were run a moment ago. Try again in a minute.")
	}
	return runAllChecks(db, t), nil
}

// ---------------------------------------------------------------- warnings list

type WarningView struct {
	model.Warning
	Data       map[string]interface{} `json:"data"`
	CheckLabel string                 `json:"check_label"`
}

func warningViews(list []model.Warning) []WarningView {
	out := make([]WarningView, 0, len(list))
	for _, w := range list {
		v := WarningView{Warning: w, Data: map[string]interface{}{}}
		_ = json.Unmarshal([]byte(w.Data), &v.Data)
		if d := findDef(w.CheckKey); d != nil {
			v.CheckLabel = d.Label
		} else if w.CheckKey == seatBothKey {
			v.CheckLabel = seatBothDef.Label
		}
		out = append(out, v)
	}
	return out
}

func ListWarnings(actor userModel.Users, status string) ([]WarningView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	status = strings.ToLower(strings.TrimSpace(status))
	db := dbh()
	q := db.Model(&model.Warning{})
	switch status {
	case "", model.WarnOpen:
		q = q.Where("status = ?", model.WarnOpen)
	case model.WarnUnderstood, model.WarnResolved:
		q = q.Where("status = ?", status)
	case "all":
	default:
		return nil, refuse("The status must be open, understood, resolved or all.")
	}
	var list []model.Warning
	q.Order("last_seen DESC, id DESC").Limit(500).Find(&list)
	sort.SliceStable(list, func(a, b int) bool { return sevRank(list[a].Severity) > sevRank(list[b].Severity) })
	return warningViews(list), nil
}

// MarkUnderstood: the Steward has read a warning and knows about it. It stays on record with the note.
func MarkUnderstood(actor userModel.Users, id uint, note string) (WarningView, error) {
	if err := requireFinance(actor); err != nil {
		return WarningView{}, err
	}
	note = strings.TrimSpace(note)
	if n := len([]rune(note)); n < 3 || n > 200 {
		return WarningView{}, refuse("Write a short note (3 to 200 letters) saying why this is fine.")
	}
	db := dbh()
	var w model.Warning
	if db.First(&w, id).Error != nil {
		return WarningView{}, refuse("That warning was not found.")
	}
	switch w.Status {
	case model.WarnResolved:
		return WarningView{}, refuse("That warning has already cleared.")
	case model.WarnUnderstood:
		return WarningView{}, refuse("That warning is already marked as understood.")
	}
	err := finTx(db, func(tx *gorm.DB) error {
		if err := tx.Model(&model.Warning{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.WarnUnderstood, "understood_note": note, "understood_by_id": actor.ID}).Error; err != nil {
			return err
		}
		audit(tx, actor, "warning_understood", fmt.Sprintf("marked warning %d (%s) as understood because: %s", id, w.Title, note))
		return nil
	})
	if err != nil {
		return WarningView{}, err
	}
	db.First(&w, id)
	return warningViews([]model.Warning{w})[0], nil
}

// ---------------------------------------------------------------- summary

type SeverityCounts struct {
	Info    int `json:"info"`
	Warning int `json:"warning"`
	Serious int `json:"serious"`
	Total   int `json:"total"`
}

type Summary struct {
	Warnings        SeverityCounts `json:"warnings"`
	ReceiptsMissing int            `json:"receipts_missing"`
	ReceiptsOverdue int            `json:"receipts_overdue"`
	AdvancesOverdue int            `json:"advances_overdue"`
	ReportsWaiting  int            `json:"advance_reports_waiting"`
	MonthEndItems   int            `json:"month_end_items"`
	Things          int            `json:"things_to_look_at"`
	MorningLine     string         `json:"morning_line"`
}

func thingsToLookAt(db *gorm.DB) (SeverityCounts, int) {
	var sc SeverityCounts
	var rows []struct {
		Severity string
		N        int
	}
	db.Model(&model.Warning{}).Select("severity, COUNT(*) AS n").Where("status = ?", model.WarnOpen).Group("severity").Scan(&rows)
	for _, r := range rows {
		switch r.Severity {
		case model.SevSerious:
			sc.Serious = r.N
		case model.SevWarning:
			sc.Warning = r.N
		default:
			sc.Info = r.N
		}
		sc.Total += r.N
	}
	var waiting int64
	db.Model(&model.Advance{}).Where("status = ?", model.AdvRetirementPending).Count(&waiting)
	return sc, sc.Total + int(waiting)
}

// GetSummary is counts only: the Steward's dashboard strip and the private morning line.
func GetSummary(actor userModel.Users) (Summary, error) {
	if err := requireFinance(actor); err != nil {
		return Summary{}, err
	}
	db := dbh()
	s := Summary{}
	s.Warnings, s.Things = thingsToLookAt(db)
	missing := missingReceiptRows(db)
	s.ReceiptsMissing = len(missing)
	for _, e := range missing {
		if due := receiptDueOn(db, e); due != "" && due < today() {
			s.ReceiptsOverdue++
		}
	}
	var n int64
	db.Model(&model.Advance{}).Where("status IN ? AND due_on < ?", []string{model.AdvWaitingConfirm, model.AdvOpen}, today()).Count(&n)
	s.AdvancesOverdue = int(n)
	db.Model(&model.Advance{}).Where("status = ?", model.AdvRetirementPending).Count(&n)
	s.ReportsWaiting = int(n)
	d := findDef("month_end_prep")
	_, params := loadCheckSetting(db, d)
	for _, m := range monthsNeedingClose(db, now(), params["from_day"]) {
		s.MonthEndItems += buildChecklist(db, m).OpenItems
	}
	if s.Things == 0 {
		s.MorningLine = "Good morning. Nothing needs your attention in Finance today."
	} else {
		s.MorningLine = fmt.Sprintf("Good morning. Finance has %d %s to look at.", s.Things, plural(s.Things, "thing", "things"))
	}
	return s, nil
}

// ---------------------------------------------------------------- the scheduled round and the daily digest

// RunScheduledJobs is one round of the Finance background job: the checks and, once a day
// after 07:00 Nigerian time, the private digest. Each part is protected on its own.
func RunScheduledJobs() {
	db := dbh()
	safego.Run("finance checks", func() { runAllChecks(db, now()) })
	safego.Run("finance digest", func() { RunDigest() })
	safego.Run("finance seat checks", func() { RunSeatChecks() })
}

// DigestText is the only sentence the daily digest carries: a count, never an amount, a name or a payee.
func DigestText(n int) string {
	return fmt.Sprintf("Finance has %d %s to look at.", n, plural(n, "thing", "things"))
}

// RunDigest sends the once-a-day digest to the Finance holders. The claim row is written first, so a second
// round (or a second server) the same day sends nothing. Nothing is sent when there is nothing to look at.
func RunDigest() int {
	db := dbh()
	t := now().In(wat)
	if t.Hour() < 7 {
		return 0
	}
	// "Do nothing on a clash" keeps the claim quiet: on MySQL a plain insert that hits the unique day row writes
	// a red error line into the log every 30 minutes for the rest of the day.
	res := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&model.JobRun{Job: "digest", Day: t.Format("2006-01-02"), At: t})
	if res.Error != nil || res.RowsAffected == 0 {
		return 0 // already claimed today
	}
	_, n := thingsToLookAt(db)
	if n == 0 {
		return 0
	}
	for _, h := range financeHolders(db) {
		notifyUser(h.ID, "Finance", DigestText(n), "finance_digest", 0)
	}
	return n
}
