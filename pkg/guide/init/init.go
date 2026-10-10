package init

// Init function for the KSF Guide (a rule-based how-to helper, not AI)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/guide/api"
	"github.com/ksf-service/pkg/guide/model"
)

func InitGuide(router *mux.Router) {
	model.Init()
	api.Router(router)
}
