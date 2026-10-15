package usecase

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attModel "github.com/ksf-service/pkg/attendance/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	insUsecase "github.com/ksf-service/pkg/insights/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

var insSeq int

func seedIncident(t *testing.T, w secW, opID uint, sev string, daysBack int) {
	insSeq++
	id := opID
	at := time.Now().In(timeutilWAT()).AddDate(0, 0, -daysBack)
	require.NoError(t, w.db.Create(&incModel.Incident{IncidentCode: fmt.Sprintf("A-%d", insSeq), Title: "x", Severity: sev, Status: "Open", OperationId: &id, CreatorId: w.admin.ID, CreatedAt: at}).Error)
}

func seedCheckins(t *testing.T, w secW, opID uint, days int) {
	for d := 0; d < days; d++ {
		for i := 0; i < 3+d%3; i++ {
			u := userModel.Users{Firstname: "p", Lastname: "T", UserName: fmt.Sprintf("q%d-%d-%d", opID, d, i), Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
			require.NoError(t, w.db.Create(&u).Error)
			at := time.Now().In(timeutilWAT()).AddDate(0, 0, -d)
			require.NoError(t, w.db.Create(&attModel.Attendance{UserId: u.ID, OperationId: opID, Day: at.Format("2006-01-02"), CheckedInAt: at}).Error)
		}
	}
}

func TestTheAdminAsksForChartsInEverydayWords(t *testing.T) {
	w := newSecAsstWorld(t)
	insUsecase.ClearCache()
	var op uint
	require.NoError(t, w.db.Raw(`SELECT id FROM operations LIMIT 1`).Scan(&op).Error)
	for i := 0; i < 5; i++ {
		seedIncident(t, w, op, "high", i)
	}
	seedIncident(t, w, op, "low", 3)
	seedCheckins(t, w, op, 20)

	// a pie chart of incidents by severity, from one sentence
	r := say(t, w.admin, "show incidents by severity as a pie chart")
	require.Equal(t, "ins-chart", r.Flow, said(r))
	require.Len(t, r.Charts, 1)
	c := r.Charts[0]
	require.Equal(t, "pie", c.Type)
	require.Equal(t, "Incidents by severity", c.Title)
	require.Equal(t, "High", c.Series[0].Points[0].Label)
	require.Equal(t, 5.0, c.Series[0].Points[0].Value)
	require.Contains(t, said(r), "High has the largest share")

	// one-tap follow-ups show the same thing another way
	var asTable *model.Option
	for i := range r.Menu {
		if r.Menu[i].Label == "As a table" {
			asTable = &r.Menu[i]
		}
	}
	require.NotNil(t, asTable, "follow-up buttons are offered")
	r2, err := Message(w.admin, model.Request{Flow: asTable.Flow, Fields: asTable.Fields})
	require.NoError(t, err)
	require.Equal(t, "table", r2.Charts[0].Type)

	// a forecast
	r = say(t, w.admin, "predict check-ins for next week")
	require.Equal(t, "ins-chart", r.Flow, said(r))
	require.NotNil(t, r.Charts[0].Forecast, said(r))
	require.Len(t, r.Charts[0].Forecast.Points, 7)
	require.Contains(t, said(r), "Estimate for the next 7 days")

	// the period and the chart type from the sentence
	r = say(t, w.admin, "what is the incident trend over the last 90 days")
	require.Equal(t, "ins-chart", r.Flow, said(r))
	require.Equal(t, "line", r.Charts[0].Type)
	require.Equal(t, "the last 90 days (Nigerian time)", r.Charts[0].Subtitle)

	// top N as a ranking
	r = say(t, w.admin, "top 5 operations by incidents")
	require.Equal(t, "ins-chart", r.Flow, said(r))
	require.Equal(t, "hbar", r.Charts[0].Type)
	require.Equal(t, "Incidents by operation", r.Charts[0].Title)

	// a comparison
	r = say(t, w.admin, "compare check-ins this month versus before")
	require.Equal(t, "ins-chart", r.Flow, said(r))
	require.Len(t, r.Charts[0].Series, 2)

	// why did it change
	for i := 0; i < 6; i++ {
		seedIncident(t, w, op, "high", 40+i) // earlier period: 6 more
	}
	r = say(t, w.admin, "why did incidents go down")
	require.Equal(t, "ins-why", r.Flow, said(r))
	require.NotEmpty(t, r.Charts)
	require.Contains(t, strings.ToLower(said(r)), "incidents")

	// the overview
	r = say(t, w.admin, "give me the analytics overview")
	require.Equal(t, "ins-overview", r.Flow, said(r))
	require.Len(t, r.Charts, 5)
}

func TestOnlyTheAdminGetsAnalyticsFromTheAssistant(t *testing.T) {
	w := newSecAsstWorld(t)
	for _, who := range []userModel.Users{w.sec, w.gideon, w.mia} {
		for _, s := range []string{"show incidents as a pie chart", "predict check-ins for next week", "give me the analytics overview"} {
			fl := pickFlow(w.db, who, s)
			if fl != nil {
				require.False(t, strings.HasPrefix(fl.ID, "ins-"), "%s must not reach %s", who.UserName, fl.ID)
			}
		}
		_, err := Message(who, model.Request{Flow: "ins-chart"})
		require.Error(t, err)
	}
	// the endpoint itself refuses too
	_, err := insUsecase.Overview(w.sec, "30d")
	require.Error(t, err)
}

// The Admin only receives from the Secretariat: asking for its numbers gets a plain "I do not have that measure",
// never a neighbouring chart (for example meeting attendance must not turn into check-in turnout).
func TestTheAdminCannotChartTheSecretariatsNumbers(t *testing.T) {
	w := newSecAsstWorld(t)
	insUsecase.ClearCache()
	// Some of these are caught first by the Secretariat wall (a refusal), the rest reach the chart task: none ever
	// draws a chart, and the ones that reach it say plainly that the measure does not exist.
	for _, ask := range []string{"show a chart of letters sealed", "show a chart of roll call attendance", "draw a graph of attendance at meetings",
		"show a chart of actions created", "pie chart of overdue actions", "show the trend of secretariat actions"} {
		r := say(t, w.admin, ask)
		require.Empty(t, r.Charts, ask+": "+said(r))
		if r.Flow == "ins-chart" {
			require.Contains(t, said(r), "I do not have that measure", ask)
		}
	}
	r := say(t, w.admin, "draw a graph of attendance at meetings")
	require.Equal(t, "ins-chart", r.Flow, said(r))
	require.Contains(t, said(r), "I do not have that measure")
	require.Equal(t, "", detectMetric("letters sealed this month"))
	require.Equal(t, "checkins", detectMetric("check ins this month"))
}
