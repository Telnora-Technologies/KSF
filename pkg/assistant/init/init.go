package init

// Init function for the KSF Assistant (Admin only, rule-based, not AI)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/assistant/api"
)

func InitAssistant(router *mux.Router) {
	api.Router(router)
}
