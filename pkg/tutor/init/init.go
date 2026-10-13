package init

// Tutor (interactive step-by-step lessons on the real screens). Two new tables, nothing else.
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/tutor/api"
	"github.com/ksf-service/pkg/tutor/model"
)

func InitTutor(router *mux.Router) {
	model.Init()
	api.Router(router)
}
