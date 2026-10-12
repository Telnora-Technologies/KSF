package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func TestTakingTheGideonOffAnOperation(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	kemi := asstUser(t, db, "Kemi", "Lead", "kemi", userModel.ROLE_GIDEON)
	op := mkOp(t, db, admin, "Ops Haven", opModel.OperationStatusActive)
	require.NoError(t, db.Model(&opModel.Operations{}).Where("id = ?", op.ID).Update("gideon_id", kemi.ID).Error)

	r := send(t, admin, model.Response{}, "remove the gideon from ops haven", "", false)
	require.Equal(t, "adm-remove-gideon", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, r.Summary[0], "Ops Haven")
	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Kemi Lead no longer commands")
	require.Contains(t, said(r), "now has no Gideon")

	var got opModel.Operations
	require.NoError(t, db.First(&got, op.ID).Error)
	require.Zero(t, got.GideonId)
	var n int64
	db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("user_roles.user_id = ? AND roles.name = ?", kemi.ID, string(userModel.ROLE_GIDEON)).Count(&n)
	require.Zero(t, n, "the Gideon powers are taken back")
}

func TestOnlyTheAdminMayRemoveAGideon(t *testing.T) {
	db := asstDB(t)
	member := asstUser(t, db, "Dan", "Member", "dan", userModel.ROLE_ACCESS_CONTROL)
	_, err := Message(member, model.Request{Flow: "adm-remove-gideon"})
	require.Error(t, err)
}
