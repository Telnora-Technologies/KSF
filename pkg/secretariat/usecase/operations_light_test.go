package usecase

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// The picker list carries only id, name, status and dates, in one query, and is the Secretary's alone.
func TestOperationChoicesIsTheLightListForPickers(t *testing.T) {
	w := newSecWorld(t)
	v, err := OperationChoices(w.sec, "")
	require.NoError(t, err)
	require.Len(t, v, 1)
	require.Equal(t, w.op.ID, v[0].ID)
	require.Equal(t, w.op.Name, v[0].Name)
	require.NotEmpty(t, v[0].Status)
	require.NotEmpty(t, v[0].Dates)

	// the same operations as the heavy list, in the same order
	heavy, err := AllOperationsAttendance(w.sec, "all")
	require.NoError(t, err)
	light, err := OperationChoices(w.sec, "all")
	require.NoError(t, err)
	require.Len(t, light, len(heavy))
	for i := range heavy {
		require.Equal(t, heavy[i].ID, light[i].ID)
		require.Equal(t, heavy[i].Dates, light[i].Dates)
		require.Equal(t, heavy[i].Status, light[i].Status)
	}

	_, err = OperationChoices(w.gideon, "")
	require.Error(t, err, "a Gideon uses the check-in screens, not the Secretary's list")
	_, err = OperationChoices(w.mia, "")
	require.Error(t, err)
}
