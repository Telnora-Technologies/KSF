package usecase

// The protected Finance seat, part 2: each holder's SEAT CODE and registered FINANCE DEVICE.
//
// The seat code (6 to 12 characters, kept only as a bcrypt hash) confirms every serious step: approving or
// removing a holder, handing over the seat, and using Finance on a new phone. Five wrong tries in a row lock it
// for 15 minutes (and raise an alert). It is never logged and never returned by any route.
//
// The Finance device: Finance opens only from the one phone or browser the holder registered for it. The id the
// app sends in X-Device-Id is kept as a SHA-256 fingerprint in Finance's own table (fin_devices), a different slot
// from the check-in phone, so the Admin resetting a check-in phone changes nothing here. A different device is
// refused until the holder enters the seat code, which moves the registration to the new device and raises an alert.

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	crypt "github.com/ksf-service/utils/encryption"
	"gorm.io/gorm"
)

const (
	SeatCodeMin     = 6
	SeatCodeMax     = 12
	SeatCodeTries   = 5
	SeatCodeLockMin = 15

	UpdateAppMessage       = "Update your app to use Finance."
	NeedsSeatCodeMessage   = "Choose your seat code first."
	WrongDeviceMessage     = "This is not your registered Finance phone. Enter your seat code to use this phone."
	SeatCodeRuleMessage    = "Use 6 to 12 characters for your seat code."
	SeatCodeChoosePrompt   = "Choose your seat code. You will need it to approve seat changes and to use Finance on a new phone. Nobody else can see it."
	SeatCodeAlreadyMessage = "You already have a seat code. Use Change my seat code."
)

// Machine reasons sent with a refused Finance request, so the app can open the right screen.
const (
	ReasonUpdateApp     = "update_app"
	ReasonNeedsSeatCode = "needs_seat_code"
	ReasonWrongDevice   = "wrong_device"
)

func validSeatCode(code string) error {
	n := utf8.RuneCountInString(code)
	if n < SeatCodeMin || n > SeatCodeMax || strings.TrimSpace(code) != code {
		return refuse(SeatCodeRuleMessage)
	}
	return nil
}

func hashDevice(id string) string {
	sum := sha256.Sum256([]byte(id))
	return hex.EncodeToString(sum[:])
}

func cleanDeviceID(id string) string {
	id = strings.TrimSpace(id)
	if len(id) > 200 {
		id = id[:200]
	}
	return id
}

func seatCodeRow(db *gorm.DB, userID uint) (model.SeatCode, bool) {
	var rows []model.SeatCode
	db.Where("user_id = ?", userID).Limit(1).Find(&rows)
	if len(rows) == 0 {
		return model.SeatCode{}, false
	}
	return rows[0], true
}

func deviceRow(db *gorm.DB, userID uint) (model.Device, bool) {
	var rows []model.Device
	db.Where("user_id = ?", userID).Limit(1).Find(&rows)
	if len(rows) == 0 {
		return model.Device{}, false
	}
	return rows[0], true
}

// DeviceVerdict decides whether a Finance request may go ahead from this device. The order matters: an app that
// sends no device id is told to update first; a holder with no seat code must choose one; then the device must be
// the registered one. The sentence is plain and ready to show.
func DeviceVerdict(user userModel.Users, deviceID string) (ok bool, reason string, message string) {
	deviceID = cleanDeviceID(deviceID)
	if deviceID == "" {
		return false, ReasonUpdateApp, UpdateAppMessage
	}
	db := dbh()
	if _, has := seatCodeRow(db, user.ID); !has {
		return false, ReasonNeedsSeatCode, NeedsSeatCodeMessage
	}
	dev, has := deviceRow(db, user.ID)
	if !has || dev.DeviceHash != hashDevice(deviceID) {
		return false, ReasonWrongDevice, WrongDeviceMessage
	}
	return true, "", ""
}

// DeviceAllowed is the Assistant's version: a request that did not come through a real route (a test, the
// scheduler) is not judged; a real one must pass DeviceVerdict.
func DeviceAllowed(actor userModel.Users) bool {
	if !actor.DeviceChecked {
		return true
	}
	ok, _, _ := DeviceVerdict(actor, actor.DeviceID)
	return ok
}

// DeviceMessage is the plain sentence the Assistant gives a holder on a phone Finance does not accept.
func DeviceMessage(actor userModel.Users) string {
	_, _, msg := DeviceVerdict(actor, actor.DeviceID)
	if msg == "" {
		return ""
	}
	return msg + " Open Finance, then Seat, to fix it. I cannot take your seat code here."
}

// ---------------------------------------------------------------- checking a seat code

// verifySeatCode checks the code the holder typed. It counts wrong tries (kept even though the caller then stops),
// locks the seat for 15 minutes after five in a row and raises the alert. It runs on its own, outside the caller's
// transaction, so a wrong try is never rolled back.
func verifySeatCode(actor userModel.Users, code string) error {
	db := dbh()
	row, has := seatCodeRow(db, actor.ID)
	if !has {
		return refuse(NeedsSeatCodeMessage)
	}
	t := now()
	if row.LockedUntil != nil && row.LockedUntil.After(t) {
		mins := int(row.LockedUntil.Sub(t).Minutes()) + 1
		return refuse(fmt.Sprintf("Too many wrong tries. Try again in %d %s.", mins, plural(mins, "minute", "minutes")))
	}
	if code != "" && crypt.CheckTextHash(code, row.Hash) {
		if row.FailedCount > 0 || row.LockedUntil != nil {
			db.Model(&model.SeatCode{}).Where("id = ?", row.ID).Updates(map[string]interface{}{"failed_count": 0, "locked_until": nil})
		}
		return nil
	}
	// A wrong try. The counter goes up in one statement so two simultaneous wrong tries are both counted.
	db.Model(&model.SeatCode{}).Where("id = ?", row.ID).Updates(map[string]interface{}{
		"failed_count": gorm.Expr("failed_count + 1"), "last_failed_at": t})
	row, _ = seatCodeRow(db, actor.ID)
	if row.FailedCount >= SeatCodeTries {
		until := t.Add(SeatCodeLockMin * time.Minute)
		db.Model(&model.SeatCode{}).Where("id = ?", row.ID).Updates(map[string]interface{}{"failed_count": 0, "locked_until": until})
		seatAlert(db, actor.ID, personName(actor), alertSpec{Action: "seat_code_locked", Subject: "a seat code was locked after wrong tries",
			Text: fmt.Sprintf("The seat code of %s was typed wrong %d times in a row. The seat is locked for %d minutes.", personName(actor), SeatCodeTries, SeatCodeLockMin)})
		return refuse(fmt.Sprintf("Too many wrong tries. This seat is locked for %d minutes.", SeatCodeLockMin))
	}
	left := SeatCodeTries - row.FailedCount
	return refuse(fmt.Sprintf("That is not your seat code. %d %s left.", left, plural(left, "try", "tries")))
}

// ---------------------------------------------------------------- setting and changing the code

// SeatReady says what the apps need at the start: the holder's code, device and lock state.
type SeatReady struct {
	HasSeatCode      bool   `json:"has_seat_code"`
	DeviceRegistered bool   `json:"device_registered"`
	ThisDeviceOK     bool   `json:"this_device_ok"`
	Ready            bool   `json:"ready"` // Finance will open from this device
	Reason           string `json:"reason,omitempty"`
	Message          string `json:"message,omitempty"`
	Locked           bool   `json:"locked"`
	LockedMinutes    int    `json:"locked_minutes,omitempty"`
}

func seatReady(actor userModel.Users, deviceID string) SeatReady {
	db := dbh()
	r := SeatReady{}
	row, has := seatCodeRow(db, actor.ID)
	r.HasSeatCode = has
	_, r.DeviceRegistered = deviceRow(db, actor.ID)
	if has && row.LockedUntil != nil && row.LockedUntil.After(now()) {
		r.Locked = true
		r.LockedMinutes = int(row.LockedUntil.Sub(now()).Minutes()) + 1
	}
	ok, reason, msg := DeviceVerdict(actor, deviceID)
	r.ThisDeviceOK, r.Ready, r.Reason, r.Message = ok, ok, reason, msg
	return r
}

// SetSeatCode is the first-time choice. It also registers the phone or browser it was done on as the holder's
// Finance device.
func SetSeatCode(actor userModel.Users, code, deviceID string) (SeatReady, error) {
	if err := requireFinance(actor); err != nil {
		return SeatReady{}, err
	}
	deviceID = cleanDeviceID(deviceID)
	if deviceID == "" {
		return SeatReady{}, refuse(UpdateAppMessage)
	}
	if err := validSeatCode(code); err != nil {
		return SeatReady{}, err
	}
	hash, err := crypt.HashPassword(code)
	if err != nil {
		return SeatReady{}, refuse("Could not secure the seat code. Try another one.")
	}
	db := dbh()
	var holders []holderRow
	err = finTx(db, func(tx *gorm.DB) error {
		if _, has := seatCodeRow(tx, actor.ID); has {
			return refuse(SeatCodeAlreadyMessage)
		}
		t := now()
		if err := tx.Create(&model.SeatCode{UserID: actor.ID, Hash: hash, SetAt: t, UpdatedAt: t}).Error; err != nil {
			return refuse(SeatCodeAlreadyMessage) // a double tap: the first one won
		}
		if _, has := deviceRow(tx, actor.ID); !has {
			if err := tx.Create(&model.Device{UserID: actor.ID, DeviceHash: hashDevice(deviceID), RegisteredAt: t, UpdatedAt: t}).Error; err != nil {
				return err
			}
		}
		audit(tx, actor, "seat_code_set", personName(actor)+" chose a seat code and registered this phone for Finance.")
		holders = financeHolders(tx)
		return nil
	})
	if err != nil {
		return SeatReady{}, err
	}
	announce(db, holders, alertSpec{Text: personName(actor) + " chose a seat code and registered a phone for Finance.", Skip: actor.ID})
	return seatReady(actor, deviceID), nil
}

// ChangeSeatCode replaces the code; the old one is needed.
func ChangeSeatCode(actor userModel.Users, oldCode, newCode string) error {
	if err := requireFinance(actor); err != nil {
		return err
	}
	if err := verifySeatCode(actor, oldCode); err != nil {
		return err
	}
	if err := validSeatCode(newCode); err != nil {
		return err
	}
	if oldCode == newCode {
		return refuse("Choose a different seat code from the old one.")
	}
	hash, err := crypt.HashPassword(newCode)
	if err != nil {
		return refuse("Could not secure the seat code. Try another one.")
	}
	db := dbh()
	var holders []holderRow
	err = finTx(db, func(tx *gorm.DB) error {
		if err := tx.Model(&model.SeatCode{}).Where("user_id = ?", actor.ID).Updates(map[string]interface{}{"hash": hash, "updated_at": now(), "failed_count": 0}).Error; err != nil {
			return err
		}
		audit(tx, actor, "seat_code_changed", personName(actor)+" changed their seat code.")
		holders = financeHolders(tx)
		return nil
	})
	if err != nil {
		return err
	}
	announce(db, holders, alertSpec{Text: personName(actor) + " changed their seat code.", Skip: actor.ID})
	return nil
}

// RegisterDevice moves the holder's Finance registration to this phone or browser. The seat code is required.
func RegisterDevice(actor userModel.Users, code, deviceID string) (SeatReady, error) {
	if err := requireFinance(actor); err != nil {
		return SeatReady{}, err
	}
	deviceID = cleanDeviceID(deviceID)
	if deviceID == "" {
		return SeatReady{}, refuse(UpdateAppMessage)
	}
	if err := verifySeatCode(actor, code); err != nil {
		return SeatReady{}, err
	}
	db := dbh()
	if dev, has := deviceRow(db, actor.ID); has && dev.DeviceHash == hashDevice(deviceID) {
		return seatReady(actor, deviceID), nil // already this one
	}
	var holders []holderRow
	err := finTx(db, func(tx *gorm.DB) error {
		t := now()
		if dev, has := deviceRow(tx, actor.ID); has {
			if err := tx.Model(&model.Device{}).Where("id = ?", dev.ID).Updates(map[string]interface{}{"device_hash": hashDevice(deviceID), "registered_at": t, "updated_at": t}).Error; err != nil {
				return err
			}
		} else if err := tx.Create(&model.Device{UserID: actor.ID, DeviceHash: hashDevice(deviceID), RegisteredAt: t, UpdatedAt: t}).Error; err != nil {
			return err
		}
		audit(tx, actor, "seat_device_registered", personName(actor)+" registered a new phone for Finance with their seat code.")
		holders = financeHolders(tx)
		return nil
	})
	if err != nil {
		return SeatReady{}, err
	}
	announce(db, holders, alertSpec{Subject: "a holder moved Finance to a new phone",
		Text: personName(actor) + " registered a new phone for Finance, using their seat code."})
	return seatReady(actor, deviceID), nil
}
