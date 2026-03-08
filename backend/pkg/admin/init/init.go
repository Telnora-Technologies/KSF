package init

// Init function for Admin
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/admin/api"
)

func InitUsers(router *mux.Router) {
	api.Router(router)
}
