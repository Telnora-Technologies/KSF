package api

import (
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/rule_engine/model"
	"github.com/ksf-service/pkg/rule_engine/usecase"
	req "github.com/ksf-service/utils/http"
)

func CreateTrigger(w http.ResponseWriter, r *http.Request) {
	var body model.CreateTriggerRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	trigger, err := usecase.CreateTrigger(body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, trigger, "trigger created", http.StatusCreated)
}

func ListTriggers(w http.ResponseWriter, r *http.Request) {
	triggers, err := usecase.ListTriggers()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, triggers, "triggers listed", http.StatusOK)
}

func UpdateTrigger(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, _ := strconv.ParseUint(idStr, 10, 32)

	var body model.CreateTriggerRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	trigger, err := usecase.UpdateTrigger(uint(id), body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, trigger, "trigger updated", http.StatusOK)
}

func DeleteTrigger(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, _ := strconv.ParseUint(idStr, 10, 32)

	if err := usecase.DeleteTrigger(uint(id), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "trigger deleted", http.StatusOK)
}

func GetTriggerLogs(w http.ResponseWriter, r *http.Request) {
	logs, err := usecase.GetTriggerLogs()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, logs, "trigger logs", http.StatusOK)
}
