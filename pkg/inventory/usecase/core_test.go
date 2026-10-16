package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func invDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{},
		&notificationsModel.Notification{}, &notificationsModel.PushToken{},
		&model.Location{}, &model.Item{}, &model.Move{}, &model.Request{}, &model.RequestLine{}, &model.Kit{}, &model.KitLine{}, &model.NeedRule{}, &model.StockTake{}, &model.Purchase{}))
	database.SetTestDB(db)
	return db
}

func invUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "T", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

type invWorld struct {
	db            *gorm.DB
	admin, g, mia userModel.Users
	tom, outsider userModel.Users
	op            opModel.Operations
}

func newInvWorld(t *testing.T) invWorld {
	db := invDB(t)
	w := invWorld{db: db}
	w.admin = invUser(t, db, "admin", userModel.ROLE_ADMIN)
	w.g = invUser(t, db, "guardian", userModel.ROLE_INVENTORY)
	w.mia = invUser(t, db, "mia")
	w.tom = invUser(t, db, "tom")
	w.outsider = invUser(t, db, "out", userModel.ROLE_ACCESS_CONTROL)
	today := time.Now().Format("2006-01-02")
	w.op = opModel.Operations{Name: "Ops Alpha", Venue: "v", EventDate: today, StartTime: "00:00", EndTime: "23:59", CreatorId: w.admin.ID, Status: "active", GideonId: w.tom.ID}
	require.NoError(t, db.Create(&w.op).Error)
	return w
}

func TestOnlyGuardianAndAdminMayKeepStock(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.outsider, AddStockRequest{Name: "Vest", Quantity: 5, Kind: "counted"})
	require.Error(t, err)
	_, err = AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 5, Kind: "counted"})
	require.NoError(t, err)
	_, err = AddStock(w.admin, AddStockRequest{Name: "Vest", Quantity: 5})
	require.NoError(t, err, "the Admin can do what the Guardian can; the kind is known now")
}

func TestCountedStockIsTheSumOfTheLedger(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 100, Kind: "counted", Location: "Main store", MinLevel: 20})
	require.NoError(t, err)
	require.Equal(t, 100, r.Items[0].OnHand)
	require.Equal(t, "Clothing", r.Items[0].Category, "the category is guessed from the name")
	require.Equal(t, "Main store", r.Items[0].LocationName)

	iss, err := Issue(w.g, IssueRequest{Name: "vest", Quantity: 10, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	require.Contains(t, iss.Message, "Issued 10 Vest to mia T")

	items, _ := ListItems(w.g, "", "")
	require.Equal(t, 90, items[0].OnHand)
	require.Equal(t, 10, items[0].Out)

	// cannot give more than is in the store
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 91, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.ErrorContains(t, err, "only 90")

	// a return only takes back what the holder has
	_, err = Return(w.g, ReturnRequest{Name: "Vest", Quantity: 11, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.ErrorContains(t, err, "holds only 10")
	_, err = Return(w.g, ReturnRequest{Name: "Vest", Quantity: 4, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	items, _ = ListItems(w.g, "", "")
	require.Equal(t, 94, items[0].OnHand)
	require.Equal(t, 6, items[0].Out)

	// the person who got it is notified to confirm
	var n int64
	w.db.Model(&notificationsModel.Notification{}).Where("user_id = ?", w.mia.ID).Count(&n)
	require.EqualValues(t, 1, n)
}

func TestTrackedItemsGetNumbersAndOneHolder(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 3, Kind: "tracked"})
	require.NoError(t, err)
	require.Len(t, r.Items, 3)
	require.Equal(t, "Radio 1", r.Items[0].Code)
	require.Equal(t, "Radio 3", r.Items[2].Code)
	r2, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 1})
	require.NoError(t, err)
	require.Equal(t, "Radio 4", r2.Items[0].Code, "numbering carries on")

	// issue two radios by name: the first two in good order
	iss, err := Issue(w.g, IssueRequest{Name: "Radio", Quantity: 2, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	require.Contains(t, iss.Message, "Radio 1")
	require.Contains(t, iss.Message, "Radio 2")
	// radio 1 cannot go to someone else while Mia has it
	var r1 model.Item
	require.NoError(t, w.db.Where("code = ?", "Radio 1").First(&r1).Error)
	_, err = Issue(w.g, IssueRequest{ItemID: r1.ID, Quantity: 1, HolderType: model.HolderUser, HolderID: w.tom.ID})
	require.ErrorContains(t, err, "only 0")

	// the damaged one comes back and is then not issuable
	_, err = Return(w.g, ReturnRequest{Name: "Radio 1", Quantity: 1, HolderType: model.HolderUser, HolderID: w.mia.ID, Condition: "damaged"})
	require.NoError(t, err)
	w.db.First(&r1, r1.ID)
	require.Equal(t, "damaged", r1.Condition)
	_, err = Issue(w.g, IssueRequest{ItemID: r1.ID, Quantity: 1, HolderType: model.HolderUser, HolderID: w.tom.ID})
	require.ErrorContains(t, err, "cannot be issued")
	// asking for 3 radios when only 2 are in good order says why
	_, err = Issue(w.g, IssueRequest{Name: "Radio", Quantity: 3, HolderType: model.HolderUser, HolderID: w.tom.ID})
	require.ErrorContains(t, err, "only 2 Radio in good order")
	require.ErrorContains(t, err, "1 more need service or repair")
}

func TestUndoWithinTenMinutesAndNeverTwice(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 20, Kind: "counted"})
	require.NoError(t, err)
	iss, err := Issue(w.g, IssueRequest{Name: "Vest", Quantity: 5, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	require.True(t, iss.Moves[0].CanUndo)

	// someone else cannot undo it; the Admin can
	_, err = Undo(invUser(t, w.db, "g2", userModel.ROLE_INVENTORY), iss.Moves[0].ID)
	require.ErrorContains(t, err, "only the person who did it")
	_, err = Undo(w.g, iss.Moves[0].ID)
	require.NoError(t, err)
	items, _ := ListItems(w.g, "", "")
	require.Equal(t, 20, items[0].OnHand)
	require.Equal(t, 0, items[0].Out)
	_, err = Undo(w.g, iss.Moves[0].ID)
	require.ErrorContains(t, err, "already undone")

	// too late
	iss2, err := Issue(w.g, IssueRequest{Name: "Vest", Quantity: 2, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	require.NoError(t, w.db.Model(&model.Move{}).Where("id = ?", iss2.Moves[0].ID).Update("created_at", time.Now().Add(-11*time.Minute)).Error)
	_, err = Undo(w.g, iss2.Moves[0].ID)
	require.ErrorContains(t, err, "first 10 minutes")

	// an undo that would break the books is refused: undoing a receive after the stock was issued
	rec, err := AddStock(w.g, AddStockRequest{Name: "Whistle", Quantity: 3, Kind: "counted"})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Whistle", Quantity: 3, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	_, err = Undo(w.g, rec.MoveIDs[0])
	require.ErrorContains(t, err, "already moved on")
}

func TestWriteOffAdjustAndLost(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Cone", Quantity: 30, Kind: "counted"})
	require.NoError(t, err)
	_, err = WriteOff(w.g, 0, "Cone", 31, "")
	require.ErrorContains(t, err, "only 30")
	_, err = WriteOff(w.g, 0, "Cone", 4, "run over")
	require.NoError(t, err)
	var cone model.Item
	require.NoError(t, w.db.Where("code = ?", "Cone").First(&cone).Error)
	m, err := Adjust(w.g, cone.ID, 24, "stock-take")
	require.NoError(t, err)
	require.Equal(t, -2, m.StoreDelta, "26 on the books, 24 counted")
	items, _ := ListItems(w.g, "", "")
	require.Equal(t, 24, items[0].OnHand)

	_, err = Issue(w.g, IssueRequest{Name: "Cone", Quantity: 6, HolderType: model.HolderOperation, HolderID: w.op.ID, OperationID: w.op.ID})
	require.NoError(t, err)
	_, err = MarkLost(w.g, ReturnRequest{Name: "Cone", Quantity: 2, HolderType: model.HolderOperation, HolderID: w.op.ID})
	require.NoError(t, err)
	items, _ = ListItems(w.g, "", "")
	require.Equal(t, 18, items[0].OnHand)
	require.Equal(t, 4, items[0].Out, "2 of the 6 are gone for good")
}

func TestSearchUnderstandsEverydayWordsAndTypos(t *testing.T) {
	w := newInvWorld(t)
	for _, n := range []string{"Torch", "Generator", "Barrier", "Whistle", "Vest", "Tent"} {
		_, err := AddStock(w.g, AddStockRequest{Name: n, Quantity: 5, Kind: "counted"})
		require.NoError(t, err)
	}
	names := func(q string) []string {
		items, err := ListItems(w.g, q, "")
		require.NoError(t, err)
		var out []string
		for _, i := range items {
			out = append(out, i.Name)
		}
		return out
	}
	require.ElementsMatch(t, []string{"Torch", "Generator"}, names("something to light the venue"))
	require.Contains(t, names("things for crowd control"), "Barrier")
	require.Contains(t, names("things for crowd control"), "Whistle")
	require.Equal(t, []string{"Vest"}, names("vesst"), "a one-letter typo still finds it")
	require.Contains(t, names("shade"), "Tent")
	require.Empty(t, names("submarine"))
}

func TestHoldersOverdueAndAttention(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 10, Kind: "counted", MinLevel: 8})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 5, HolderType: model.HolderUser, HolderID: w.mia.ID, OperationID: w.op.ID,
		DueAt: time.Now().AddDate(0, 0, -2).Format("2006-01-02")})
	require.NoError(t, err)
	hs, err := Holders(w.g, "vest", 0)
	require.NoError(t, err)
	require.Len(t, hs, 1)
	require.Equal(t, "mia T", hs[0].HolderName)
	require.True(t, hs[0].Overdue)

	a, err := AttentionNow(w.g)
	require.NoError(t, err)
	require.Len(t, a.Low, 1, "5 left, minimum 8")
	require.Len(t, a.Overdue, 1)
}
