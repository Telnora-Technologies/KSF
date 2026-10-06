package model

import userModel "github.com/ksf-service/pkg/users/model"

// TransportTeamGroup is everyone working transport on one program (or, for an
// older operation-only group, on one operation roster). A Lead sees the
// programs they created or are staffed on; Admin and M&E see all. Not gated by
// the roster "is_lead" flag the generic My Team screen uses.
type TransportTeamGroup struct {
	// ProgramID is set for a program group (the normal case now); 0 for an
	// older operation-only group built from the roster.
	ProgramID     uint              `json:"program_id"`
	ProgramName   string            `json:"program_name"`
	OperationID   uint              `json:"operation_id"`
	OperationName string            `json:"operation_name"`
	Dispatchers   []userModel.Users `json:"dispatchers"`
	Coordinators  []userModel.Users `json:"coordinators"`
	Conductors    []userModel.Users `json:"conductors"`
}
