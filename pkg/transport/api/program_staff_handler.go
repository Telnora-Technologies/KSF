package api

import (
	"log"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/repository"
	"github.com/ksf-service/pkg/transport/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
)

// programScopeMiddleware keeps every program- or route-scoped transport call to
// the programs the caller actually works on (Admin: all). A coordinator
// or conductor assigned to a route may still open that route.
func programScopeMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		vars := mux.Vars(r)
		user := req.GetLoggedInUser(r)

		deny := func() {
			req.SendSuccessResponse(w, false, nil, "You are not on this transport program", http.StatusForbidden)
		}
		parse := func(s string) (uint, bool) {
			v, err := strconv.ParseUint(s, 10, 32)
			return uint(v), err == nil && v > 0
		}

		if s, ok := vars["program_id"]; ok {
			id, valid := parse(s)
			if !valid {
				next.ServeHTTP(w, r)
				return
			}
			if allowed, err := usecase.CanAccessProgram(user, id); err != nil || !allowed {
				deny()
				return
			}
		}

		routeVar := ""
		if s, ok := vars["route_id"]; ok {
			routeVar = s
		}
		path := r.URL.Path
		if routeVar == "" {
			if s, ok := vars["id"]; ok {
				if containsSegment(path, "/programs/") {
					if id, valid := parse(s); valid {
						if allowed, err := usecase.CanAccessProgram(user, id); err != nil || !allowed {
							deny()
							return
						}
					}
				} else if containsSegment(path, "/routes/") {
					routeVar = s
				} else if id, valid := parse(s); valid {
					// By-id alert / vehicle-assignment / vehicle-request routes:
					// resolve to the program or route they belong to.
					switch {
					case containsSegment(path, "/alerts/"):
						if alert, e := repository.GetAlertByID(id); e == nil && alert != nil {
							if allowed, err := usecase.CanAccessProgram(user, alert.ProgramID); err != nil || !allowed {
								deny()
								return
							}
						}
					case containsSegment(path, "/vehicle-assignments/"):
						if a, e := repository.GetVehicleAssignmentByID(id); e == nil && a != nil {
							routeVar = strconv.FormatUint(uint64(a.RouteID), 10)
						}
					case containsSegment(path, "/vehicle-requests/"):
						if vr, e := repository.GetVehicleRequestByID(id); e == nil && vr != nil {
							routeVar = strconv.FormatUint(uint64(vr.RouteID), 10)
						}
					}
				}
			}
		}
		if routeVar != "" {
			if id, valid := parse(routeVar); valid {
				if err := usecase.RequireRouteAccess(user, id); err != nil {
					assigned := false
					if cr, e := repository.GetCoordinatorByRoute(id); e == nil && cr != nil && cr.CoordinatorID == user.ID {
						assigned = true
					}
					if !assigned {
						if ok, e := repository.IsConductorAssignedToRoute(user.ID, id); e == nil && ok {
							assigned = true
						}
					}
					if !assigned {
						deny()
						return
					}
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

func containsSegment(path, seg string) bool {
	for i := 0; i+len(seg) <= len(path); i++ {
		if path[i:i+len(seg)] == seg {
			return true
		}
	}
	return false
}

// ==================== PROGRAM STAFF HANDLERS ====================

func programIdVar(w http.ResponseWriter, r *http.Request) (uint, bool) {
	vars := mux.Vars(r)
	s := vars["id"]
	if s == "" {
		s = vars["program_id"]
	}
	id, err := strconv.ParseUint(s, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return 0, false
	}
	return uint(id), true
}

func GetProgramStaffHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := programIdVar(w, r)
	if !ok {
		return
	}
	staff, err := usecase.ListProgramStaff(id)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, staff, "Program staff retrieved", http.StatusOK)
}

func AddProgramStaffHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := programIdVar(w, r)
	if !ok {
		return
	}
	var request model.AddProgramStaffRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}
	if err := usecase.AddProgramStaff(id, request, req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Added to the program", http.StatusCreated)
}

func RemoveProgramStaffHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := programIdVar(w, r)
	if !ok {
		return
	}
	userId, err := strconv.ParseUint(mux.Vars(r)["user_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid user ID", http.StatusBadRequest)
		return
	}
	if err := usecase.RemoveProgramStaff(id, uint(userId), req.GetRequestQueryItem(r, "role"), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Removed from the program", http.StatusOK)
}

// GetStaffPoolHandler lists accounts holding a transport role - what a Lead
// picks from when staffing a program.
func GetStaffPoolHandler(w http.ResponseWriter, r *http.Request) {
	role := userModel.Role(req.GetRequestQueryItem(r, "role"))
	users, err := usecase.StaffPool(role)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, users, "Staff pool retrieved", http.StatusOK)
}

func GetProgramEligibleCoordinatorsHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := programIdVar(w, r)
	if !ok {
		return
	}
	users, err := usecase.GetProgramEligibleCoordinators(id, req.GetLoggedInUser(r))
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, users, "Eligible coordinators retrieved", http.StatusOK)
}

func GetProgramEligibleConductorsHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := programIdVar(w, r)
	if !ok {
		return
	}
	users, err := usecase.GetProgramEligibleConductors(id, req.GetLoggedInUser(r))
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, users, "Eligible conductors retrieved", http.StatusOK)
}
