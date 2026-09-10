package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/special_roles/api"
	"github.com/ksf-service/pkg/special_roles/model"
)

func InitSpecialRoles(router *mux.Router) {
	database.GetDB().AutoMigrate(&model.SpecialRoleAssignment{})
	api.Router(router)
}
