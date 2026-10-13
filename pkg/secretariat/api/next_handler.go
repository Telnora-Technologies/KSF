package api

// Handlers added 2026-10-13: edit a planned meeting, and the photo of an incoming letter.

import (
	"net/http"

	"github.com/ksf-service/pkg/secretariat/usecase"
	req "github.com/ksf-service/utils/http"
)

func EditMeeting(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b usecase.MeetingEditIn
	if !good || !body(w, r, &b) {
		return
	}
	res, err := usecase.EditMeeting(req.GetLoggedInUser(r), id, b)
	if err != nil {
		// A clash is not a server error: the answer carries the clash list and a suggested time.
		if len(res.Clash.Clashes) > 0 {
			req.SendSuccessResponse(w, false, res.Clash, err.Error(), http.StatusBadRequest)
			return
		}
		fail(w, err)
		return
	}
	ok(w, res, "Meeting changed")
}

func SetRegisterPhoto(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Photo string `json:"photo"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.SetRegisterPhoto(req.GetLoggedInUser(r), id, b.Photo)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Photo saved")
}

func GetRegisterEntry(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetRegisterEntry(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Register entry retrieved")
}
