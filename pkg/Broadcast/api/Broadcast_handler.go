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
		// since CanCreateBroadcast only recognizes Admin/Gideon/Unit Head.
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
		default:
			req.SendSuccessResponse(w, false, nil, "only admin, gideon, unit head, a field-response role, or monitoring/evaluation (notify only) can send broadcasts", http.StatusForbidden)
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

	item := req.GetRequestQueryItem(r, "unit_id")

	// BroadCastMessage now creates the broadcast row, its targets, and every
	// recipient's notification row inside one transaction — an error here
	// means none of it was committed, so "Broadcast created" below only ever
	// fires when notifications were genuinely recorded too. This is still an
	// in-app notification record, not a confirmed device push (no APNs/FCM
	// delivery exists in this system), so the message says "created", never
	// "sent"/"delivered to devices".
	intID, err := strconv.Atoi(item)
	if err != nil {
		log.Println("============= no unit id was passed ===========")
		bd, err := usecase.BroadCastMessage(Broadcast, user)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Broadcast failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
		req.SendSuccessResponse(w, true, bd, "Broadcast created and notifications recorded", 201)
		return
	}
	Broadcast.UnitId = uint(intID)

	bd, err := usecase.BroadCastMessage(Broadcast, user)

	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Broadcast failed: "+err.Error(), http.StatusInternalServerError)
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

func GetUserBroadCasts(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	user.AttachUnit()
	user.GetRoles()
	bd, err := usecase.GetBroadcast(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bd, "Broadcasts retrieved", 200)
}
