package api

import (
	"context"
	"net/http"
	"time"

	"github.com/ksf-service/pkg/ai_assistance/model"
	"github.com/ksf-service/pkg/ai_assistance/usecase"
	req "github.com/ksf-service/utils/http"
)

var aiUsecase *usecase.AIUsecase

// InitAIUsecase initializes the AI usecase
func InitAIUsecase() {
	aiUsecase = usecase.NewAIUsecase()
}

// ProcessQuery handles AI query requests
func ProcessQuery(w http.ResponseWriter, r *http.Request) {
	var queryReq model.QueryRequest
	if err := req.GetRequestBody(r, &queryReq); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if queryReq.Query == "" {
		req.SendSuccessResponse(w, false, nil, "Query cannot be empty", http.StatusBadRequest)
		return
	}

	// Extract auth token from request header
	authToken := r.Header.Get("Authorization")

	// Create a context with timeout
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()

	// Process the query with auth token
	response, err := aiUsecase.QueryAIWithAuth(ctx, queryReq.Query, authToken)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, response, "Query processed successfully", http.StatusOK)
}

// GetQueryHistory could be implemented to track queries
func GetQueryHistory(w http.ResponseWriter, r *http.Request) {
	req.SendSuccessResponse(w, true, []interface{}{}, "Query history retrieved successfully", http.StatusOK)
}
