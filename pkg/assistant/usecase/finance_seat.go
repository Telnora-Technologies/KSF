package usecase

// The Finance Assistant, the protected seat: "who holds the seat", "any seat changes waiting", "hand over my seat",
// "approve the change". The Assistant ANSWERS the first two; for the other two it only points to the Seat screen.
// THE SEAT CODE IS NEVER TAKEN THROUGH CHAT: nothing here has a field for it, and no sentence containing one is
// acted on. Handing over a seat, approving a change or removing the other holder are done on the Seat screen, with
// the code, by the holder.

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

const seatScreenHint = "Open Finance, then Seat."

func seatNames(st finUsecase.SeatStatus) string {
	var names []string
	for _, h := range st.Holders {
		n := h.Name
		if h.IsMe {
			n += " (you)"
		}
		names = append(names, n)
	}
	return strings.Join(names, " and ")
}

func financeSeatFlows() []flowDef {
	return []flowDef{
		{
			ID: "fin-seat-who", Title: "Who holds the Finance seat?", Who: financeWho,
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				st, err := finUsecase.GetSeatStatus(actor, actor.DeviceID)
				if err != nil {
					return result{}, err
				}
				msgs := []string{fmt.Sprintf("The Finance seat is held by %s. (At most %d people can hold it.)", seatNames(st), st.MaxHolders)}
				if len(st.Pending) > 0 {
					msgs = append(msgs, fmt.Sprintf("%d seat %s waiting for an answer. %s", len(st.Pending), pluralWord(len(st.Pending), "change is", "changes are"), seatScreenHint))
				}
				return result{Messages: msgs, Follow: []model.Option{{Value: "waiting", Label: "Any seat changes waiting?", Flow: "fin-seat-waiting"}}}, nil
			},
		},
		{
			ID: "fin-seat-waiting", Title: "Any seat changes waiting?", Who: financeWho,
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				st, err := finUsecase.GetSeatStatus(actor, actor.DeviceID)
				if err != nil {
					return result{}, err
				}
				if len(st.Pending) == 0 {
					return result{Messages: []string{"No seat changes are waiting."}}, nil
				}
				msgs := []string{fmt.Sprintf("%d seat %s waiting:", len(st.Pending), pluralWord(len(st.Pending), "change is", "changes are"))}
				for _, p := range st.Pending {
					line := "• " + p.Message
					switch {
					case p.AboutMe:
						line += " (This is about your own seat. The other holder decides.)"
					case p.MyDecision != "":
						line += " (You already answered.)"
					case p.CanDecide:
						line += " (Waiting for you.)"
					}
					msgs = append(msgs, line)
				}
				msgs = append(msgs, "To approve or refuse, "+strings.ToLower(seatScreenHint[:1])+seatScreenHint[1:]+" I cannot take your seat code in chat.")
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "fin-seat-handover", Title: "Hand over my seat", Who: financeWho,
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				return result{Messages: []string{
					"Handing over your seat needs your seat code, and I never take the code in chat.",
					seatScreenHint + " Then press Hand over my seat and type your seat code. The seat is empty at once.",
				}}, nil
			},
		},
		{
			ID: "fin-seat-approve", Title: "Approve a seat change", Who: financeWho,
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				st, err := finUsecase.GetSeatStatus(actor, actor.DeviceID)
				if err != nil {
					return result{}, err
				}
				waiting := 0
				for _, p := range st.Pending {
					if p.CanDecide {
						waiting++
					}
				}
				msgs := []string{"Approving a seat change needs your seat code, and I never take the code in chat."}
				if waiting == 0 {
					msgs = append(msgs, "Nothing is waiting for your answer right now.")
				} else {
					msgs = append(msgs, fmt.Sprintf("%d %s waiting for you. %s Then press Approve (or Refuse) on the change.", waiting, pluralWord(waiting, "change is", "changes are"), seatScreenHint))
				}
				return result{Messages: msgs}, nil
			},
		},
	}
}

func pluralWord(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

var seatTalkRe = regexp.MustCompile(`\b(seat|steward|finance)\b`)

// financeDeviceGate: a Finance holder on a phone or browser that is not their registered Finance one gets a short
// pointer to the Seat screen instead of any Finance answer (the same rule as the Finance routes). It speaks only
// when the sentence is about money or the seat, so the rest of the Assistant keeps working.
func financeDeviceGate(db *gorm.DB, actor userModel.Users, in model.Request) (model.Response, bool) {
	if !finUsecase.IsFinance(actor) || finUsecase.DeviceAllowed(actor) {
		return model.Response{}, false
	}
	talk := isFinanceFlow(in.Flow) || (in.Flow == "" && (looksFinancial(in.Answer, false) || seatTalkRe.MatchString(normalise(in.Answer))))
	if !talk {
		return model.Response{}, false
	}
	return model.Response{Messages: []string{finUsecase.DeviceMessage(actor)}, Menu: menu(db, actor)}, true
}
