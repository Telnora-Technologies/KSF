package init

// Init function for Finance (the Faithful Steward: the department's money, Finance holders only)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/finance/api"
	"github.com/ksf-service/pkg/finance/model"
)

func InitFinance(router *mux.Router) {
	model.Init()
	api.Router(router)
}
