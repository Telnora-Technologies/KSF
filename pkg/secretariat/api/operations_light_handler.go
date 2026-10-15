package api

import (
	"net/http"

	"github.com/ksf-service/pkg/secretariat/usecase"
	req "github.com/ksf-service/utils/http"
)

// OperationChoices serves GET /api/v1/secretariat/operations?scope=running|all: the light list for the pickers
// (id, name, status, dates), without the roster and check-in counts of /attendance/operations.
func OperationChoices(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.OperationChoices(req.GetLoggedInUser(r), r.URL.Query().Get("scope"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Operations retrieved")
}
