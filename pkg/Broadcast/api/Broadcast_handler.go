package api

import (
	"log"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/Broadcast/model"
	"github.com/ksf-service/pkg/Broadcast/usecase"
	req "github.com/ksf-service/utils/http"
)

// "roadcastHandler handles HTTP requests
func CreateBroadCast(w http.ResponseWriter, r *http.Request) {
	Broadcast := model.Broadcast{}
	req.GetRequestBody(r, &Broadcast)
	// Keep only what the sender may choose (no id, no creator, no recipient ids).
	Broadcast = usecase.NewBroadcastFromRequest(Broadcast)
	user := req.GetLoggedInUser(r)
	if !usecase.CanCreateBroadcast(user) {
		// Field-response roles (crowd control, access control, etc.) can't
		// send an arbitrary broadcast, but do need a narrow "sound the
		// alarm" / "notify command" path — Force Alert and incident-report
		// escalation checkboxes were both getting a blanket 403 here before,
		// since CanCreateBroadcast only recognizes Admin/Gideon/Team Lead.
		// Monitoring/M&E gets the same narrow "notify command" shape (its
		// "Send to Admin" button) but never the wider emergency-to-everyone
		// one — M&E holds no roster team for that to reach.
		switch {
		case usecase.IsFieldResponseRole(user):
			if err := usecase.ValidateFieldAlert(Broadcast); err != nil {
				req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
				return
			}
		case usecase.CallerHasMonitoringRole(user):
			if err := usecase.ValidateMonitoringNotify(Broadcast); err != nil {
				req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
				return
			}
		case usecase.IsSecretaryRole(user):
			if err := usecase.ValidateSecretaryBroadcast(Broadcast); err != nil {
				req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
				return
			}
		default:
			req.SendSuccessResponse(w, false, nil, "only admin, gideon, team lead, the Secretary, a field-response role, or monitoring/evaluation (notify only) can send broadcasts", http.StatusForbidden)
			return
		}
	}
	if err := usecase.ValidateUserComposedBroadcast(Broadcast, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	err := Broadcast.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	// BroadCastMessage creates the broadcast row, its targets, and every
	// recipient's notification row inside one transaction — an error here
	// means none of it was committed, so "Broadcast created" below only ever
	// fires when notifications were genuinely recorded too. This is still an
	// in-app notification record, not a confirmed device push (no APNs/FCM
	// delivery exists in this system), so the message says "created", never
	// "sent"/"delivered to devices".
	bd, err := usecase.BroadCastMessage(Broadcast, user)
	if err != nil {
		log.Println("broadcast failed:", err)
		req.SendSuccessResponse(w, false, nil, "broadcast could not be sent, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Broadcast created and notifications recorded", 201)
}

// GetBroadcastReceiptsHandler handles GET /broadcast/{id}/receipts — who a
// broadcast reached and who has read it so far.
func GetBroadcastReceiptsHandler(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(mux.Vars(r)["id"])
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid broadcast id", http.StatusBadRequest)
		return
	}
	receipts, err := usecase.GetBroadcastReceipts(uint(id), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	req.SendSuccessResponse(w, true, receipts, "Receipts retrieved", http.StatusOK)
}

// RecallBroadcastHandler handles DELETE /broadcast/{id} — pulls back a
// broadcast nobody has read yet.
func RecallBroadcastHandler(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(mux.Vars(r)["id"])
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid broadcast id", http.StatusBadRequest)
		return
	}
	if err := usecase.RecallBroadcast(uint(id), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Broadcast recalled", http.StatusOK)
}

// RemoveBroadcastForEveryoneHandler handles DELETE /broadcast/{id}/everyone -
// Admin only: takes a test or mistaken message away from every recipient, even
// after it has been read.
func RemoveBroadcastForEveryoneHandler(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(mux.Vars(r)["id"])
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid broadcast id", http.StatusBadRequest)
		return
	}
	if err := usecase.RemoveBroadcastForEveryone(uint(id), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Message removed for everyone", http.StatusOK)
}

func GetUserBroadCasts(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	user.GetRoles()
	bd, err := usecase.GetBroadcast(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Broadcasts retrieved", 200)
}
