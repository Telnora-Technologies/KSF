package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/access_control/api"
	acModel "github.com/ksf-service/pkg/access_control/model"
)

// InitAccessControl wires the access_control module
func InitAccessControl(router *mux.Router) {
	acModel.Init()
	acModel.InitBadgeActivity()
	acModel.InitVIPPass()
	acModel.InitVIPPassActivity()
	acModel.InitVIPVehicle()
	acModel.InitVipMember()
	api.Router(router)
}
