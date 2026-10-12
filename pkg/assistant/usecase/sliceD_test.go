package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	findingsModel "github.com/ksf-service/pkg/findings/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func seedFinding(t *testing.T, db *gorm.DB, key, title, sev, status string) findingsModel.Finding {
	t.Helper()
	require.NoError(t, db.AutoMigrate(&findingsModel.Finding{}, &findingsModel.JobRun{}))
	f := findingsModel.Finding{DedupeKey: key, Kind: "op_no_gideon", SubjectType: "operation", SubjectID: 1, SubjectLabel: "Ops X",
		Severity: sev, Title: title, Why: "It has nobody in charge.", Suggestion: "Assign a Gideon.", Status: status,
		FirstSeen: time.Now().Add(-3 * time.Hour), LastSeen: time.Now(), OpenedAt: time.Now().Add(-3 * time.Hour), Occurrences: 1}
	require.NoError(t, db.Create(&f).Error)
	return f
}

func TestAnyProblemsShowsWhatTheSystemFoundAndWhy(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	seedFinding(t, db, "op_no_gideon:operation:1", "Ops X has no Gideon", "critical", "open")
	seedFinding(t, db, "op_thin_roster:operation:2", "Ops Y has nobody on its roster", "warning", "open")

	r := send(t, admin, model.Response{}, "any problems?", "", false)
	require.Equal(t, "adm-attention", r.Flow, said(r))
	require.Contains(t, said(r), "Ops X has no Gideon")
	require.Contains(t, said(r), "critical, open")
	require.Contains(t, said(r), "What to do: Assign a Gideon.")
	// the critical one comes before the warning
	require.Less(t, indexOf(said(r), "Ops X has no Gideon"), indexOf(said(r), "Ops Y has nobody"))
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}

func TestMarkingAProblemAsSeenAndClosingIt(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	f := seedFinding(t, db, "op_no_gideon:operation:1", "Ops X has no Gideon", "critical", "open")

	r := send(t, admin, model.Response{Flow: "adm-finding-ack", Fields: map[string]string{"finding": numStr(f.ID), "inote": model.Skip}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "marked as seen")
	require.Contains(t, said(r), "Checked: it now shows as seen.")

	r = send(t, admin, model.Response{Flow: "adm-finding-resolve", Fields: map[string]string{"finding": numStr(f.ID), "inote": "Assigned Kemi"}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, admin, r, "", "", true)
	require.Contains(t, said(r), "is closed")
	var got findingsModel.Finding
	require.NoError(t, db.First(&got, f.ID).Error)
	require.Equal(t, "resolved", got.Status)
}

func TestOnlyTheAdminCanUseTheProblemFlows(t *testing.T) {
	db := asstDB(t)
	member := asstUser(t, db, "Dan", "Member", "dan", userModel.ROLE_ACCESS_CONTROL)
	for _, id := range []string{"adm-attention", "adm-finding-ack", "adm-finding-resolve", "adm-run-checks"} {
		_, err := Message(member, model.Request{Flow: id})
		require.Error(t, err, id)
	}
	r := send(t, member, model.Response{}, "any problems", "", false)
	require.NotEqual(t, "adm-attention", r.Flow)
}

func TestRunningTheChecksFromTheAssistant(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	require.NoError(t, db.AutoMigrate(&findingsModel.Finding{}, &findingsModel.JobRun{}))
	r := send(t, admin, model.Response{}, "check for problems now", "", false)
	require.Equal(t, "adm-run-checks", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "checks")
}
