package init

import (
	"github.com/gorilla/mux"
	aiApi "github.com/ksf-service/pkg/ai_assistance/api"
)

// InitAIAssistance initializes the AI assistance module
func InitAIAssistance(router *mux.Router) {
	aiApi.InitAIUsecase()
	aiApi.Router(router)
}
