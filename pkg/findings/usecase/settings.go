package usecase

// Settings for the problem checks: each check can be turned off, and its limits can be changed. The settings live
// in the table finding_settings as simple key/value text and are read ONCE per run, then handed to the detectors.
// No row means "the default", and the defaults are exactly what the checks always did, so nothing changes until the
// Admin changes something.

import (
	"errors"
	"fmt"
	"log"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/findings/model"
	"github.com/ksf-service/pkg/findings/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ParamInfo describes one limit of a check.
type ParamInfo struct {
	Key     string  `json:"key"`
	Label   string  `json:"label"`
	Unit    string  `json:"unit"` // "minutes", "hours" or "count"
	Default float64 `json:"default"`
	Min     float64 `json:"min"`
	Max     float64 `json:"max"`
}

// CheckInfo describes one check in plain words.
type CheckInfo struct {
	Kind        string      `json:"kind"`
	Title       string      `json:"title"`
	Description string      `json:"description"`
	Params      []ParamInfo `json:"params"`
}

// CheckState is a check as the settings screen shows it.
type CheckState struct {
	CheckInfo
	Enabled bool `json:"enabled"`
	// Values holds the limit in use for every param (the default where the Admin has not changed it).
	Values map[string]float64 `json:"values"`
	// Customised is true when the check is off or any limit differs from the default.
	Customised bool `json:"customised"`
	// OpenCount is how many open or acknowledged findings of this kind there are right now.
	OpenCount int `json:"open_count"`
}

const (
	digestEnabledKey = "digest.enabled"
	digestHourKey    = "digest.hour"
	defaultDigestHr  = 7
	minDigestHr      = 4
	maxDigestHr      = 12
)

// pairs: for these checks the first limit may not be higher than the second ("urgent" cannot be lower than "warning").
var pairs = map[string][2]string{
	KindIncidentUnassigned: {"minutes_warning", "minutes_critical"},
	KindCheckinRefusals:    {"warn_count", "critical_count"},
}

var catalog = []CheckInfo{
	{Kind: KindOpNoGideon, Title: "Operation without a Gideon",
		Description: "Watches operations that are running, or about to start, with nobody in command.",
		Params:      []ParamInfo{{"hours_ahead", "Look at operations starting within this many hours", "hours", 24, 1, 168}}},
	{Kind: KindOpThinRoster, Title: "Operation with nobody on its roster",
		Description: "Watches operations that are running, or about to start, with nobody on the roster.",
		Params:      []ParamInfo{{"hours_ahead", "Look at operations starting within this many hours", "hours", 24, 1, 168}}},
	{Kind: KindOpenCheckinOld, Title: "Check-ins never closed",
		Description: "Watches people who are still checked in long after they should have checked out, or on an operation that is over.",
		Params:      []ParamInfo{{"hours", "Count a check-in as forgotten after this many hours", "hours", 24, 1, 168}}},
	{Kind: KindIncidentUnassigned, Title: "Incident nobody has taken",
		Description: "Watches serious or moderate incidents that are still open with nobody assigned. Minor incidents are not watched. Moderate ones are given longer and never raised above a warning.",
		Params: []ParamInfo{
			{"minutes_warning", "Warn when nobody has taken it after this many minutes", "minutes", 15, 1, 1440},
			{"minutes_critical", "Raise it as urgent after this many minutes", "minutes", 60, 1, 2880},
			{"moderate_factor", "Watch moderate incidents too, after this many times the limits above (1 = same limits)", "times", 2, 1, 20}}},
	{Kind: KindIncidentStale, Title: "Incident not updated for hours",
		Description: "Watches serious or moderate incidents that are in progress but have had no update for a long time. Minor incidents are not watched. Moderate ones are given longer and are only ever a warning.",
		Params: []ParamInfo{
			{"hours", "Warn when there has been no update for this many hours", "hours", 6, 1, 168},
			{"moderate_factor", "Watch moderate incidents too, after this many times the limit above (1 = same limit)", "times", 2, 1, 20}}},
	{Kind: KindEquipmentOverdue, Title: "Equipment overdue",
		Description: "Watches equipment that people or operations still hold after the day it was due back.",
		Params:      []ParamInfo{}},
	{Kind: KindLettersNoOwner, Title: "Letters nobody holds",
		Description: "Watches received letters that nobody is dealing with.",
		Params:      []ParamInfo{{"hours", "Warn when a letter has been waiting this many hours", "hours", 24, 1, 168}}},
	{Kind: KindActionsNoOwner, Title: "Actions nobody owns",
		Description: "Watches open actions from meetings that nobody is responsible for.",
		Params:      []ParamInfo{{"hours", "Warn when an action has had no owner for this many hours", "hours", 24, 1, 168}}},
	{Kind: KindCheckinRefusals, Title: "Repeated refused check-ins",
		Description: "Watches people whose check-in was refused again and again in a day (a phone that is not theirs, or a faked location).",
		Params: []ParamInfo{
			{"warn_count", "Warn after this many refused check-ins in 24 hours", "count", 3, 1, 50},
			{"critical_count", "Raise it as urgent after this many", "count", 6, 1, 100}}},
	{Kind: KindRoutineUnanswered, Title: "Routine check not answered",
		Description: "Watches routine checks on running operations that people have still not answered.",
		Params:      []ParamInfo{{"hours", "Warn when a routine check is still unanswered after this many hours", "hours", 6, 1, 168}}},
	{Kind: KindOpStuck, Title: "Operation stuck",
		Description: "Watches operations that did not start on time, or are still running long after their end.",
		Params: []ParamInfo{
			{"hours_after_end", "Warn when it is still running this many hours after its end", "hours", 12, 1, 72},
			{"minutes_late_start", "Warn when it has not started this many minutes after its start time", "minutes", 30, 5, 720}}},
	{Kind: KindJobStale, Title: "Background job stopped",
		Description: "Watches the server's own background jobs and warns when one has stopped or keeps failing.",
		Params:      []ParamInfo{{"multiplier", "Call a job stopped when it is silent for this many times its normal interval", "count", 3, 2, 20}}},
	{Kind: KindNoPushTokenAdmin, Title: "Admins who cannot get phone alerts",
		Description: "Watches Admins whose phone is not set up to receive alerts.",
		Params:      []ParamInfo{}},
}

// CheckCatalog lists the 13 checks with their plain-language names and the limits that can be changed.
func CheckCatalog() []CheckInfo {
	out := make([]CheckInfo, len(catalog))
	for i, c := range catalog {
		c.Params = append([]ParamInfo{}, c.Params...)
		out[i] = c
	}
	return out
}

func catalogEntry(kind string) (CheckInfo, bool) {
	for _, c := range catalog {
		if c.Kind == kind {
			return c, true
		}
	}
	return CheckInfo{}, false
}

func paramInfo(kind, key string) (ParamInfo, bool) {
	c, ok := catalogEntry(kind)
	if !ok {
		return ParamInfo{}, false
	}
	for _, p := range c.Params {
		if p.Key == key {
			return p, true
		}
	}
	return ParamInfo{}, false
}

func enabledKey(kind string) string    { return "check." + kind + ".enabled" }
func paramKey(kind, key string) string { return "check." + kind + "." + key }
func formatNum(v float64) string       { return strconv.FormatFloat(v, 'f', -1, 64) }
func kindKeys(c CheckInfo) []string {
	keys := []string{enabledKey(c.Kind)}
	for _, p := range c.Params {
		keys = append(keys, paramKey(c.Kind, p.Key))
	}
	return keys
}

// Settings is the switches and limits for one run, read once. The zero value means "all defaults".
type Settings struct {
	raw map[string]string
}

// DefaultSettings is every check on, with the standard limits.
func DefaultSettings() Settings { return Settings{} }

// LoadSettings reads all settings in one query. If they cannot be read, the defaults are used (the watcher must
// keep watching, with the standard limits, rather than stop).
func LoadSettings(db *gorm.DB) Settings {
	s, err := loadSettings(db)
	if err != nil {
		log.Println("findings: could not read the check settings, using the standard ones:", err)
		return Settings{}
	}
	return s
}

func loadSettings(db *gorm.DB) (Settings, error) {
	raw, err := repository.AllSettings(db)
	if err != nil {
		return Settings{}, err
	}
	return Settings{raw: raw}, nil
}

// Enabled: a check is on unless the Admin turned it off.
func (s Settings) Enabled(kind string) bool {
	return s.raw[enabledKey(kind)] != "0"
}

// Num is a limit in use: the stored value, or the default when none is stored or it is out of range.
func (s Settings) Num(kind, key string) float64 {
	p, ok := paramInfo(kind, key)
	if !ok {
		return 0
	}
	if v, found := s.raw[paramKey(kind, key)]; found {
		if n, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && !math.IsNaN(n) && !math.IsInf(n, 0) && n >= p.Min && n <= p.Max {
			return n
		}
	}
	return p.Default
}

// Int is Num as a whole number.
func (s Settings) Int(kind, key string) int { return int(math.Round(s.Num(kind, key))) }

// Dur is a limit as a length of time (by its unit).
func (s Settings) Dur(kind, key string) time.Duration {
	p, _ := paramInfo(kind, key)
	n := s.Num(kind, key)
	if p.Unit == "minutes" {
		return time.Duration(n * float64(time.Minute))
	}
	return time.Duration(n * float64(time.Hour))
}

// DigestEnabled: the morning summary is on unless switched off.
func (s Settings) DigestEnabled() bool { return s.raw[digestEnabledKey] != "0" }

// DigestHour is the Nigerian hour from which the morning summary may go out.
func (s Settings) DigestHour() int {
	if v, ok := s.raw[digestHourKey]; ok {
		if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= minDigestHr && n <= maxDigestHr {
			return n
		}
	}
	return defaultDigestHr
}

func (s Settings) customised(c CheckInfo) bool {
	for _, k := range kindKeys(c) {
		if _, ok := s.raw[k]; ok {
			return true
		}
	}
	return false
}

func (s Settings) state(c CheckInfo, open int) CheckState {
	vals := map[string]float64{}
	for _, p := range c.Params {
		vals[p.Key] = s.Num(c.Kind, p.Key)
	}
	return CheckState{CheckInfo: c, Enabled: s.Enabled(c.Kind), Values: vals, Customised: s.customised(c), OpenCount: open}
}

func openCounts(db *gorm.DB) (map[string]int, error) {
	var rows []struct {
		Kind string
		N    int
	}
	if err := db.Model(&model.Finding{}).Select("kind, COUNT(*) AS n").
		Where("status IN ?", []string{model.StatusOpen, model.StatusAcknowledged}).Group("kind").Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := map[string]int{}
	for _, r := range rows {
		out[r.Kind] = r.N
	}
	return out, nil
}

func checkStateFor(db *gorm.DB, kind string) (CheckState, error) {
	c, ok := catalogEntry(kind)
	if !ok {
		return CheckState{}, unknownKind(kind)
	}
	s, err := loadSettings(db)
	if err != nil {
		return CheckState{}, errors.New("could not read the check settings")
	}
	counts, err := openCounts(db)
	if err != nil {
		return CheckState{}, errors.New("could not count the findings")
	}
	return s.state(c, counts[kind]), nil
}

func unknownKind(kind string) error {
	return fmt.Errorf("I do not know a problem check called %q", kind)
}

// ListChecks shows every check with whether it is on, the limits in use and how many problems it has open now.
func ListChecks(actor userModel.Users) ([]CheckState, error) {
	if err := requireAdmin(actor); err != nil {
		return nil, err
	}
	db := dbh()
	s, err := loadSettings(db)
	if err != nil {
		return nil, errors.New("could not read the check settings")
	}
	counts, err := openCounts(db)
	if err != nil {
		return nil, errors.New("could not count the findings")
	}
	out := make([]CheckState, 0, len(catalog))
	for _, c := range CheckCatalog() {
		out = append(out, s.state(c, counts[c.Kind]))
	}
	return out, nil
}

func unitWord(p ParamInfo, v float64) string {
	switch p.Unit {
	case "minutes":
		return formatNum(v) + " min"
	case "hours":
		return formatNum(v) + " h"
	}
	return formatNum(v)
}

// SetCheck turns a check on or off and/or changes its limits. Only the changes are stored; a limit set back to
// its default simply removes the stored row. Errors are written for the Admin to read.
func SetCheck(actor userModel.Users, kind string, enabled *bool, params map[string]float64) (CheckState, error) {
	if err := requireAdmin(actor); err != nil {
		return CheckState{}, err
	}
	db := dbh()
	c, ok := catalogEntry(kind)
	if !ok {
		return CheckState{}, unknownKind(kind)
	}
	if enabled == nil && len(params) == 0 {
		return CheckState{}, errors.New("Nothing to change: say whether to turn the check on or off, or give a new limit.")
	}
	cur, err := loadSettings(db)
	if err != nil {
		return CheckState{}, errors.New("could not read the check settings")
	}

	keys := make([]string, 0, len(params))
	for k := range params {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	merged := map[string]float64{}
	for _, p := range c.Params {
		merged[p.Key] = cur.Num(kind, p.Key)
	}
	for _, k := range keys {
		p, ok := paramInfo(kind, k)
		if !ok {
			if len(c.Params) == 0 {
				return CheckState{}, fmt.Errorf("The check %q has no limits that can be changed. You can only turn it on or off.", c.Title)
			}
			names := []string{}
			for _, q := range c.Params {
				names = append(names, q.Key)
			}
			return CheckState{}, fmt.Errorf("The check %q has no setting called %q. Its settings are: %s.", c.Title, k, strings.Join(names, ", "))
		}
		v := params[k]
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return CheckState{}, fmt.Errorf("%q needs a number.", p.Label)
		}
		if v != math.Trunc(v) {
			return CheckState{}, fmt.Errorf("%q must be a whole number.", p.Label)
		}
		if v < p.Min || v > p.Max {
			return CheckState{}, fmt.Errorf("%q must be between %s and %s (%s), not %s.", p.Label, formatNum(p.Min), formatNum(p.Max), p.Unit, formatNum(v))
		}
		merged[k] = v
	}
	if pr, has := pairs[kind]; has && merged[pr[1]] < merged[pr[0]] {
		lo, _ := paramInfo(kind, pr[0])
		hi, _ := paramInfo(kind, pr[1])
		return CheckState{}, fmt.Errorf("The urgent limit cannot be lower than the warning limit: %q (%s) is lower than %q (%s).",
			hi.Label, formatNum(merged[pr[1]]), lo.Label, formatNum(merged[pr[0]]))
	}

	changes := []string{}
	now := time.Now()
	err = db.Transaction(func(tx *gorm.DB) error {
		for _, k := range keys {
			p, _ := paramInfo(kind, k)
			old, nv := cur.Num(kind, k), params[k]
			if old == nv {
				continue
			}
			if nv == p.Default {
				if err := repository.DeleteSettings(tx, []string{paramKey(kind, k)}); err != nil {
					return err
				}
			} else if err := repository.UpsertSetting(tx, paramKey(kind, k), formatNum(nv), actor.ID, now); err != nil {
				return err
			}
			changes = append(changes, fmt.Sprintf("%s %s -> %s", p.Label, unitWord(p, old), unitWord(p, nv)))
		}
		if enabled != nil && *enabled != cur.Enabled(kind) {
			if *enabled {
				if err := repository.DeleteSettings(tx, []string{enabledKey(kind)}); err != nil {
					return err
				}
				changes = append(changes, "turned off -> turned on")
			} else {
				if err := repository.UpsertSetting(tx, enabledKey(kind), "0", actor.ID, now); err != nil {
					return err
				}
				changes = append(changes, "turned on -> turned off")
			}
		}
		return nil
	})
	if err != nil {
		return CheckState{}, errors.New("could not save that change")
	}
	if len(changes) > 0 {
		audit(actor, fmt.Sprintf("changed the problem check \"%s\": %s", c.Title, strings.Join(changes, "; ")))
	}
	return checkStateFor(db, kind)
}

// ResetCheck puts a check back to the standard limits and switches it on.
func ResetCheck(actor userModel.Users, kind string) (CheckState, error) {
	if err := requireAdmin(actor); err != nil {
		return CheckState{}, err
	}
	db := dbh()
	c, ok := catalogEntry(kind)
	if !ok {
		return CheckState{}, unknownKind(kind)
	}
	before, err := checkStateFor(db, kind)
	if err != nil {
		return CheckState{}, err
	}
	if err := repository.DeleteSettings(db, kindKeys(c)); err != nil {
		return CheckState{}, errors.New("could not reset that check")
	}
	if before.Customised {
		audit(actor, fmt.Sprintf("changed the problem check \"%s\": reset to the standard settings and turned on", c.Title))
	}
	return checkStateFor(db, kind)
}

// ---- the morning summary's own switches

// DigestState is the morning summary's settings.
type DigestState struct {
	Enabled   bool `json:"enabled"`
	Hour      int  `json:"hour"`
	SentToday bool `json:"sent_today"`
}

// GetDigest shows whether the daily morning summary is on, from which Nigerian hour, and whether today's went out.
func GetDigest(actor userModel.Users) (DigestState, error) {
	if err := requireAdmin(actor); err != nil {
		return DigestState{}, err
	}
	return digestStateAt(dbh(), time.Now())
}

func digestStateAt(db *gorm.DB, now time.Time) (DigestState, error) {
	s, err := loadSettings(db)
	if err != nil {
		return DigestState{}, errors.New("could not read the settings")
	}
	sent, err := repository.DigestSent(db, now.In(WAT).Format("2006-01-02"))
	if err != nil {
		return DigestState{}, errors.New("could not read the settings")
	}
	return DigestState{Enabled: s.DigestEnabled(), Hour: s.DigestHour(), SentToday: sent}, nil
}

// SetDigest turns the daily morning summary on or off and/or sets the hour (Nigerian time, 4 to 12).
func SetDigest(actor userModel.Users, enabled *bool, hour *int) (DigestState, error) {
	if err := requireAdmin(actor); err != nil {
		return DigestState{}, err
	}
	db := dbh()
	if enabled == nil && hour == nil {
		return DigestState{}, errors.New("Nothing to change: say whether the morning summary is on, or at which hour.")
	}
	if hour != nil && (*hour < minDigestHr || *hour > maxDigestHr) {
		return DigestState{}, fmt.Errorf("The morning summary hour must be between %d and %d (Nigerian time), not %d.", minDigestHr, maxDigestHr, *hour)
	}
	cur, err := loadSettings(db)
	if err != nil {
		return DigestState{}, errors.New("could not read the settings")
	}
	now := time.Now()
	changes := []string{}
	if enabled != nil && *enabled != cur.DigestEnabled() {
		v, text := "0", "on -> off"
		if *enabled {
			v, text = "1", "off -> on"
		}
		if err := repository.UpsertSetting(db, digestEnabledKey, v, actor.ID, now); err != nil {
			return DigestState{}, errors.New("could not save that change")
		}
		changes = append(changes, "switched "+text)
	}
	if hour != nil && *hour != cur.DigestHour() {
		if err := repository.UpsertSetting(db, digestHourKey, strconv.Itoa(*hour), actor.ID, now); err != nil {
			return DigestState{}, errors.New("could not save that change")
		}
		changes = append(changes, fmt.Sprintf("hour %d -> %d", cur.DigestHour(), *hour))
	}
	if len(changes) > 0 {
		audit(actor, "changed the morning summary: "+strings.Join(changes, "; "))
	}
	return digestStateAt(db, now)
}
