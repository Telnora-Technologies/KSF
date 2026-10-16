package usecase

import (
	"strings"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// The Finance guides are for the people who hold the Finance role and nobody else: not the Admin, not a Gideon.
func TestFinanceGuidesAreOnlyForFinanceHolders(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	holder := guideUser(t, db, "Faith", "Steward", userModel.ROLE_FINANCE)
	adminAndHolder := guideUser(t, db, "Both", "Roles", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	inventory := guideUser(t, db, "Grace", "Guardian", userModel.ROLE_INVENTORY)
	plain := guideUser(t, db, "Pat", "Plain")

	financeIDs := map[string]bool{}
	for _, g := range catalog {
		if g.Category == catFinance {
			financeIDs[g.ID] = true
			require.Equal(t, []string{"finance"}, g.Audience, g.ID)
			require.True(t, strings.HasPrefix(g.ID, "fin-"), g.ID)
		}
	}
	require.Len(t, financeIDs, 13)

	count := func(u userModel.Users) int {
		me, err := GetMe(u)
		require.NoError(t, err)
		n := 0
		for _, id := range topicIDs(me.Topics) {
			if financeIDs[id] {
				n++
			}
		}
		return n
	}
	require.Equal(t, 13, count(holder))
	require.Equal(t, 13, count(adminAndHolder), "an Admin who holds the role is a holder")
	require.Equal(t, 0, count(admin), "the Admin sees no Finance guide")
	require.Equal(t, 0, count(inventory))
	require.Equal(t, 0, count(plain))

	for id := range financeIDs {
		_, err := GetTopic(admin, id)
		require.Error(t, err, "the Admin cannot open "+id)
		_, err = GetTopic(holder, id)
		require.NoError(t, err, id)
	}
	for _, q := range []string{"how do I record a payment", "how do i give an advance", "close the month", "church report", "cash count", "reverse a payment", "print a receipt", "reprint a duplicate receipt", "make a confirm link", "did they confirm"} {
		res, err := Ask(admin, q)
		require.NoError(t, err)
		for _, tp := range res.Topics {
			require.False(t, financeIDs[tp.ID], "%q offered %s to the Admin", q, tp.ID)
		}
		res, err = Ask(holder, q)
		require.NoError(t, err)
		found := false
		for _, tp := range res.Topics {
			found = found || financeIDs[tp.ID]
		}
		require.True(t, found, "%q finds a Finance guide for a holder", q)
	}
}
