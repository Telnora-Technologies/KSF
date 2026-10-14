package usecase

import (
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// jpegText is a tiny but real jpeg header, as the base64 text a phone sends.
func jpegText() string {
	b := append([]byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00}, make([]byte, 64)...)
	return "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(b)
}

// fakeUploader replaces the S3 uploader for a test and counts the uploads.
func fakeUploader(t *testing.T) *[]string {
	t.Helper()
	var urls []string
	old := PhotoUploader
	PhotoUploader = func(data []byte, contentType string) (string, error) {
		u := "https://files.example/letter" + string(rune('0'+len(urls))) + ".jpg"
		urls = append(urls, u)
		return u, nil
	}
	t.Cleanup(func() { PhotoUploader = old })
	return &urls
}

func TestLetterPhotoOnLogAndReplaceKeepsTheOldAddress(t *testing.T) {
	w := newSecWorld(t)
	urls := fakeUploader(t)
	v, err := LogIncoming(w.sec, RegisterIn{Party: "Ministry", Subject: "Permit", Photo: jpegText()})
	require.NoError(t, err)
	require.NotNil(t, v.PhotoURL)
	require.Equal(t, "https://files.example/letter0.jpg", *v.PhotoURL)
	require.Empty(t, v.Photo, "the raw picture text is no longer stored")

	list, err := ListRegister(w.sec, "", "", false, "")
	require.NoError(t, err)
	require.Equal(t, *v.PhotoURL, *list[0].PhotoURL)

	v2, err := SetRegisterPhoto(w.sec, v.ID, jpegText())
	require.NoError(t, err)
	require.Equal(t, "https://files.example/letter1.jpg", *v2.PhotoURL)
	require.Len(t, *urls, 2)
	require.Eventually(t, func() bool {
		var lines int64
		w.db.Model(&userModel.Audit{}).Where("details LIKE ?", "%old photo is kept at https://files.example/letter0.jpg%").Count(&lines)
		return lines == 1
	}, 3*time.Second, 50*time.Millisecond, "the old address is in the audit line")
	got, err := GetRegisterEntry(w.sec, v.ID)
	require.NoError(t, err)
	require.Equal(t, "https://files.example/letter1.jpg", *got.PhotoURL)
}

func TestLetterPhotoIsValidated(t *testing.T) {
	w := newSecWorld(t)
	urls := fakeUploader(t)
	_, err := LogIncoming(w.sec, RegisterIn{Party: "A", Subject: "B", Photo: "data:image/jpeg;base64,!!!"})
	require.Error(t, err)
	notImage := "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString([]byte("this is plainly not a picture at all"))
	_, err = LogIncoming(w.sec, RegisterIn{Party: "A", Subject: "B", Photo: notImage})
	require.ErrorContains(t, err, "not a usable photo")
	gif := "data:image/gif;base64," + base64.StdEncoding.EncodeToString(append([]byte("GIF89a"), make([]byte, 40)...))
	_, err = LogIncoming(w.sec, RegisterIn{Party: "A", Subject: "B", Photo: gif})
	require.Error(t, err, "only jpeg, png and webp")
	big := make([]byte, MaxLetterPhotoBytes+10)
	copy(big, []byte{0xFF, 0xD8, 0xFF, 0xE0})
	_, err = LogIncoming(w.sec, RegisterIn{Party: "A", Subject: "B", Photo: "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(big)})
	require.ErrorContains(t, err, "8 MB")
	require.Empty(t, *urls, "nothing was uploaded")
	var n int64
	w.db.Model(&model.RegisterEntry{}).Count(&n)
	require.Zero(t, n, "a bad photo refuses the entry before a reference number is used")

	PhotoUploader = func([]byte, string) (string, error) { return "", errors.New("s3 down") }
	_, err = LogIncoming(w.sec, RegisterIn{Party: "A", Subject: "B", Photo: jpegText()})
	require.ErrorContains(t, err, "could not be saved")
	_, err = SetRegisterPhoto(w.sec, 1, "")
	require.Error(t, err)
}

func TestLetterPhotoRespectsWhoMaySeeTheEntry(t *testing.T) {
	w := newSecWorld(t)
	fakeUploader(t)
	// an entry marked "admin only" is open to the person who wrote it and the people named on it, never to the
	// Secretary by default and not to the Admin either (the Admin is not a Secretariat user)
	e := model.RegisterEntry{Direction: model.DirIn, RefCode: "KSF/IN/2026/0099", Party: "X", Subject: "Y", Status: model.RegReceived, CreatedBy: w.tom.ID, Confidential: model.ConfAdminOnly}
	require.NoError(t, w.db.Create(&e).Error)
	_, err := SetRegisterPhoto(w.sec, e.ID, jpegText())
	require.ErrorContains(t, err, "not found", "the Secretary may not touch an entry that is not hers to see")
	_, err = GetRegisterEntry(w.sec, e.ID)
	require.Error(t, err)
	list, _ := ListRegister(w.sec, "", "", false, "")
	for _, x := range list {
		require.NotEqual(t, e.ID, x.ID, "the list hides it, photo included")
	}
	_, err = SetRegisterPhoto(w.admin, e.ID, jpegText())
	require.Error(t, err)
	_, err = SetRegisterPhoto(w.mia, e.ID, jpegText())
	require.Error(t, err)
	_, err = SetRegisterPhoto(w.gideon, e.ID, jpegText())
	require.Error(t, err)
	require.False(t, strings.Contains(err.Error(), "files.example"))
}
