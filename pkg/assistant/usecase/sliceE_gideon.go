package usecase

// Take the commander off an operation (adm-remove-gideon). The backend function RemoveGideon clears the Gideon and
// takes back the Gideon powers if the person commands nothing else; the operation and its records are untouched.

import (
	"fmt"
	"regexp"
	"strconv"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	opUsecase "github.com/ksf-service/pkg/operations/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func opsWithGideon(db *gorm.DB, f fields) []model.Option {
	var rows []struct {
		ID     uint
		Name   string
		Status string
		First  string
		Last   string
	}
	db.Table("operations").
		Select("operations.id AS id, operations.name AS name, operations.status AS status, users.firstname AS first, users.lastname AS last").
		Joins("LEFT JOIN users ON users.id = operations.gideon_id").
		Where("operations.gideon_id <> 0 AND operations.status IN ?", []string{opModel.OperationStatusActive, opModel.OperationStatusScheduled}).
		Order("operations.id DESC").Limit(15).Scan(&rows)
	out := make([]model.Option, 0, len(rows))
	for _, r := range rows {
		out = append(out, model.Option{
			Value: strconv.FormatUint(uint64(r.ID), 10),
			Label: fmt.Sprintf("%s (%s, Gideon %s %s)", r.Name, statusWords(r.Status), r.First, r.Last),
		})
	}
	return out
}

func init() {
	flows = append(flows, flowDef{
		ID: "adm-remove-gideon", Title: "Take the Gideon off an operation",
		Keywords: []string{"remove gideon", "remove the gideon", "take gideon off", "relieve gideon", "relieve the commander", "no gideon", "remove the commander", "take the commander off"},
		Fields: []fieldDef{
			{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation should have its Gideon removed?", Options: opsWithGideon,
				Why: "Only running or scheduled operations that have a Gideon are listed."},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			return []string{
				"Take the Gideon off " + opName(db, f["operation"]) + ".",
				"They are told they no longer command it, and lose the Gideon powers unless they command another running operation.",
				"The operation keeps all its records, but has no commander until you assign one. I will also raise it as a problem until you do.",
			}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := sbAdminOnly(actor); err != nil {
				return result{}, err
			}
			oid, _ := num(f["operation"])
			op, prev, err := opUsecase.RemoveGideon(oid, actor)
			if err != nil {
				return result{}, err
			}
			name := prev.Firstname + " " + prev.Lastname
			return result{
				Messages: []string{"Done. " + name + " no longer commands “" + op.Name + "”."},
				Follow:   []model.Option{{Value: "assign-gideon", Label: "Assign a new Gideon", Flow: "assign-gideon", Fields: map[string]string{"operation": f["operation"]}}},
			}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			op, ok := readOperation(db, f["operation"])
			if !ok {
				return []string{"Problem: I cannot find that operation any more."}
			}
			if op.GideonId != 0 {
				return []string{"Problem: the operation still shows a Gideon."}
			}
			return []string{"“" + op.Name + "” now has no Gideon."}
		},
	})
	intentList = append([]intentRule{{
		re:    regexp.MustCompile(`\b(remove|relieve|take off|take away|drop|clear)\b.*\b(gideon|commander)\b|\b(gideon|commander)\b.*\b(removed|relieved|off the operation)\b`),
		flows: []string{"adm-remove-gideon"},
	}}, intentList...)
}
