package usecase

import (
	"encoding/json"
	"strings"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func raw(s string) json.RawMessage { return json.RawMessage(s) }

func paramOf(t *testing.T, list []WarningSettingView, check, name string) ParamView {
	for _, c := range list {
		if c.CheckKey == check {
			for _, p := range c.Params {
				if p.Name == name {
					return p
				}
			}
		}
	}
	t.Fatalf("no param %s/%s", check, name)
	return ParamView{}
}

func TestWarningLimitsAreShownAndSavedInNaira(t *testing.T) {
	w := newWorld(t)
	list, err := ListWarningSettings(w.steward)
	require.NoError(t, err)
	p := paramOf(t, list, "large_payment", "threshold_kobo")
	require.Equal(t, UnitNaira, p.Unit)
	require.Equal(t, "Payment size that counts as large", p.Label)
	require.NotEmpty(t, p.Help)
	require.Equal(t, int64(5_000_000), p.Value, "stored kobo is unchanged for older callers")
	require.Equal(t, "50000", p.ValueText)
	require.Equal(t, "0", p.MinText)
	require.Equal(t, "10000000000", p.MaxText)
	require.Equal(t, "50000", p.DefaultText)
	require.Equal(t, UnitDays, paramOf(t, list, "large_payment", "lookback_days").Unit)
	require.Equal(t, UnitPercent, paramOf(t, list, "duplicate_payment", "percent").Unit)
	require.Equal(t, UnitTimes, paramOf(t, list, "unusual_amount", "multiple").Unit)
	for _, c := range list {
		for _, q := range c.Params {
			require.NotEmpty(t, q.Unit, "%s/%s", c.CheckKey, q.Name)
			require.False(t, strings.Contains(strings.ToLower(q.Label), "kobo"), "%s/%s label: %s", c.CheckKey, q.Name, q.Label)
		}
	}

	// naira strings are converted to kobo; commas, the naira sign and decimals are fine
	v, err := SaveWarningSettingFlex(w.steward, "large_payment", nil, map[string]json.RawMessage{"threshold_kobo": raw(`"100,000"`)})
	require.NoError(t, err)
	for _, q := range v.Params {
		if q.Name == "threshold_kobo" {
			require.Equal(t, int64(10_000_000), q.Value)
			require.Equal(t, "100000", q.ValueText)
		}
	}
	v, err = SaveWarningSettingFlex(w.steward, "account_low", nil, map[string]json.RawMessage{"floor_kobo": raw(`"₦12,500.50"`)})
	require.NoError(t, err)
	require.Equal(t, int64(1_250_050), v.Params[0].Value)
	require.Equal(t, "12500.50", v.Params[0].ValueText)
	// zero is allowed for a limit (the minimum is 0)
	v, err = SaveWarningSettingFlex(w.steward, "account_low", nil, map[string]json.RawMessage{"floor_kobo": raw(`"0"`)})
	require.NoError(t, err)
	require.Equal(t, int64(0), v.Params[0].Value)
	// a JSON number is still the stored value (kobo), for compatibility
	v, err = SaveWarningSettingFlex(w.steward, "account_low", nil, map[string]json.RawMessage{"floor_kobo": raw(`5000000`)})
	require.NoError(t, err)
	require.Equal(t, "50000", v.Params[0].ValueText)
	// days given as a string or number
	v, err = SaveWarningSettingFlex(w.steward, "large_payment", nil, map[string]json.RawMessage{"lookback_days": raw(`"4"`)})
	require.NoError(t, err)
	require.Equal(t, int64(4), v.Params[1].Value)
}

func TestWarningLimitBoundsAndBadNairaAreRefusedPlainly(t *testing.T) {
	w := newWorld(t)
	for _, bad := range []string{`"100.555"`, `"abc"`, `"-5"`, `"11000000000"`, `""`, `"1,2,3.4.5"`} {
		_, err := SaveWarningSettingFlex(w.steward, "large_payment", nil, map[string]json.RawMessage{"threshold_kobo": raw(bad)})
		require.Error(t, err, bad)
		require.Contains(t, err.Error(), "Payment size that counts as large", bad)
	}
	_, err := SaveWarningSettingFlex(w.steward, "large_payment", nil, map[string]json.RawMessage{"threshold_kobo": raw(`"11000000000"`)})
	require.Contains(t, err.Error(), "must be between ₦0 and ₦10,000,000,000.")
	_, err = SaveWarningSettingFlex(w.steward, "budget_burn", nil, map[string]json.RawMessage{"min_days": raw(`"99"`)})
	require.Contains(t, err.Error(), "must be between 1 and 28")
	_, err = SaveWarningSettingFlex(w.steward, "budget_burn", nil, map[string]json.RawMessage{"min_days": raw(`1.5`)})
	require.Error(t, err)
	_, err = SaveWarningSettingFlex(w.steward, "budget_burn", nil, map[string]json.RawMessage{"nope": raw(`3`)})
	require.Contains(t, err.Error(), "I do not know the limit")
	// nothing was changed by the refused calls
	list, _ := ListWarningSettings(w.steward)
	require.Equal(t, int64(5_000_000), paramOf(t, list, "large_payment", "threshold_kobo").Value)
	// others are refused
	other := finUser(t, w.db, "someone", userModel.ROLE_ADMIN)
	_, err = SaveWarningSettingFlex(other, "large_payment", nil, map[string]json.RawMessage{"lookback_days": raw(`3`)})
	require.ErrorIs(t, err, ErrNotFinance)
}

func TestFinanceSettingsDetailInNaira(t *testing.T) {
	w := newWorld(t)
	d, err := GetSettingsDetail(w.steward)
	require.NoError(t, err)
	require.Len(t, d, 3)
	require.Equal(t, "receipt_large_threshold_kobo", d[0].Key)
	require.Equal(t, UnitNaira, d[0].Unit)
	require.Equal(t, "20000", d[0].ValueText)
	require.Equal(t, int64(2_000_000), d[0].Value)
	require.Equal(t, UnitDays, d[1].Unit)

	d, err = SaveSettingsFlex(w.steward, map[string]json.RawMessage{"receipt_large_threshold_kobo": raw(`"35,000.50"`), "receipt_days_small": raw(`"10"`)})
	require.NoError(t, err)
	require.Equal(t, "35000.50", d[0].ValueText)
	require.Equal(t, int64(3_500_050), d[0].Value)
	require.Equal(t, int64(10), settingValue(w.db, "receipt_days_small"))
	// older callers sending kobo as a number still work
	_, err = SaveSettingsFlex(w.steward, map[string]json.RawMessage{"receipt_large_threshold_kobo": raw(`2000000`)})
	require.NoError(t, err)
	require.Equal(t, int64(2_000_000), settingValue(w.db, "receipt_large_threshold_kobo"))

	for _, c := range []struct{ key, val, want string }{
		{"receipt_large_threshold_kobo", `"abc"`, "A payment this size or more is large"},
		{"receipt_large_threshold_kobo", `"99999999999"`, "must be between ₦0 and ₦10,000,000,000."},
		{"receipt_days_small", `"0"`, "must be between 1 and 90."},
		{"receipt_days_large", `"91"`, "must be between 1 and 90."},
		{"unknown_thing", `"1"`, "I do not know the setting"},
	} {
		_, err = SaveSettingsFlex(w.steward, map[string]json.RawMessage{c.key: raw(c.val)})
		require.Error(t, err, c.key+c.val)
		require.Contains(t, err.Error(), c.want)
	}
	other := finUser(t, w.db, "adm", userModel.ROLE_ADMIN)
	_, err = GetSettingsDetail(other)
	require.ErrorIs(t, err, ErrNotFinance)
	_, err = SaveSettingsFlex(other, map[string]json.RawMessage{"receipt_days_small": raw(`3`)})
	require.ErrorIs(t, err, ErrNotFinance)
}

func TestPeoplePickerIsActiveOnlyAndPrivate(t *testing.T) {
	w := newWorld(t)
	db := w.db
	mk := func(first, last, user, status string, roles ...userModel.Role) userModel.Users {
		u := finUser(t, db, user, roles...)
		require.NoError(t, db.Model(&userModel.Users{}).Where("id = ?", u.ID).Updates(map[string]interface{}{
			"firstname": first, "lastname": last, "othername": "Okon", "status": status, "contact": "08031234567"}).Error)
		em := user + "@secret.example"
		require.NoError(t, db.Model(&userModel.Users{}).Where("id = ?", u.ID).Update("email", em).Error)
		return u
	}
	ada := mk("Ada", "Zed", "ada.z", "active", userModel.ROLE_ACCESS_CONTROL, userModel.ROLE_QUICK_RESPONSE)
	bola := mk("Bola", "Yaw", "bola.y", "active")
	gone := mk("Adaeze", "Deleted", "ada.gone", "active")
	require.NoError(t, db.Delete(&userModel.Users{}, gone.ID).Error)
	mk("Adamu", "Suspended", "ada.sus", "suspended")
	mk("Adaobi", "Inactive", "ada.inact", "inactive")

	got, err := SearchPeople(w.steward, "", 0, 0)
	require.NoError(t, err)
	names := []string{}
	for _, p := range got {
		names = append(names, p.Name)
	}
	require.Equal(t, []string{"Ada Zed", "Bola Yaw", "steward T"}, names, "sorted by name; deleted, suspended and inactive left out; the holder is shown")
	for i := 1; i < len(got); i++ {
		require.LessOrEqual(t, strings.ToLower(got[i-1].Name), strings.ToLower(got[i].Name))
	}
	require.Equal(t, []string{"Access Control", "QRF"}, got[0].RoleLabels)
	require.Equal(t, []string{}, got[1].RoleLabels)
	_ = ada
	_ = bola

	b, _ := json.Marshal(got)
	for _, secret := range []string{"08031234567", "secret.example", "ada.z", "bola.y", "contact", "email", "user_name", "photo", "password"} {
		require.NotContains(t, string(b), secret)
	}
	var keys map[string]interface{}
	var arr []map[string]interface{}
	require.NoError(t, json.Unmarshal(b, &arr))
	keys = arr[0]
	require.Len(t, keys, 3, "only id, name and role_labels")

	// matches first, last and other name and username, any case; several words all have to match
	for q, want := range map[string]string{"ADA": "Ada Zed", "zed": "Ada Zed", "okon": "Ada Zed", "ada.z": "Ada Zed", "bola y": "Bola Yaw", "yaw bo": "Bola Yaw"} {
		r, err := SearchPeople(w.steward, q, 0, 0)
		require.NoError(t, err, q)
		require.NotEmpty(t, r, q)
		require.Equal(t, want, r[0].Name, q)
	}
	r, _ := SearchPeople(w.steward, "adaeze", 0, 0)
	require.Empty(t, r, "deleted")
	r, _ = SearchPeople(w.steward, "suspended", 0, 0)
	require.Empty(t, r)
	r, _ = SearchPeople(w.steward, "nobody here", 0, 0)
	require.Empty(t, r)
	r, _ = SearchPeople(w.steward, "100%", 0, 0)
	require.Empty(t, r, "percent signs and underscores are text, not wildcards")
	r, _ = SearchPeople(w.steward, "_", 0, 0)
	require.Empty(t, r, "the underscore is text, not 'any one letter'")

	// limit and paging
	for i := 0; i < 60; i++ {
		mk("Many", "P"+strings.Repeat("x", i%3)+string(rune('a'+i%26)), "many"+strings.Repeat("n", i), "active")
	}
	r, _ = SearchPeople(w.steward, "many", 0, 0)
	require.Len(t, r, 20, "default limit")
	r, _ = SearchPeople(w.steward, "many", 500, 0)
	require.Len(t, r, 50, "never more than 50")
	r, _ = SearchPeople(w.steward, "many", 7, 0)
	require.Len(t, r, 7)
	r2, _ := SearchPeople(w.steward, "many", 7, 7)
	require.Len(t, r2, 7)
	require.NotEqual(t, r[0].ID, r2[0].ID)
	r, _ = SearchPeople(w.steward, "many", -3, -9)
	require.Len(t, r, 20)

	// everyone else is refused
	for _, u := range []userModel.Users{finUser(t, db, "a1", userModel.ROLE_ADMIN), finUser(t, db, "a2", userModel.ROLE_GIDEON), finUser(t, db, "a3")} {
		_, err := SearchPeople(u, "", 0, 0)
		require.ErrorIs(t, err, ErrNotFinance)
	}
}
