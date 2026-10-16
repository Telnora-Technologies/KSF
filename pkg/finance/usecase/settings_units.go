package usecase

// Units, friendly labels and help for every limit the Steward can change, and the naira reading of the
// limits that are money. Storage stays whole kobo (int64). The Steward sees and types naira.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"

	userModel "github.com/ksf-service/pkg/users/model"
)

// Units a limit can have.
const (
	UnitNaira   = "naira"
	UnitDays    = "days"
	UnitPercent = "percent"
	UnitTimes   = "times"
	UnitCount   = "count"
	UnitHour    = "hour"
	UnitDay     = "day"
)

type limitMeta struct {
	Unit  string
	Label string // empty keeps the label the check already has
	Help  string
}

// limitInfo is keyed by the limit name.
var limitInfo = map[string]limitMeta{
	"threshold_kobo":               {UnitNaira, "Payment size that counts as large", "A payment of this amount or more is flagged. Write it in naira, like 100,000."},
	"floor_kobo":                   {UnitNaira, "Lowest balance an account should have", "An account below this amount is flagged. Write it in naira, like 50,000."},
	"receipt_large_threshold_kobo": {UnitNaira, "A payment this size or more is large", "Large payments have fewer days to bring the receipt. Write it in naira, like 20,000."},
	"receipt_days_large":           {UnitDays, "Days to bring the receipt for a large payment", "How many days after a large payment the receipt photo is due."},
	"receipt_days_small":           {UnitDays, "Days to bring the receipt for a small payment", "How many days after a smaller payment the receipt photo is due."},
	"min_days":                     {UnitDay, "", "Early in the month spending always looks fast, so the check waits until this day."},
	"warn_days":                    {UnitDays, "", "Warn when the cash would last fewer than this many days."},
	"serious_days":                 {UnitDays, "", "Call it serious when the cash would last fewer than this many days."},
	"days":                         {UnitDays, "", "A number of days."},
	"wait_days":                    {UnitDays, "Days to wait before telling me", "A confirm link nobody answered for this many days is flagged."},
	"percent":                      {UnitPercent, "", "How close two amounts must be to count as the same."},
	"multiple":                     {UnitTimes, "", "A bigger number means only very unusual payments are flagged."},
	"min_samples":                  {UnitCount, "", "The check stays quiet until there are this many earlier payments to compare with."},
	"serious_after_days":           {UnitDays, "", "How many days late before it is called serious."},
	"serious_percent":              {UnitPercent, "", "Percent of the budget at which it is called serious."},
	"lookback_days":                {UnitDays, "", "How far back the check looks."},
	"from_hour":                    {UnitHour, "", "A 24-hour clock hour in Nigerian time (23 means 11 at night)."},
	"min_count":                    {UnitCount, "", "How many before it is flagged."},
	"from_day":                     {UnitDay, "", "Day of the month."},
	"margin":                       {UnitPercent, "", "Percentage points ahead of the plan."},
}

func infoFor(name string) limitMeta {
	if m, ok := limitInfo[name]; ok {
		return m
	}
	if strings.HasSuffix(name, "_kobo") {
		return limitMeta{Unit: UnitNaira}
	}
	return limitMeta{Unit: UnitCount}
}

// DisplayValue writes a stored value the way the Steward reads it: naira limits as a plain naira string
// ("100000" or "100000.50", no symbol, no commas, so it can be typed straight back); others as the number.
func DisplayValue(unit string, v int64) string {
	if unit != UnitNaira {
		return strconv.FormatInt(v, 10)
	}
	if v%100 == 0 {
		return strconv.FormatInt(v/100, 10)
	}
	return Kobo(v).Plain()
}

func displayNice(unit string, v int64) string {
	if unit == UnitNaira {
		return Kobo(v).Format()
	}
	return strconv.FormatInt(v, 10)
}

// parseLimitNaira reads a naira amount for a limit. Unlike a payment amount, zero is allowed.
func parseLimitNaira(s string) (int64, error) {
	t := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(s), "₦"))
	rest := strings.NewReplacer(",", "", ".", "", "0", "").Replace(t)
	if rest == "" && strings.Contains(t, "0") && strings.Count(t, ".") <= 1 && !strings.HasPrefix(t, "-") {
		return 0, nil
	}
	k, err := ParseKobo(s)
	if err != nil {
		if errText(err) == "That amount is too large." {
			return int64(MaxKobo) + 1, nil // over every limit's top, so the caller says the allowed range
		}
		return 0, err
	}
	return int64(k), nil
}

// readLimitValue turns one JSON value into the stored value for a limit. A JSON string is read in the
// limit's own unit (naira for money limits). A JSON number is the stored value itself (kobo for money
// limits), kept so older callers keep working.
func readLimitValue(unit string, raw json.RawMessage) (int64, error) {
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || string(raw) == "null" {
		return 0, refuse("Enter a value.")
	}
	if raw[0] == '"' {
		var s string
		if err := json.Unmarshal(raw, &s); err != nil {
			return 0, refuse("That value is not valid.")
		}
		if unit == UnitNaira {
			return parseLimitNaira(s)
		}
		n, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
		if err != nil {
			return 0, refuse("Write a whole number.")
		}
		return n, nil
	}
	n, err := strconv.ParseInt(string(raw), 10, 64)
	if err != nil {
		return 0, refuse("Write a whole number.")
	}
	return n, nil
}

func boundsMessage(label, unit string, min, max int64) string {
	return fmt.Sprintf("%s must be between %s and %s.", label, displayNice(unit, min), displayNice(unit, max))
}

func errText(err error) string {
	if ue, ok := err.(UserError); ok {
		return ue.Msg
	}
	return err.Error()
}

func limitLabel(p paramDef) string {
	if m, ok := limitInfo[p.Name]; ok && m.Label != "" {
		return m.Label
	}
	return p.Label
}

// SaveWarningSettingFlex is SaveWarningSetting for request bodies that may carry naira strings.
func SaveWarningSettingFlex(actor userModel.Users, key string, enabled *bool, params map[string]json.RawMessage) (WarningSettingView, error) {
	if err := requireFinance(actor); err != nil {
		return WarningSettingView{}, err
	}
	conv := map[string]int64{}
	names := make([]string, 0, len(params))
	for n := range params {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		v, err := readLimitValue(infoFor(n).Unit, params[n])
		if err != nil {
			label := n
			if d := findDef(key); d != nil {
				for _, p := range d.Params {
					if p.Name == n {
						label = limitLabel(p)
					}
				}
			}
			return WarningSettingView{}, refuse(label + ": " + errText(err))
		}
		conv[n] = v
	}
	return SaveWarningSetting(actor, key, enabled, conv)
}

// ---------------------------------------------------------------- the finance settings, with labels

type SettingDetail struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	Help        string `json:"help"`
	Unit        string `json:"unit"`
	Min         int64  `json:"min"`
	Max         int64  `json:"max"`
	Default     int64  `json:"default"`
	Value       int64  `json:"value"`
	MinText     string `json:"min_text"`
	MaxText     string `json:"max_text"`
	DefaultText string `json:"default_text"`
	ValueText   string `json:"value_text"`
}

var settingOrder = []string{"receipt_large_threshold_kobo", "receipt_days_large", "receipt_days_small"}

func settingBounds(key string) (int64, int64) {
	if key == "receipt_large_threshold_kobo" {
		return 0, int64(MaxKobo)
	}
	return 1, 90
}

// GetSettingsDetail returns every Finance setting with its unit, label, help, bounds and naira text.
func GetSettingsDetail(actor userModel.Users) ([]SettingDetail, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	out := []SettingDetail{}
	for _, k := range settingOrder {
		m := limitInfo[k]
		lo, hi := settingBounds(k)
		val := settingValue(dbh(), k)
		def := settingDefaults[k]
		out = append(out, SettingDetail{Key: k, Label: m.Label, Help: m.Help, Unit: m.Unit, Min: lo, Max: hi, Default: def, Value: val,
			MinText: DisplayValue(m.Unit, lo), MaxText: DisplayValue(m.Unit, hi), DefaultText: DisplayValue(m.Unit, def), ValueText: DisplayValue(m.Unit, val)})
	}
	return out, nil
}

// SaveSettingsFlex is SaveSettings for bodies that may carry naira strings; it returns the detailed list.
func SaveSettingsFlex(actor userModel.Users, in map[string]json.RawMessage) ([]SettingDetail, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	conv := map[string]int64{}
	for k, raw := range in {
		if _, ok := settingDefaults[k]; !ok {
			return nil, refuse("I do not know the setting " + trim(k, 40) + ".")
		}
		m := limitInfo[k]
		v, err := readLimitValue(m.Unit, raw)
		if err != nil {
			return nil, refuse(m.Label + ": " + errText(err))
		}
		lo, hi := settingBounds(k)
		if v < lo || v > hi {
			return nil, refuse(boundsMessage(m.Label, m.Unit, lo, hi))
		}
		conv[k] = v
	}
	if _, err := SaveSettings(actor, conv); err != nil {
		return nil, err
	}
	return GetSettingsDetail(actor)
}
