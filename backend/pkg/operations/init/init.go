package init

// Init function for Operations
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/operations/api"
	"github.com/ksf-service/pkg/operations/model"
)

func InitOperations(router *mux.Router) {
	model.Init()
	api.Router(router)
}
