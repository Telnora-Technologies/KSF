package init

// Findings (the system watching for problems on its own and telling the Admin once). Two new tables, nothing else.
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/findings/api"
	"github.com/ksf-service/pkg/findings/model"
)

func InitFindings(router *mux.Router) {
	model.Init()
	api.Router(router)
}
