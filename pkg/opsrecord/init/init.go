package init

// Operation Record (Admin only). It reads existing tables only; it creates none.
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/opsrecord/api"
)

func InitOpsRecord(router *mux.Router) {
	api.Router(router)
}
