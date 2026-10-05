package init

// Init function for Routine Checks (status + notes reports from the field)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/routine_check/api"
	"github.com/ksf-service/pkg/routine_check/model"
)

func InitRoutineCheck(router *mux.Router) {
	model.Init()
	api.Router(router)
}
