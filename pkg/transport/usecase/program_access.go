package usecase

import (
	"fmt"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
)

// Program access. Only Admin sees every transport program (M&E has no
// transport access at all, owner decision 2026-10-15). Everyone else
// sees a program when they created it or are on its staff list. The linked
// operation's roster does not count (the migration copied those people into
// the staff lists). Nothing else opens a program, so a person only ever sees the programs
// they actually work on.

// sees every program: Admin only.
func seesAllPrograms(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN)
}

// IsMonitoringOnly reports whether actor is M&E with no Admin or transport
// role to fall back on. Such a person is refused everywhere in transport.
func IsMonitoringOnly(actor userModel.Users) bool {
	return actor.IsMonitoringOnly()
}

// CanAccessProgram reports whether actor may see and work with the program.
func CanAccessProgram(actor userModel.Users, programId uint) (bool, error) {
	if seesAllPrograms(actor) {
		return true, nil
	}
	if IsMonitoringOnly(actor) {
		return false, nil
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
// role: only a staff row for that role counts (the program's own team list).
func isStaffOnProgram(userId uint, program *model.TransportProgram, role userModel.Role) (bool, error) {
	var count int64
	if err := database.GetDB().Model(&model.TransportProgramStaff{}).
		Where("program_id = ? AND user_id = ? AND role = ?", program.ID, userId, string(role)).Count(&count).Error; err != nil {
		return false, err
	}
	return count > 0, nil
}

// programStaffUsers lists everyone on the program's team list in role, each person once.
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
	return users, nil
}

// EligiblePerson is one line in a route's Assign picker. It is the same
// user JSON as before plus on_program: true for people already on the
// program's team, false for people who hold the role but are not on the team
// yet (assigning them adds them to the team automatically).
type EligiblePerson struct {
	userModel.Users
	OnProgram bool `json:"on_program"`
}

// canStaffPrograms: only an Admin or a Transport Lead may staff a program.
func canStaffPrograms(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(actor, userModel.ROLE_TRANSPORT_LEAD)
}

// eligiblePeople lists program staff first, then (only for an Admin or Lead)
// everyone else who holds the role permanently, is active and is not yet on
// the program. Anyone else only ever sees the program's own team.
func eligiblePeople(programId uint, role userModel.Role, actor userModel.Users) ([]EligiblePerson, error) {
	program, err := repository.GetProgramByID(programId)
	if err != nil {
		return nil, err
	}
	staff, err := programStaffUsers(program, role)
	if err != nil {
		return nil, err
	}
	out := make([]EligiblePerson, 0, len(staff))
	onTeam := map[uint]bool{}
	for _, u := range staff {
		onTeam[u.ID] = true
		out = append(out, EligiblePerson{Users: u, OnProgram: true})
	}
	if !canStaffPrograms(actor) {
		return out, nil
	}
	pool, err := StaffPool(role)
	if err != nil {
		return nil, err
	}
	for _, u := range pool {
		if onTeam[u.ID] || !u.IsActive() {
			continue
		}
		out = append(out, EligiblePerson{Users: u, OnProgram: false})
	}
	return out, nil
}

// GetProgramEligibleCoordinators / Conductors feed the route pickers.
func GetProgramEligibleCoordinators(programId uint, actor userModel.Users) ([]EligiblePerson, error) {
	return eligiblePeople(programId, userModel.ROLE_TRANSPORT_COORDINATOR, actor)
}

func GetProgramEligibleConductors(programId uint, actor userModel.Users) ([]EligiblePerson, error) {
	return eligiblePeople(programId, userModel.ROLE_TRANSPORT_CONDUCTOR, actor)
}

// ensureOnProgramTeam makes sure personId is on the program's team in role.
// A person already on the team is left alone (added=false). A person who
// holds the role permanently but is not on the team yet is added by the
// acting Admin/Lead (added=true). A person without the role is refused with
// notHeldMsg. Only an Admin or a Transport Lead may add anyone.
func ensureOnProgramTeam(program *model.TransportProgram, personId uint, role userModel.Role, actor userModel.Users, notHeldMsg string) (added bool, err error) {
	on, err := isStaffOnProgram(personId, program, role)
	if err != nil {
		return false, err
	}
	if on {
		return false, nil
	}
	var person userModel.Users
	if e := database.GetDB().First(&person, personId).Error; e != nil {
		return false, fmt.Errorf("%s", notHeldMsg)
	}
	person.GetRoles()
	if !userUsecase.CallerHasRole(person, role) {
		return false, fmt.Errorf("%s", notHeldMsg)
	}
	if !canStaffPrograms(actor) {
		return false, fmt.Errorf("only an Admin or a Transport Lead can staff a program")
	}
	if err := AddProgramStaff(program.ID, model.AddProgramStaffRequest{UserID: personId, Role: string(role)}, actor); err != nil {
		return false, err
	}
	return true, nil
}

// undoProgramTeamAdd takes back a team row ensureOnProgramTeam just created,
// when the assignment that needed it failed.
func undoProgramTeamAdd(programId, personId uint, role userModel.Role) {
	database.GetDB().Where("program_id = ? AND user_id = ? AND role = ?", programId, personId, string(role)).
		Delete(&model.TransportProgramStaff{})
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
	return &repository.ProgramScope{UserID: actor.ID}
}

// visibleProgramIDs returns the ids of programs actor may see; all=true means
// no filter (Admin). M&E gets an empty list.
func visibleProgramIDs(actor userModel.Users) (ids []uint, all bool, err error) {
	scope := visibleProgramScope(actor)
	if scope == nil {
		return nil, true, nil
	}
	if IsMonitoringOnly(actor) {
		return []uint{}, false, nil
	}
	q := database.GetDB().Model(&model.TransportProgram{}).Select("id").
		Where("creator_id = ? OR id IN (SELECT program_id FROM transport_program_staff WHERE user_id = ?)", scope.UserID, scope.UserID)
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
