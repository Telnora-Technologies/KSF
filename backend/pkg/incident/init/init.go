package init

// Init function for Incident
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/incident/api"
	"github.com/ksf-service/pkg/incident/model"
)

// Init function for "roadcast
func InitIncident(router *mux.Router) {
	model.Init()
	api.Router(router)
}
