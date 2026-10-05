package api

// "roadcastHandler handles routing
import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/broadcast").Subrouter()
	//add auth middleware
	baseRoute.Use(req.AuthMiddleware)
	baseRoute.HandleFunc("", CreateBroadCast).Methods("POST")
	baseRoute.HandleFunc("", GetUserBroadCasts).Methods("GET")
	baseRoute.HandleFunc("/{id:[0-9]+}/receipts", GetBroadcastReceiptsHandler).Methods("GET")
	baseRoute.HandleFunc("/{id:[0-9]+}", RecallBroadcastHandler).Methods("DELETE")
	baseRoute.HandleFunc("/{id:[0-9]+}/everyone", RemoveBroadcastForEveryoneHandler).Methods("DELETE")
}
