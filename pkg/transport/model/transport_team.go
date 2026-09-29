package model

import userModel "github.com/ksf-service/pkg/users/model"

// TransportTeamGroup is everyone working transport under a Transport Lead on
// one operation — the Lead outranks all three roles by role alone, so this
// is NOT gated by the roster "is_lead" flag the generic My Team/leadership
// screen uses; holding transport_lead on the operation is enough.
type TransportTeamGroup struct {
	OperationID   uint             `json:"operation_id"`
	OperationName string           `json:"operation_name"`
	Dispatchers   []userModel.Users `json:"dispatchers"`
	Coordinators  []userModel.Users `json:"coordinators"`
	Conductors    []userModel.Users `json:"conductors"`
}
