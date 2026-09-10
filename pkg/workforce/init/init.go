package init

// Init function for Workforce
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/workforce/api"
	"github.com/ksf-service/pkg/workforce/model"
)

func InitWorkforce(router *mux.Router) {
	model.Init()
	api.Router(router)
}
