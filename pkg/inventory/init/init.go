package init

// Init function for Inventory (the Guardian: what the force owns, who holds it)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/inventory/api"
	"github.com/ksf-service/pkg/inventory/model"
)

func InitInventory(router *mux.Router) {
	model.Init()
	api.Router(router)
}
