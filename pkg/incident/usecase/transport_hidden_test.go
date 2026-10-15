package usecase

import (
	"testing"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// Owner decision: an M&E-only account gets no transport data anywhere. Transport reports (report_type "transport")
// are left out of its incident list, export, single lookup, escalations and risk patterns. Admin is unaffected, and
// an M&E account that also holds a Transport role is decided by that role.
func TestTransportReportsHiddenFromMonitoringOnly(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &model.Incident{}))
	for _, in := range []model.Incident{
		{ID: 1, IncidentCode: "INC-1", CreatorId: 5, ReportType: "transport", Severity: "critical"},
		{ID: 2, IncidentCode: "INC-2", CreatorId: 5, ReportType: "access_control", Severity: "critical"},
		{ID: 3, IncidentCode: "INC-3", CreatorId: 5, ReportType: "", Severity: "low"},
	} {
		in := in
		require.NoError(t, db.Omit("Creator").Create(&in).Error)
	}
	require.NoError(t, db.Exec("UPDATE incidents SET report_type = NULL WHERE id = 3").Error)
	database.SetTestDB(db)

	holds := func(roles ...userModel.Role) userModel.Users {
		u := userModel.Users{ID: 50}
		for _, r := range roles {
			rr := userModel.Roles{Name: r}
			u.Roles = append(u.Roles, userModel.UserRoles{Role: &rr})
		}
		return u
	}
	ids := func(in []model.Incident) []uint {
		out := []uint{}
		for _, i := range in {
			out = append(out, uint(i.ID))
		}
		return out
	}
	meOnly := holds(userModel.ROLE_MONITORING)
	admin := holds(userModel.ROLE_ADMIN)
	meLead := holds(userModel.ROLE_MONITORING, userModel.ROLE_TRANSPORT_LEAD)

	// The helper used by every list.
	var raw []uint
	require.NoError(t, withoutTransportReports(db.Table("incidents")).Order("id").Pluck("id", &raw).Error)
	require.Equal(t, []uint{2, 3}, raw, "a report with no type is kept; the transport one is left out")

	require.True(t, HideFromMonitoringOnly(model.Incident{ReportType: "transport"}, meOnly))
	require.False(t, HideFromMonitoringOnly(model.Incident{ReportType: "transport"}, admin))
	require.False(t, HideFromMonitoringOnly(model.Incident{ReportType: "transport"}, meLead))
	require.False(t, HideFromMonitoringOnly(model.Incident{ReportType: "access_control"}, meOnly))

	// Export and the critical list.
	got, err := GetAllIncidentsForExport(meOnly, "", "", nil, nil)
	require.NoError(t, err)
	require.ElementsMatch(t, []uint{2, 3}, ids(got))
	got, err = GetAllIncidentsForExport(admin, "", "", nil, nil)
	require.NoError(t, err)
	require.ElementsMatch(t, []uint{1, 2, 3}, ids(got))
	got, err = GetEscalatedIncidents(meOnly)
	require.NoError(t, err)
	require.Equal(t, []uint{2}, ids(got))
	got, err = GetEscalatedIncidents(meLead)
	require.NoError(t, err)
	require.ElementsMatch(t, []uint{1, 2}, ids(got))

	// One report by id.
	_, err = GetIncidentByIDFor(1, meOnly)
	require.Error(t, err, "a transport report is not found for an M&E-only account")
	one, err := GetIncidentByIDFor(2, meOnly)
	require.NoError(t, err)
	require.Equal(t, 2, int(one.ID))
	_, err = GetIncidentByIDFor(1, admin)
	require.NoError(t, err)

	// The everyday list (Admin/M&E branch).
	got, err = GetIncidents(meOnly)
	require.NoError(t, err)
	require.ElementsMatch(t, []uint{2, 3}, ids(got))
	got, err = GetIncidents(admin)
	require.NoError(t, err)
	require.ElementsMatch(t, []uint{1, 2, 3}, ids(got))
}
