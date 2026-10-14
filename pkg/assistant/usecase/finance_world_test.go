package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	finModel "github.com/ksf-service/pkg/finance/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm/logger"
)

// financeWorld is the sentence world plus the Finance books: two holders of the Finance role (Faith and Felix), and
// three accounts. The other people are the same as in the other sentence tables.
type financeWorld struct {
	sentenceWorld
	fin1, fin2 userModel.Users
	cash, bank finUsecase.AccountView
	cats       map[string]uint
}

func newFinanceWorld(t *testing.T) financeWorld {
	t.Helper()
	w := financeWorld{sentenceWorld: newSentenceWorld(t), cats: map[string]uint{}}
	w.db.Logger = logger.Default.LogMode(logger.Silent)
	require.NoError(t, w.db.AutoMigrate(finModel.Tables()...))
	finModel.SeedDefaults(w.db)
	w.fin1 = asstUser(t, w.db, "Faith", "Steward", "faith", userModel.ROLE_FINANCE)
	w.fin2 = asstUser(t, w.db, "Felix", "Steward", "felix", userModel.ROLE_FINANCE)
	w.actors["fin1"], w.actors["fin2"] = w.fin1, w.fin2
	var cs []finModel.Category
	w.db.Find(&cs)
	for _, c := range cs {
		w.cats[c.Name] = c.ID
	}
	var err error
	w.cash, err = finUsecase.CreateAccount(w.fin1, finUsecase.CreateAccountIn{Name: "Cash on hand", Type: "cash", OpeningBalance: finAmount(10000000)})
	require.NoError(t, err)
	w.bank, err = finUsecase.CreateAccount(w.fin1, finUsecase.CreateAccountIn{Name: "GTB Bank", Type: "bank", OpeningBalance: finAmount(50000000)})
	require.NoError(t, err)
	return w
}

// say sends one message and returns the reply.
func (w financeWorld) say(t *testing.T, who string, prev model.Response, text string) model.Response {
	t.Helper()
	r, err := Message(w.actors[who], model.Request{Flow: prev.Flow, Fields: prev.Fields, Answer: text})
	require.NoError(t, err)
	return r
}

func (w financeWorld) start(t *testing.T, who, text string) model.Response {
	t.Helper()
	forget(w.actors[who].ID)
	resetGuards()
	return w.say(t, who, model.Response{}, text)
}

func (w financeWorld) yes(t *testing.T, who string, prev model.Response) model.Response {
	t.Helper()
	r, err := Message(w.actors[who], model.Request{Flow: prev.Flow, Fields: prev.Fields, Confirm: true})
	require.NoError(t, err)
	return r
}

func (w financeWorld) tap(t *testing.T, who string, prev model.Response, value string) model.Response {
	t.Helper()
	r, err := Message(w.actors[who], model.Request{Flow: prev.Flow, Fields: prev.Fields, Choice: value})
	require.NoError(t, err)
	return r
}

func (w financeWorld) balance(t *testing.T, id uint) int64 {
	t.Helper()
	for _, a := range finAccounts(w.fin1) {
		if a.ID == id {
			return a.Balance
		}
	}
	t.Fatalf("no account %d", id)
	return 0
}

func all(r model.Response) string {
	return strings.Join(append(append(append([]string{}, r.Messages...), r.Summary...), askText(r)), " | ")
}

func askText(r model.Response) string {
	if r.Ask == nil {
		return ""
	}
	return "ASK(" + r.Ask.Field + "): " + r.Ask.Prompt
}

func financeTables() []interface{} { return finModel.Tables() }

func timeAhead(days int) time.Time { return time.Now().AddDate(0, 0, days) }
