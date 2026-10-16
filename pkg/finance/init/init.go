package init

// Init function for Finance (the Faithful Steward: the department's money, Finance holders only)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/finance/api"
	"github.com/ksf-service/pkg/finance/model"
	"github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

func InitFinance(router *mux.Router) {
	model.Init()
	RegisterSeatHooks()
	api.Router(router)
}

// RegisterSeatHooks plugs the protected-seat rules into the users module (which must not import Finance): the
// account code asks these functions about seat events, proposals and the Finance phone.
func RegisterSeatHooks() {
	userModel.SeatHooks = userModel.FinanceSeatHooks{
		Event:       usecase.HandleSeatEvent,
		Propose:     usecase.ProposeFromAdmin,
		CheckDevice: usecase.DeviceVerdict,
	}
}
