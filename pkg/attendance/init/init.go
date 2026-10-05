package init

// Init function for Attendance (check-in / check-out with location)
import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/attendance/api"
	"github.com/ksf-service/pkg/attendance/model"
)

func InitAttendance(router *mux.Router) {
	model.Init()
	api.Router(router)
}
