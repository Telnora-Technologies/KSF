package api

import (
	"log"
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/Training/model"
	"github.com/ksf-service/pkg/Training/usecase"
	req "github.com/ksf-service/utils/http"
)

// 4rainingHandler handles HTTP requests
func CreateTraining(w http.ResponseWriter, r *http.Request) {
	Broadcast := model.Training{}
	req.GetRequestBody(r, &Broadcast)
	user := req.GetLoggedInUser(r)
	err := Broadcast.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	item := req.GetRequestQueryItem(r, "unit_id")

	intID, err := strconv.Atoi(item)
	if err != nil {
		log.Println("============= no unit id was passed ===========")
		bd, err := usecase.CreateTraining(Broadcast, user)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
			return
		}
		req.SendSuccessResponse(w, true, bd, "Broadcast created", 201)
		return
	}
	Broadcast.UnitId = uint(intID)

	bd, err := usecase.CreateTraining(Broadcast, user)

	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Broadcast created", 201)
}

func GetUserTraining(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	user.AttachUnit()
	bd, err := usecase.GetTraining(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Training retrieved", 200)
}

func AdminGetAllTrainings(w http.ResponseWriter, r *http.Request) {
	bd, err := usecase.AdminGetAllTrainings()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Training retrieved", 200)
}
