package api

import (
	"net/http"

	"github.com/ksf-service/pkg/Training/model"
	"github.com/ksf-service/pkg/Training/usecase"
	req "github.com/ksf-service/utils/http"
)

// 4rainingHandler handles HTTP requests
func CreateTraining(w http.ResponseWriter, r *http.Request) {
	Broadcast := model.Training{}
	req.GetRequestBody(r, &Broadcast)
	// Keep only what the uploader may choose (no id, no creator).
	Broadcast = usecase.NewTrainingFromRequest(Broadcast)
	user := req.GetLoggedInUser(r)
	err := Broadcast.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	bd, err := usecase.CreateTraining(Broadcast, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Broadcast created", 201)
}

func GetUserTraining(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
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
