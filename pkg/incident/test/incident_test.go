package test

import (
	"fmt"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/incident/usecase"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupIncidentTestDB(t *testing.T) *gorm.DB {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)

	err = db.AutoMigrate(
		&userModel.Users{},
		&operationsModel.Operations{},
		&model.IncidentLocation{},
		&model.Incident{},
	)
	require.NoError(t, err)

	database.SetTestDB(db)
	return db
}

func actorWithRole(id uint, role userModel.Role) userModel.Users {
	return userModel.Users{
		ID: id,
		Roles: []userModel.UserRoles{
			{Role: &userModel.Roles{Name: role}},
		},
	}
}

var testIncidentCounter int

func createTestIncident(t *testing.T, db *gorm.DB, escalated bool, assignedTo uint) *model.Incident {
	// C6d: IncidentCode has a unique index - a fixed "INC-TEST" string
	// collided whenever a single test called this helper more than once
	// (e.g. TestAcceptIncident_GideonOnlyOnOwnOperation calls it 3 times),
	// invisible until C6b let this file build under SQLite at all. UnixNano
	// alone (the original fix) turned out not to be a reliable enough
	// tiebreaker either - confirmed flaky when this package's test binary
	// grew large enough to run these calls back-to-back fast: Windows'
	// actual clock resolution is coarser than one nanosecond, so two calls
	// close together can still read the same value. An incrementing counter
	// can't collide no matter how fast or how many tests call this.
	testIncidentCounter++
	inc := &model.Incident{
		IncidentCode:   fmt.Sprintf("INC-TEST-%d-%d", time.Now().UnixNano(), testIncidentCounter),
		Type:           "Security Breach",
		Description:    "test incident",
		Severity:       "critical",
		CreatorId:      1,
		EscalatedToQRF: escalated,
		AssignedTo:     assignedTo,
	}
	require.NoError(t, db.Create(inc).Error)
	return inc
}

// TestAcceptIncident_RequiresEscalation verifies a QRF member cannot accept
// an incident that was never escalated to the QRF queue — accepting used to
// only check assigned_to = 0, letting QRF bypass EscalateIncidentToQRF's own
// role restriction on who may push a report into that queue.
func TestAcceptIncident_RequiresEscalation(t *testing.T) {
	db := setupIncidentTestDB(t)
	inc := createTestIncident(t, db, false, 0)
	qrf := actorWithRole(10, userModel.ROLE_QUICK_RESPONSE)

	_, err := usecase.AcceptIncident(uint(inc.ID), qrf)
	require.Error(t, err)
	// C6d: was asserting wording ("not been escalated") that doesn't exist
	// anywhere in the actual message - a stale assertion nobody caught
	// because this file couldn't build under SQLite until C6b. Matches the
	// real message at pkg/incident/usecase/incident_usecase.go:1186.
	assert.Contains(t, err.Error(), "not in your role's queue")

	var reloaded model.Incident
	require.NoError(t, db.First(&reloaded, inc.ID).Error)
	assert.Equal(t, uint(0), reloaded.AssignedTo, "incident must remain unassigned")
}

// TestAcceptIncident_EscalatedAndUnassigned_Succeeds is the success path: a
// QRF member may accept an incident that is both escalated and unassigned.
func TestAcceptIncident_EscalatedAndUnassigned_Succeeds(t *testing.T) {
	db := setupIncidentTestDB(t)
	inc := createTestIncident(t, db, true, 0)
	qrf := actorWithRole(10, userModel.ROLE_QUICK_RESPONSE)

	accepted, err := usecase.AcceptIncident(uint(inc.ID), qrf)
	require.NoError(t, err)
	assert.Equal(t, uint(10), accepted.AssignedTo)
	assert.Equal(t, "Accepted", accepted.QRFStatus)
}

// TestAcceptIncident_AlreadyAssigned_Denied verifies a second QRF member
// cannot claim an incident another QRF member already accepted.
func TestAcceptIncident_AlreadyAssigned_Denied(t *testing.T) {
	db := setupIncidentTestDB(t)
	inc := createTestIncident(t, db, true, 20)
	qrfB := actorWithRole(21, userModel.ROLE_QUICK_RESPONSE)

	_, err := usecase.AcceptIncident(uint(inc.ID), qrfB)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "already claimed")

	var reloaded model.Incident
	require.NoError(t, db.First(&reloaded, inc.ID).Error)
	assert.Equal(t, uint(20), reloaded.AssignedTo, "original claimant must remain assigned")
}

// TestAcceptIncident_AdminBypassesEscalationRequirement preserves the
// existing intended behavior: Admin may assign any unassigned incident to
// themselves regardless of escalation status, consistent with their
// unconditional override in authorizeCloseIncident/authorizeQRFAssignee
// elsewhere in this package.
func TestAcceptIncident_AdminBypassesEscalationRequirement(t *testing.T) {
	db := setupIncidentTestDB(t)
	inc := createTestIncident(t, db, false, 0)
	admin := actorWithRole(1, userModel.ROLE_ADMIN)

	accepted, err := usecase.AcceptIncident(uint(inc.ID), admin)
	require.NoError(t, err)
	assert.Equal(t, uint(1), accepted.AssignedTo)
}

// TestAcceptIncident_GideonOnlyOnOwnOperation: a Gideon is operation-only.
// They may claim an unassigned incident that belongs to an ACTIVE operation
// they command, and nothing else - not an unlinked incident, not another
// operation's incident (even one already escalated to QRF), and nothing at
// all when they command no active operation.
func TestAcceptIncident_GideonOnlyOnOwnOperation(t *testing.T) {
	db := setupIncidentTestDB(t)
	gideon := actorWithRole(2, userModel.ROLE_GIDEON)

	own := &operationsModel.Operations{Name: "Own", Venue: "V", EventDate: "2099-01-01", Status: operationsModel.OperationStatusActive, GideonId: 2}
	require.NoError(t, db.Create(own).Error)
	otherOp := &operationsModel.Operations{Name: "Other", Venue: "V", EventDate: "2099-01-01", Status: operationsModel.OperationStatusActive, GideonId: 3}
	require.NoError(t, db.Create(otherOp).Error)

	inOwn := createTestIncident(t, db, false, 0)
	inOwn.OperationId = &own.ID
	require.NoError(t, db.Save(inOwn).Error)

	inOther := createTestIncident(t, db, true, 0) // escalated to QRF, but another operation's
	inOther.OperationId = &otherOp.ID
	require.NoError(t, db.Save(inOther).Error)

	unlinked := createTestIncident(t, db, true, 0)

	_, err := usecase.AcceptIncident(uint(inOther.ID), gideon)
	require.Error(t, err, "another operation's incident must be refused")
	_, err = usecase.AcceptIncident(uint(unlinked.ID), gideon)
	require.Error(t, err, "an unlinked incident must be refused")

	accepted, err := usecase.AcceptIncident(uint(inOwn.ID), gideon)
	require.NoError(t, err)
	assert.Equal(t, uint(2), accepted.AssignedTo)

	noOp := actorWithRole(9, userModel.ROLE_GIDEON)
	_, err = usecase.AcceptIncident(uint(inOther.ID), noOp)
	require.Error(t, err, "a Gideon commanding no active operation must be refused")
}

// TestCreateIncident_NoLocation_DoesNotCrash proves C6c: BeforeCreate used to
// read IncidentLocation.Region with no nil check, but IncidentLocation is
// genuinely optional (NewReportFromRequest only sets it when the request
// included one) - so saving an incident with no location at all (GPS off, or
// any caller that omits it) crashed. It must now save cleanly with a sane
// fallback code instead.
func TestCreateIncident_NoLocation_DoesNotCrash(t *testing.T) {
	db := setupIncidentTestDB(t)

	inc := &model.Incident{
		Type:        "Security Breach",
		Description: "no location on this report",
		Severity:    "critical",
		CreatorId:   1,
		// IncidentCode and IncidentLocation both deliberately left unset -
		// this is exactly what a real report with no location data produces.
	}

	require.NotPanics(t, func() {
		require.NoError(t, db.Create(inc).Error)
	})
	assert.Contains(t, inc.IncidentCode, "INC-unknown-", "must fall back to a sane placeholder, not crash")
}
