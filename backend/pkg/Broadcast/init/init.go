package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/Broadcast/api"
	"github.com/ksf-service/pkg/Broadcast/model"
)

// Init function for "roadcast
func InitBroadCast(router *mux.Router) {
	model.Init()
	api.Router(router)
}
