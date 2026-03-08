package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/traffic_control/api"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
)

// InitTrafficControl wires the traffic_control module
func InitTrafficControl(router *mux.Router) {
	tcModel.InitVehicle()
	tcModel.Init()
	api.Router(router)
}
