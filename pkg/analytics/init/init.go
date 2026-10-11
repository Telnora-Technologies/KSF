package init

// Init function for Command Analytics (Admin only, read-only reports).
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/analytics/api"
)

func InitAnalytics(router *mux.Router) {
	api.Router(router)
}
