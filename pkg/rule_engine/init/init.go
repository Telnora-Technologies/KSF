package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/rule_engine/api"
	"github.com/ksf-service/pkg/rule_engine/model"
	"github.com/ksf-service/utils/dbmigrate"
)

func InitRuleEngine(router *mux.Router) {
	dbmigrate.Check(database.GetDB().AutoMigrate(&model.Trigger{}, &model.TriggerLog{}))
	api.Router(router)
}
