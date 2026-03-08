package init

// Init function for Units
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/units/api"
	"github.com/ksf-service/pkg/units/model"
)

func Initunits(router *mux.Router) {
	model.Init()
	api.Router(router)
}
