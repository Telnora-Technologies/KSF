package init

// Init function for the Secretariat (the Secretary: meetings, minutes, actions, letters, register, library)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/secretariat/api"
	"github.com/ksf-service/pkg/secretariat/model"
)

func InitSecretariat(router *mux.Router) {
	model.Init()
	api.Router(router)
}
