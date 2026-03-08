package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/users/api"
	"github.com/ksf-service/pkg/users/model"
)

// Init function for Users

func InitUsers(router *mux.Router) {
	model.Init()
	api.Router(router)
}
