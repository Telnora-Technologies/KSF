package init

// Init function for 4raining
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/Training/api"
	"github.com/ksf-service/pkg/Training/model"
)

func InitTraining(router *mux.Router) {
	model.Init()
	api.Router(router)
}
