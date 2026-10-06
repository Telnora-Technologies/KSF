package usecase

import (
	"fmt"

	"github.com/ksf-service/config/database"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	"github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
)

// Program access. Admin and M&E see every transport program. Everyone else
// sees a program when they created it, are on its staff list, or (older
// programs tied to an operation) are rostered on that operation in a transport
// role. Nothing else opens a program, so a person only ever sees the programs
// they actually work on.

// sees every program: Admin and M&E.
func seesAllPrograms(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING)
}

// rosterOperationIdsForTransport lists the active operations the user is on the
// roster of in any transport role.
func rosterOperationIdsForTransport(userId uint) []uint {
	seen := map[uint]bool{}
	ids := []uint{}
	for _, role := range userModel.TransportRoles {
		opIds, err := specialRolesUsecase.GetActiveRosterOperationIdsForRole(userId, specialRolesModel.SpecialRole(role))
		if err != nil {
			continue
		}
		for _, id := range opIds {
			if !seen[id] {
				seen[id] = true
				ids = append(ids, id)
			}
		}
	}
	return ids
}

// CanAccessProgram reports whether actor may see and work with the program.
func CanAccessProgram(actor userModel.Users, programId uint) (bool, error) {
	if seesAllPrograms(actor) {
		return true, nil
	}
	program, err := repository.GetProgramByID(programId)
	if err != nil {
		return false, err
	}
	if program.CreatorId == actor.ID {
		return true, nil
	}
	var staffCount int64
	if err := database.GetDB().Model(&model.TransportProgramStaff{}).
		Where("program_id = ? AND user_id = ?", programId, actor.ID).Count(&staffCount).Error; err != nil {
		return false, err
	}
	if staffCount > 0 {
		return true, nil
	}
	if program.OperationID != nil {
		for _, id := range rosterOperationIdsForTransport(actor.ID) {
			if id == *program.OperationID {
				return true, nil
			}
		}
	}
	return false, nil
}

// RequireProgramAccess is CanAccessProgram as an error, for handlers.
func RequireProgramAccess(actor userModel.Users, programId uint) error {
	ok, err := CanAccessProgram(actor, programId)
	if err != nil {
		return err
	}
	if !ok {
		return fmt.Errorf("you are not on this transport program")
	}
	return nil
}

// RequireRouteAccess is RequireProgramAccess for a route's program.
func RequireRouteAccess(actor userModel.Users, routeId uint) error {
	route, err := repository.GetRouteByID(routeId)
	if err != nil {
		return err
	}
	return RequireProgramAccess(actor, route.ProgramID)
}

// isStaffOnProgram reports whether userId works program in the given transport
// role: a staff row for that role, or (program tied to an operation) a roster
// line for that role on that operation.
func isStaffOnProgram(userId uint, program *model.TransportProgram, role userModel.Role) (bool, error) {
	var count int64
	if err := database.GetDB().Model(&model.TransportProgramStaff{}).
		Where("program_id = ? AND user_id = ? AND role = ?", program.ID, userId, string(role)).Count(&count).Error; err != nil {
		return false, err
	}
	if count > 0 {
		return true, nil
	}
	if program.OperationID != nil {
		return isRosteredAsRoleOnOperation(userId, *program.OperationID, role)
	}
	return false, nil
}

// programStaffUsers lists everyone working program in role (staff rows plus
// the linked operation's roster), each person once.
func programStaffUsers(program *model.TransportProgram, role userModel.Role) ([]userModel.Users, error) {
	var staff []model.TransportProgramStaff
	if err := database.GetDB().Where("program_id = ? AND role = ?", program.ID, string(role)).Find(&staff).Error; err != nil {
		return nil, err
	}
	ids := make([]uint, 0, len(staff))
	for _, s := range staff {
		ids = append(ids, s.UserID)
	}
	users := []userModel.Users{}
	seen := map[uint]bool{}
	if len(ids) > 0 {
		if err := database.GetDB().Where("id IN ?", ids).Find(&users).Error; err != nil {
			return nil, err
		}
		for _, u := range users {
			seen[u.ID] = true
		}
	}
	if program.OperationID != nil {
		rostered, err := eligibleRosterUsers(*program.OperationID, role)
		if err != nil {
			return nil, err
		}
		for _, u := range rostered {
			if !seen[u.ID] {
				seen[u.ID] = true
				users = append(users, u)
			}
		}
	}
	return users, nil
}

// GetProgramEligibleCoordinators / Conductors feed the route pickers.
func GetProgramEligibleCoordinators(programId uint) ([]userModel.Users, error) {
	program, err := repository.GetProgramByID(programId)
	if err != nil {
		return nil, err
	}
	return programStaffUsers(program, userModel.ROLE_TRANSPORT_COORDINATOR)
}

func GetProgramEligibleConductors(programId uint) ([]userModel.Users, error) {
	program, err := repository.GetProgramByID(programId)
	if err != nil {
		return nil, err
	}
	return programStaffUsers(program, userModel.ROLE_TRANSPORT_CONDUCTOR)
}

// ListProgramStaff lists the program's staff rows with names.
func ListProgramStaff(programId uint) ([]model.ProgramStaffMember, error) {
	members := []model.ProgramStaffMember{}
	err := database.GetDB().Table("transport_program_staff s").
		Select("s.user_id, s.role, s.program_id, CONCAT(u.firstname, ' ', u.lastname) AS name, u.user_name AS user_name").
		Joins("JOIN users u ON u.id = s.user_id").
		Where("s.program_id = ?", programId).Order("s.role, u.firstname").Scan(&members).Error
	return members, err
}

// StaffPool lists every account holding the role permanently - the people a
// Lead can pick from when staffing a program.
func StaffPool(role userModel.Role) ([]userModel.Users, error) {
	if !userModel.IsTransportRole(role) {
		return nil, fmt.Errorf("not a transport role")
	}
	users := []userModel.Users{}
	err := database.GetDB().
		Where("id IN (SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.name = ?)", string(role)).
		Find(&users).Error
	return users, err
}

// AddProgramStaff puts a person on a program in a transport role they hold.
func AddProgramStaff(programId uint, req model.AddProgramStaffRequest, actor userModel.Users) error {
	role := userModel.Role(req.Role)
	if !userModel.IsTransportRole(role) {
		return fmt.Errorf("role must be a transport role")
	}
	if err := RequireProgramAccess(actor, programId); err != nil {
		return err
	}
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) && !userUsecase.CallerHasRole(actor, userModel.ROLE_TRANSPORT_LEAD) {
		return fmt.Errorf("only an Admin or a Transport Lead can staff a program")
	}
	var person userModel.Users
	if err := database.GetDB().First(&person, req.UserID).Error; err != nil {
		return fmt.Errorf("person not found")
	}
	person.GetRoles()
	if !userUsecase.CallerHasRole(person, role) {
		return fmt.Errorf("that person does not hold the %s role", req.Role)
	}
	row := model.TransportProgramStaff{ProgramID: programId, UserID: req.UserID, Role: req.Role, AddedBy: actor.ID}
	var existing int64
	database.GetDB().Model(&model.TransportProgramStaff{}).
		Where("program_id = ? AND user_id = ? AND role = ?", programId, req.UserID, req.Role).Count(&existing)
	if existing > 0 {
		return nil
	}
	return database.GetDB().Create(&row).Error
}

// RemoveProgramStaff takes a person off a program's staff list.
// With role empty, every transport role the person has on the program is removed.
func RemoveProgramStaff(programId, userId uint, role string, actor userModel.Users) error {
	if err := RequireProgramAccess(actor, programId); err != nil {
		return err
	}
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) && !userUsecase.CallerHasRole(actor, userModel.ROLE_TRANSPORT_LEAD) {
		return fmt.Errorf("only an Admin or a Transport Lead can staff a program")
	}
	q := database.GetDB().Where("program_id = ? AND user_id = ?", programId, userId)
	if role != "" {
		q = q.Where("role = ?", role)
	}
	return q.Delete(&model.TransportProgramStaff{}).Error
}

// visibleProgramScope is what GetAllPrograms filters by; nil means everything.
func visibleProgramScope(actor userModel.Users) *repository.ProgramScope {
	if seesAllPrograms(actor) {
		return nil
	}
	return &repository.ProgramScope{UserID: actor.ID, OperationIDs: rosterOperationIdsForTransport(actor.ID)}
}

// visibleProgramIDs returns the ids of programs actor may see; all=true means
// no filter (Admin/M&E).
func visibleProgramIDs(actor userModel.Users) (ids []uint, all bool, err error) {
	scope := visibleProgramScope(actor)
	if scope == nil {
		return nil, true, nil
	}
	q := database.GetDB().Model(&model.TransportProgram{}).Select("id")
	if len(scope.OperationIDs) > 0 {
		q = q.Where("creator_id = ? OR id IN (SELECT program_id FROM transport_program_staff WHERE user_id = ?) OR operation_id IN ?", scope.UserID, scope.UserID, scope.OperationIDs)
	} else {
		q = q.Where("creator_id = ? OR id IN (SELECT program_id FROM transport_program_staff WHERE user_id = ?)", scope.UserID, scope.UserID)
	}
	err = q.Pluck("id", &ids).Error
	return ids, false, err
}

// GetAllRoutesFor lists routes on the programs actor can see.
func GetAllRoutesFor(page, limit int, actor userModel.Users) ([]model.TransportRoute, int64, error) {
	ids, all, err := visibleProgramIDs(actor)
	if err != nil {
		return nil, 0, err
	}
	if all {
		return repository.GetAllRoutes(page, limit, nil)
	}
	if len(ids) == 0 {
		return []model.TransportRoute{}, 0, nil
	}
	return repository.GetAllRoutes(page, limit, ids)
}

// GetPendingVehicleRequestsFor lists pending requests on routes of visible programs.
func GetPendingVehicleRequestsFor(actor userModel.Users) ([]model.VehicleRequest, error) {
	ids, all, err := visibleProgramIDs(actor)
	if err != nil {
		return nil, err
	}
	if all {
		return repository.GetPendingVehicleRequests(nil)
	}
	if len(ids) == 0 {
		return []model.VehicleRequest{}, nil
	}
	return repository.GetPendingVehicleRequests(ids)
}
