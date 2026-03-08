package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/lost_pass_request/api"
	"github.com/ksf-service/pkg/lost_pass_request/model"
)

// InitLostPassRequest initializes the lost pass request module
func InitLostPassRequest(router *mux.Router) {
	model.Init()
	api.Router(router)
}
