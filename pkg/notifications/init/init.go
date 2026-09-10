package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/notifications/api"
	"github.com/ksf-service/pkg/notifications/model"
)

// InitNotifications registers the notifications module
func InitNotifications(router *mux.Router) {
	model.Init()
	api.Router(router)
}
