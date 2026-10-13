package usecase

// A photo of an incoming letter. The picture is checked by its real bytes (jpeg, png or webp, at most 8 MB),
// stored through the same uploader the other modules use, and only its address is kept in the register. A photo
// that is replaced is never deleted: the old address stays in the audit line.

import (
	"errors"
	"fmt"
	"strings"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/misc"
)

// MaxLetterPhotoBytes is the largest photo (after decoding) the register accepts.
const MaxLetterPhotoBytes = 8 << 20

// PhotoUploader stores the picture and returns its address. It is a variable so tests can use a fake that never
// touches S3.
var PhotoUploader = func(data []byte, contentType string) (string, error) {
	return misc.UploadItemToS3(data, contentType, map[string]string{"path_prefix": "register_letters/"})
}

// storeLetterPhoto checks and uploads one base64 picture ("data:image/jpeg;base64,...").
func storeLetterPhoto(photo string) (string, error) {
	photo = strings.TrimSpace(photo)
	if photo == "" {
		return "", errors.New("send the photo of the letter")
	}
	data, _, err := misc.ParseBase64Image(photo)
	if err != nil {
		return "", errors.New("I could not read that photo: send it as a jpeg, png or webp picture")
	}
	if len(data) > MaxLetterPhotoBytes {
		return "", errors.New("that photo is too large: it can be at most 8 MB")
	}
	info, ok := misc.InspectUpload(data)
	if !ok || info.Kind != misc.KindImage || (info.Mime != "image/jpeg" && info.Mime != "image/png" && info.Mime != "image/webp") {
		return "", errors.New("that is not a usable photo: send a jpeg, png or webp picture")
	}
	url, err := PhotoUploader(data, info.Mime)
	if err != nil {
		return "", errors.New("the photo could not be saved, please try again")
	}
	if strings.TrimSpace(url) == "" {
		return "", errors.New("the photo could not be saved, please try again")
	}
	return url, nil
}

// SetRegisterPhoto attaches (or replaces) the photo of a register entry. Secretary or Admin, and only for an
// entry that person may see.
func SetRegisterPhoto(actor userModel.Users, id uint, photo string) (RegisterView, error) {
	if err := requireSecretary(actor); err != nil {
		return RegisterView{}, err
	}
	db := dbh()
	var e model.RegisterEntry
	if err := db.First(&e, id).Error; err != nil || e.Withdrawn != "" || !canSee(actor, e.Confidential, e.CreatedBy) {
		return RegisterView{}, errors.New("that register entry was not found")
	}
	url, err := storeLetterPhoto(photo)
	if err != nil {
		return RegisterView{}, err
	}
	old := ""
	if e.PhotoURL != nil {
		old = *e.PhotoURL
	}
	if err := db.Model(&model.RegisterEntry{}).Where("id = ?", id).Update("photo_url", url).Error; err != nil {
		return RegisterView{}, err
	}
	if old != "" {
		audit(actor, fmt.Sprintf("replaced the photo of register entry %s (the old photo is kept at %s)", e.RefCode, old))
	} else {
		audit(actor, "attached a photo to register entry "+e.RefCode)
	}
	e.PhotoURL = &url
	return regViewFor(actor, e), nil
}

// GetRegisterEntry is one register entry with its photo, for a person who may see it.
func GetRegisterEntry(actor userModel.Users, id uint) (RegisterView, error) {
	if err := requireSecretary(actor); err != nil {
		return RegisterView{}, err
	}
	var e model.RegisterEntry
	if err := dbh().First(&e, id).Error; err != nil || e.Withdrawn != "" || !canSee(actor, e.Confidential, e.CreatedBy) {
		return RegisterView{}, errors.New("that register entry was not found")
	}
	return regView(e), nil
}

// regViewFor is regView, but the photo address is left out for someone who may not see the entry.
func regViewFor(actor userModel.Users, e model.RegisterEntry) RegisterView {
	v := regView(e)
	if !canSee(actor, e.Confidential, e.CreatedBy) {
		v.PhotoURL = nil
	}
	return v
}
