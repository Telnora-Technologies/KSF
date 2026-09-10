package init

// Init function for Shifts
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/shifts/api"
	"github.com/ksf-service/pkg/shifts/model"
)

func InitShifts(router *mux.Router) {
	model.Init()
	api.Router(router)
}
