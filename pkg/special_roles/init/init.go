package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/special_roles/api"
	"github.com/ksf-service/pkg/special_roles/model"
	"github.com/ksf-service/utils/dbmigrate"
)

func InitSpecialRoles(router *mux.Router) {
	dbmigrate.Check(database.GetDB().AutoMigrate(&model.SpecialRoleAssignment{}))
	api.Router(router)
}
