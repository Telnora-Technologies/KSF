package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/blacklist/api"
	"github.com/ksf-service/pkg/blacklist/model"
)

func InitBlacklist(router *mux.Router) {
	model.Init()
	api.Router(router)
}
