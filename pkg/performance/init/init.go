package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/performance/api"
)

// InitPerformance wires the performance module
func InitPerformance(router *mux.Router) {
	api.Router(router)
}
