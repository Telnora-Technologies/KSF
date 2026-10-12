package init

// Insights (Admin charts, trends and forecasts). It reads existing tables only; it creates none.
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/insights/api"
)

func InitInsights(router *mux.Router) {
	api.Router(router)
}
