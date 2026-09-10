package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/crowd_control/api"
)

// InitCrowdControl wires the crowd_control module
func InitCrowdControl(router *mux.Router) {
	api.Router(router)
}
