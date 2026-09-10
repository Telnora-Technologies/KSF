package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/lost_and_found/api"
	lfModel "github.com/ksf-service/pkg/lost_and_found/model"
)

// InitLostAndFound wires the lost_and_found module
func InitLostAndFound(router *mux.Router) {
	lfModel.Init()
	api.Router(router)
}
