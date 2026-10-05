package init

// Init function for the Operation Map (one operation: venue, people, incidents)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/operation_map/api"
)

func InitOperationMap(router *mux.Router) {
	api.Router(router)
}
