package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/findings/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func TestSendDigestTestGoesToTheCallerOnlyAndKeepsTheRealSend(t *testing.T) {
	db, admin, _ := baseTest(t)
	other := fuser(t, db, "Bola", "Two", userModel.ROLE_ADMIN)
	digestTestMu.Lock()
	digestTestLast = map[uint]time.Time{}
	digestTestMu.Unlock()

	res, err := SendDigestTest(admin)
	require.NoError(t, err)
	require.True(t, res.Sent)
	require.NotEmpty(t, res.Lines)
	require.EqualValues(t, 1, morningCount(db))
	var toOther int64
	db.Table("notifications").Where("type = ? AND user_id = ?", string(NotifMorningSummary), other.ID).Count(&toOther)
	require.EqualValues(t, 0, toOther)
	sent, err := repository.DigestSent(db, time.Now().In(WAT).Format("2006-01-02"))
	require.NoError(t, err)
	require.False(t, sent, "the day's real send is not used up")

	// once a minute per Admin
	_, err = SendDigestTest(admin)
	require.EqualError(t, err, "wait a minute before asking again")
	_, err = SendDigestTest(other)
	require.NoError(t, err, "a different Admin has their own minute")
	digestTestMu.Lock()
	digestTestLast[admin.ID] = time.Now().Add(-2 * time.Minute)
	digestTestMu.Unlock()
	_, err = SendDigestTest(admin)
	require.NoError(t, err)
	require.EqualValues(t, 3, morningCount(db))
}

func TestSendDigestTestIsAdminOnly(t *testing.T) {
	db, _, _ := baseTest(t)
	member := fuser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	_, err := SendDigestTest(member)
	require.EqualError(t, err, "only the Admin can do that")
	require.EqualValues(t, 0, morningCount(db))
}
