package api

import (
	"log"
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/Broadcast/model"
	"github.com/ksf-service/pkg/Broadcast/usecase"
	req "github.com/ksf-service/utils/http"
)

// "roadcastHandler handles HTTP requests
func CreateBroadCast(w http.ResponseWriter, r *http.Request) {
	Broadcast := model.Broadcast{}
	req.GetRequestBody(r, &Broadcast)
	user := req.GetLoggedInUser(r)
	if !usecase.CanCreateBroadcast(user) {
		req.SendSuccessResponse(w, false, nil, "only admin, gideon, or unit head can send broadcasts", http.StatusForbidden)
		return
	}
	err := Broadcast.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	item := req.GetRequestQueryItem(r, "unit_id")

	intID, err := strconv.Atoi(item)
	if err != nil {
		log.Println("============= no unit id was passed ===========")
		bd, err := usecase.BroadCastMessage(Broadcast, user)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
			return
		}
		req.SendSuccessResponse(w, true, bd, "Broadcast created", 201)
		return
	}
	Broadcast.UnitId = uint(intID)

	bd, err := usecase.BroadCastMessage(Broadcast, user)

	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Broadcast created", 201)
}

func GetUserBroadCasts(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	user.AttachUnit()
	user.GetRoles()
	bd, err := usecase.GetBroadcast(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Broadcasts retrieved", 200)
}
