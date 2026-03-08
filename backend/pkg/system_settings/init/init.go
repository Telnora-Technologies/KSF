package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/system_settings/api"
	"github.com/ksf-service/pkg/system_settings/model"
)

func InitSystemSettings(router *mux.Router) {
	model.Init()
	api.Router(router, database.GetDB())
}
