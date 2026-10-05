package init

// Init function for Presence (who has the app open right now)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/presence/api"
)

func InitPresence(router *mux.Router) {
	api.Router(router)
}
