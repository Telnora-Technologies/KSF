package test

// Proves the transport program access rule against the real local MySQL
// database: a program is visible to its creator and to people on its staff
// list, and to nobody else (Admin aside, which needs a role row; M&E is refused, see the usecase test).

import (
	"fmt"
	"testing"
	"time"

	transportModel "github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestProgramAccess_CreatorStaffAndOutsider(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &transportModel.TransportProgram{}, &transportModel.TransportProgramStaff{},
	))

	mk := func(tag string) userModel.Users {
		u := userModel.Users{
			Firstname: "PA", Lastname: tag,
			UserName: fmt.Sprintf("zz_pa_%s_%d", tag, time.Now().UnixNano()),
			Password: "not-a-real-hash", Contact: "0000000000",
			Status: userModel.USER_STATUS_ACTIVE,
		}
		require.NoError(t, db.Create(&u).Error)
		return u
	}
	creator, staff, outsider := mk("creator"), mk("staff"), mk("outsider")

	program := transportModel.TransportProgram{
		Name: "zz_pa_program", VenueName: "V", VenueAddress: "A",
		PickupWindow: "08:00-09:00", ReturnWindow: "17:00-18:00",
		ProgramDate: time.Now(), CreatorId: creator.ID,
	}
	require.NoError(t, db.Create(&program).Error)
	require.NoError(t, db.Create(&transportModel.TransportProgramStaff{
		ProgramID: program.ID, UserID: staff.ID, Role: string(userModel.ROLE_TRANSPORT_DISPATCHER), AddedBy: creator.ID,
	}).Error)
	t.Cleanup(func() {
		db.Where("program_id = ?", program.ID).Delete(&transportModel.TransportProgramStaff{})
		db.Delete(&transportModel.TransportProgram{}, program.ID)
		db.Unscoped().Delete(&userModel.Users{}, []uint{creator.ID, staff.ID, outsider.ID})
	})

	for name, tc := range map[string]struct {
		who  userModel.Users
		want bool
	}{"creator": {creator, true}, "staff": {staff, true}, "outsider": {outsider, false}} {
		got, err := usecase.CanAccessProgram(tc.who, program.ID)
		require.NoError(t, err, name)
		assert.Equal(t, tc.want, got, name)

		list, _, err := usecase.GetAllPrograms("", 1, 200, tc.who)
		require.NoError(t, err, name)
		seen := false
		for _, p := range list {
			if p.ID == program.ID {
				seen = true
			}
		}
		assert.Equal(t, tc.want, seen, name+" list")
	}

	members, err := usecase.ListProgramStaff(program.ID)
	require.NoError(t, err)
	assert.Len(t, members, 1)
}
