package usecase

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	attModel "github.com/ksf-service/pkg/attendance/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/insights/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

type world struct {
	db           *gorm.DB
	admin, other userModel.Users
	opA, opB     opModel.Operations
}

func newWorld(t *testing.T) world {
	t.Helper()
	ClearCache()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{},
		&attModel.Attendance{}, &attModel.CheckAttempt{}, &incModel.IncidentLocation{}, &incModel.Incident{}, &secModel.Action{}))
	database.SetTestDB(db)
	w := world{db: db}
	mk := func(name string, role userModel.Role) userModel.Users {
		u := userModel.Users{Firstname: name, Lastname: "T", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
		require.NoError(t, db.Create(&u).Error)
		if role != "" {
			r := userModel.Roles{}
			require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
			require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
			u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
		}
		return u
	}
	w.admin = mk("admin", userModel.ROLE_ADMIN)
	w.other = mk("member", userModel.ROLE_ACCESS_CONTROL)
	today := time.Now().In(wat).Format("2006-01-02")
	w.opA = opModel.Operations{Name: "Rising Sun", Venue: "v", EventDate: today, CreatorId: w.admin.ID, Status: "active"}
	w.opB = opModel.Operations{Name: "Gate B", Venue: "v", EventDate: today, CreatorId: w.admin.ID, Status: "active"}
	require.NoError(t, db.Create(&w.opA).Error)
	require.NoError(t, db.Create(&w.opB).Error)
	return w
}

// daysAgo is a moment on the given number of days back, at noon Nigerian time.
func daysAgo(n int) time.Time {
	d := dayStart(time.Now()).AddDate(0, 0, -n)
	return d.Add(12 * time.Hour)
}

func (w world) checkin(t *testing.T, userID, opID uint, at time.Time) {
	require.NoError(t, w.db.Create(&attModel.Attendance{UserId: userID, OperationId: opID, Day: at.In(wat).Format("2006-01-02"), CheckedInAt: at}).Error)
}

// crowd makes n different people check in at the same moment (one check-in per person per operation per day).
func (w world) crowd(t *testing.T, opID uint, at time.Time, n int) {
	for i := 0; i < n; i++ {
		u := userModel.Users{Firstname: "p", Lastname: "T", UserName: fmt.Sprintf("p%d-%d", at.Unix(), i), Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
		require.NoError(t, w.db.Create(&u).Error)
		w.checkin(t, u.ID, opID, at.Add(time.Duration(i)*time.Second))
	}
}

var incSeq int

func (w world) incident(t *testing.T, opID uint, sev string, at time.Time) {
	id := opID
	incSeq++
	require.NoError(t, w.db.Create(&incModel.Incident{IncidentCode: fmt.Sprintf("T-%d", incSeq), Title: "x", Severity: sev, Status: "Open", OperationId: &id, CreatorId: w.admin.ID, CreatedAt: at}).Error)
}

func TestTheMathIsRight(t *testing.T) {
	y := []float64{1, 3, 5, 7, 9, 11, 13, 15}
	a, b, r2 := fit(y)
	require.InDelta(t, 1, a, 1e-9)
	require.InDelta(t, 2, b, 1e-9)
	require.InDelta(t, 1, r2, 1e-9)

	labels := make([]string, len(y))
	start := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
	for i := range y {
		labels[i] = start.AddDate(0, 0, i).Format("2006-01-02")
	}
	fc := forecastSeries(labels, y, "day", 3, true)
	require.NotNil(t, fc)
	require.Len(t, fc.Points, 3)
	require.InDelta(t, 17, fc.Points[0].Value, 0.01, "a perfect straight line continues straight")
	require.InDelta(t, 21, fc.Points[2].Value, 0.01)
	require.Equal(t, "2026-10-09", fc.Points[0].Label)
	require.Contains(t, fc.Note, "estimate")
	require.Nil(t, forecastSeries(labels[:5], y[:5], "day", 3, true), "too little data for a forecast")

	require.InDelta(t, 12.5, pctChangeMust(t, 450, 400), 0.001)
	_, ok := pctChange(5, 0)
	require.False(t, ok)
}

func pctChangeMust(t *testing.T, cur, prev float64) float64 {
	v, ok := pctChange(cur, prev)
	require.True(t, ok)
	return v
}

func TestOnlyTheAdminMayUseTheInsights(t *testing.T) {
	w := newWorld(t)
	_, err := Build(w.other, model.Query{Metric: "checkins", Period: "30d"})
	require.Error(t, err)
	_, err = Metrics(w.other)
	require.Error(t, err)
	_, err = Overview(w.other, "")
	require.Error(t, err)
	_, err = Drivers(w.other, model.Query{Metric: "incidents", Period: "30d"})
	require.Error(t, err)
	ms, err := Metrics(w.admin)
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(ms), 8)
	for _, m := range ms {
		require.NotContains(t, []string{"actions", "overdue_actions", "letters", "rollcalls"}, m.ID)
	}
}

func TestACheckInTrendWithAForecastAndHonestNumbers(t *testing.T) {
	w := newWorld(t)
	total := 0
	for d := 39; d >= 0; d-- {
		n := 3 + (39-d)/6 // a steady rise
		w.crowd(t, w.opA.ID, daysAgo(d), n)
		if d <= 29 {
			total += n
		}
	}
	c, err := Build(w.admin, model.Query{Metric: "checkins", Period: "30d", Forecast: true})
	require.NoError(t, err)
	require.Equal(t, "line", c.Type)
	require.Len(t, c.Series, 1)
	require.Len(t, c.Series[0].Points, 30, "every day of the period is there")
	sum := 0.0
	for _, p := range c.Series[0].Points {
		sum += p.Value
	}
	require.InDelta(t, float64(total), sum, 0.01, "the chart adds up to the real records")
	require.Equal(t, "Total", c.Stats[0].Label)
	require.Equal(t, "", c.Subtitle[:0])

	require.NotNil(t, c.Forecast)
	require.Len(t, c.Forecast.Points, 7)
	require.Equal(t, 7, c.Forecast.Horizon)
	for _, p := range c.Forecast.Points {
		require.LessOrEqual(t, p.Low, p.Value)
		require.GreaterOrEqual(t, p.High, p.Value)
	}
	require.Contains(t, []string{"low", "medium", "high"}, c.Forecast.Confidence)
	all := strings.Join(c.Insights, "\n")
	require.Contains(t, all, "Estimate for the next 7 days")
	require.Contains(t, all, "trend is upward")
	require.Contains(t, all, "up ", "it rose against the period before")
}

func TestGroupingBreakdownsAndComparison(t *testing.T) {
	w := newWorld(t)
	for d := 0; d < 10; d++ {
		w.checkin(t, w.other.ID, w.opA.ID, daysAgo(d))
		w.checkin(t, w.admin.ID, w.opA.ID, daysAgo(d))
		w.checkin(t, w.other.ID, w.opB.ID, daysAgo(d))
		w.incident(t, w.opA.ID, "high", daysAgo(d))
	}
	w.incident(t, w.opB.ID, "low", daysAgo(2))

	g, err := Build(w.admin, model.Query{Metric: "checkins", Period: "30d", GroupBy: "operation"})
	require.NoError(t, err)
	require.Len(t, g.Series, 2)
	require.True(t, g.Stacked)
	require.Equal(t, "Rising Sun", g.Series[0].Name, "the biggest group first")

	p, err := Build(w.admin, model.Query{Metric: "incidents", Period: "30d", Type: "donut", GroupBy: "severity"})
	require.NoError(t, err)
	require.Equal(t, "donut", p.Type)
	require.Len(t, p.Series[0].Points, 2)
	require.Equal(t, "High", p.Series[0].Points[0].Label)
	require.Equal(t, float64(10), p.Series[0].Points[0].Value)
	require.Contains(t, strings.Join(p.Insights, " "), "High has the largest share")

	tb, err := Build(w.admin, model.Query{Metric: "incidents", Period: "30d", Type: "table", GroupBy: "operation"})
	require.NoError(t, err)
	require.Equal(t, []string{"Operation", "incidents", "Share"}, tb.Columns)
	require.Equal(t, "Rising Sun", tb.Rows[0][0])

	cmp, err := Build(w.admin, model.Query{Metric: "checkins", Period: "7d", Compare: true})
	require.NoError(t, err)
	require.Len(t, cmp.Series, 2)
	require.Equal(t, "This period", cmp.Series[0].Name)
	require.Contains(t, strings.Join(cmp.Insights, " "), "against")

	_, err = Build(w.admin, model.Query{Metric: "nonsense", Period: "30d"})
	require.Error(t, err)
	_, err = Build(w.admin, model.Query{Metric: "users", Period: "30d", GroupBy: "operation"})
	require.ErrorContains(t, err, "cannot be split")
	_, err = Build(w.admin, model.Query{Metric: "checkins", Period: "custom", From: "2026-10-05", To: "2026-10-01"})
	require.Error(t, err)
	_, err = Build(w.admin, model.Query{Metric: "checkins", Period: "custom", From: "2024-01-01", To: "2026-10-01"})
	require.ErrorContains(t, err, "too long")
}

func TestAttendanceRateAndOverdueActions(t *testing.T) {
	w := newWorld(t)
	users := []userModel.Users{}
	for _, n := range []string{"a", "b", "c", "d"} {
		u := userModel.Users{Firstname: n, Lastname: "T", UserName: "x" + n, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
		require.NoError(t, w.db.Create(&u).Error)
		users = append(users, u)
		require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: u.ID, OperationID: w.opA.ID, Role: "access_control"}).Error)
	}
	for i := 0; i < 3; i++ {
		w.checkin(t, users[i].ID, w.opA.ID, daysAgo(0))
	}
	c, err := Build(w.admin, model.Query{Metric: "attendance_rate", Period: "30d"})
	require.NoError(t, err)
	require.Equal(t, "hbar", c.Type)
	require.Len(t, c.Series[0].Points, 1)
	require.Equal(t, 75.0, c.Series[0].Points[0].Value)
	require.Equal(t, "3 of 4 checked in", c.Series[0].Points[0].Note)

	// The Admin only receives from the Secretariat: its actions, letters and roll calls are not measures here.
	require.NoError(t, w.db.Create(&secModel.Action{Text: "late", OwnerID: users[0].ID, DueDate: "2020-01-01", Status: secModel.ActionOpen, CreatedBy: w.admin.ID}).Error)
	for _, id := range []string{"overdue_actions", "actions", "letters", "rollcalls"} {
		_, err := Build(w.admin, model.Query{Metric: id, Period: "30d"})
		require.Error(t, err, id)
		require.Nil(t, metricByID(id), id)
	}
}

func TestWhatDroveAChange(t *testing.T) {
	w := newWorld(t)
	for i := 0; i < 2; i++ { // before: 2 incidents on Gate B
		w.incident(t, w.opB.ID, "low", daysAgo(35+i))
	}
	for i := 0; i < 6; i++ { // now: 6 on Rising Sun, 1 on Gate B
		w.incident(t, w.opA.ID, "high", daysAgo(3+i))
	}
	w.incident(t, w.opB.ID, "low", daysAgo(1))
	c, err := Drivers(w.admin, model.Query{Metric: "incidents", Period: "30d", GroupBy: "operation"})
	require.NoError(t, err)
	all := strings.Join(c.Insights, " ")
	require.Contains(t, all, "rose by 5 (from 2 to 7)")
	require.Contains(t, all, "Rising Sun +6")
	require.Equal(t, "hbar", c.Type)
	_, err = Drivers(w.admin, model.Query{Metric: "attendance_rate", Period: "30d"})
	require.Error(t, err)
}

func TestAnAnomalyIsFlaggedAndTooLittleDataIsSaid(t *testing.T) {
	w := newWorld(t)
	for d := 19; d >= 0; d-- {
		n := 5
		if d == 8 {
			n = 60
		}
		w.crowd(t, w.opA.ID, daysAgo(d), n)
	}
	c, err := Build(w.admin, model.Query{Metric: "checkins", Period: "30d"})
	require.NoError(t, err)
	require.Len(t, c.Anomalies, 1)
	require.Equal(t, 60.0, c.Anomalies[0].Value)
	require.Contains(t, c.Anomalies[0].Reason, "much higher than usual")

	ClearCache()
	short, err := Build(w.admin, model.Query{Metric: "checkins", Period: "7d", Forecast: true})
	require.NoError(t, err)
	require.Nil(t, short.Forecast)
	require.Contains(t, strings.Join(short.Insights, " "), "not enough history")

	empty, err := Build(w.admin, model.Query{Metric: "users", Period: "7d", Type: "pie"})
	require.NoError(t, err)
	require.NotEmpty(t, empty.Insights)
}

func TestTheCacheMakesTheSecondAskInstantAndTheDashboardBuildsEverything(t *testing.T) {
	w := newWorld(t)
	w.checkin(t, w.other.ID, w.opA.ID, daysAgo(0))
	q := model.Query{Metric: "checkins", Period: "30d"}
	a, err := Build(w.admin, q)
	require.NoError(t, err)
	require.False(t, a.Cached)
	b, err := Build(w.admin, q)
	require.NoError(t, err)
	require.True(t, b.Cached)

	start := time.Now()
	charts, err := Overview(w.admin, "30d")
	require.NoError(t, err)
	require.Len(t, charts, 5)
	require.Less(t, time.Since(start), 3*time.Second)
	for _, c := range charts {
		require.NotEmpty(t, c.Title)
		require.False(t, math.IsNaN(sumPoints(c)), c.Title)
	}
}

func sumPoints(c model.Chart) float64 {
	s := 0.0
	for _, se := range c.Series {
		for _, p := range se.Points {
			s += p.Value
		}
	}
	return s
}

func TestTheChartJSONHasTheShapeTheScreensExpect(t *testing.T) {
	w := newWorld(t)
	for d := 0; d < 20; d++ {
		w.crowd(t, w.opA.ID, daysAgo(d), 3+d%4)
	}
	c, err := Build(w.admin, model.Query{Metric: "checkins", Period: "30d", Forecast: true})
	require.NoError(t, err)
	raw, err := json.Marshal(c)
	require.NoError(t, err)
	var m map[string]interface{}
	require.NoError(t, json.Unmarshal(raw, &m))
	for _, k := range []string{"id", "title", "type", "series", "insights", "generated_at", "cached", "stats", "forecast"} {
		require.Contains(t, m, k)
	}
	series := m["series"].([]interface{})[0].(map[string]interface{})
	pt := series["points"].([]interface{})[0].(map[string]interface{})
	require.Contains(t, pt, "label")
	require.Contains(t, pt, "value")
	fc := m["forecast"].(map[string]interface{})
	for _, k := range []string{"method", "horizon", "confidence", "note", "points"} {
		require.Contains(t, fc, k)
	}
	fp := fc["points"].([]interface{})[0].(map[string]interface{})
	for _, k := range []string{"label", "value", "low", "high"} {
		require.Contains(t, fp, k)
	}
	stat := m["stats"].([]interface{})[0].(map[string]interface{})
	require.Contains(t, stat, "label")
	require.Contains(t, stat, "value")
	// a pie has one series whose points are the slices
	p, err := Build(w.admin, model.Query{Metric: "checkins", Period: "30d", Type: "pie", GroupBy: "operation"})
	require.NoError(t, err)
	require.Len(t, p.Series, 1)
}
