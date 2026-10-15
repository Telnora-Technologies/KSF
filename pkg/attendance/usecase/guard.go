package usecase

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/attendance/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/geo"
	"gorm.io/gorm"
)

// Secure check-in. A check-in or check-out is refused unless the person is inside the venue and
// is using their own registered phone and proved it is them (fingerprint, or the phone's PIN on a
// phone that cannot do fingerprints). Admin and M&E are exempt: they oversee, they do not stand a post.
const (
	// The phone's own accuracy is allowed on top of the venue radius, but never more than this.
	maxAccuracyAllowanceM = 50.0
	// A position less precise than this is not trusted at all.
	worstAccuracyM = 100.0
)

// refuse logs the attempt and returns the sentence the person sees.
func refuse(db *gorm.DB, actor userModel.Users, opID uint, kind, reason, msg string, dist, acc *float64) error {
	_ = db.Create(&model.CheckAttempt{UserId: actor.ID, OperationId: opID, Kind: kind, Reason: reason, Message: msg, DistanceM: dist, AccuracyM: acc}).Error
	return errors.New(msg)
}

// guardCheck applies the secure check-in rules. kind is "in" or "out". It returns nil when the
// check may go ahead, otherwise the (already logged) refusal. It also registers the phone the
// first time a person is seen on a secure check-in.
func guardCheck(db *gorm.DB, actor userModel.Users, opID uint, kind string, req model.CheckRequest) (string, error) {
	if seesEveryone(actor) {
		return "", nil
	}
	acc := req.AccuracyM

	if req.MockLocation {
		return "", refuse(db, actor, opID, kind, model.ReasonMockLocation,
			"Your phone says the location is fake. Turn off any fake-location app and try again.", nil, acc)
	}

	// Where first: someone far from the venue hears so before any fingerprint or phone check.
	if err := guardVenue(db, actor, opID, kind, req); err != nil {
		return "", err
	}

	// Which phone, and is it them: only newer app versions send these, older ones skip this part.
	device := strings.TrimSpace(req.DeviceId)
	if len(device) > 64 {
		device = device[:64]
	}
	// Once everyone has updated, the owner sets REQUIRE_SECURE_CHECKIN=true on the server so a check-in
	// that leaves out the phone details (an old app, or someone trying to skip the checks) is refused.
	if device == "" && os.Getenv("REQUIRE_SECURE_CHECKIN") == "true" {
		return "", refuse(db, actor, opID, kind, model.ReasonNoUnlock,
			"Please update the KSF app (or use the latest website) to check in.", nil, acc)
	}
	if device != "" {
		if req.UnlockMethod != "biometric" && req.UnlockMethod != "pin" {
			return "", refuse(db, actor, opID, kind, model.ReasonNoUnlock,
				"We could not confirm it is you. Use your fingerprint or phone PIN when asked. If your phone has no lock, set a fingerprint or PIN in your phone's settings first.", nil, acc)
		}
		var dev model.UserDevice
		err := db.Where("user_id = ?", actor.ID).First(&dev).Error
		switch {
		case errors.Is(err, gorm.ErrRecordNotFound):
			if cerr := db.Create(&model.UserDevice{UserId: actor.ID, DeviceId: device, RegisteredAt: time.Now()}).Error; cerr != nil {
				// A double tap can register twice; whichever came first wins, so look again.
				if rerr := db.Where("user_id = ?", actor.ID).First(&dev).Error; rerr != nil {
					return "", exception.HandleDBError(cerr)
				}
				if dev.DeviceId != device {
					return "", refuse(db, actor, opID, kind, model.ReasonWrongPhone, wrongPhoneMsg, nil, acc)
				}
			}
		case err != nil:
			return "", exception.HandleDBError(err)
		case dev.DeviceId != device:
			return "", refuse(db, actor, opID, kind, model.ReasonWrongPhone, wrongPhoneMsg, nil, acc)
		}
	}

	return device, nil
}

// guardVenue is the position rule: inside the venue circle. It is checked BEFORE the fingerprint and phone rules, so a
// person who is far away is told so at once and the attempt is still logged for the Admin.
func guardVenue(db *gorm.DB, actor userModel.Users, opID uint, kind string, req model.CheckRequest) error {
	acc := req.AccuracyM
	// Where: inside the venue circle. Every operation has a pin; if one somehow has none there is
	// nothing to measure against, so the position rule is skipped rather than locking people out.
	if lat, lng, radius, ok := venuePin(db, opID); ok {
		if acc != nil && *acc > worstAccuracyM {
			return refuse(db, actor, opID, kind, model.ReasonWeakSignal,
				"Your phone's GPS signal is too weak to confirm where you are. Move to open sky and try again.", nil, acc)
		}
		allowance := 0.0
		if acc != nil && *acc > 0 {
			allowance = *acc
			if allowance > maxAccuracyAllowanceM {
				allowance = maxAccuracyAllowanceM
			}
		}
		meters := geo.HaversineMeters(lat, lng, req.Latitude, req.Longitude)
		if meters > radius+allowance {
			rounded := float64(int(meters + 0.5))
			return refuse(db, actor, opID, kind, model.ReasonOutside,
				fmt.Sprintf("You are %s from the venue. You must be within %d m of it to check %s. Go to the venue and try again.", farText(rounded), int(radius), kindWord(kind)),
				&rounded, acc)
		}
	}
	return nil
}

const wrongPhoneMsg = "This is not the phone you registered. Check in with your own phone. If you have a new phone, ask the Admin to reset your phone."

func kindWord(kind string) string {
	if kind == "out" {
		return "out"
	}
	return "in"
}

func farText(m float64) string {
	if m >= 1000 {
		return fmt.Sprintf("%.1f km", m/1000)
	}
	return fmt.Sprintf("%d m", int(m))
}

// venuePin is the operation's venue circle: centre and radius in metres. ok is false when the
// operation has no pin (or there is no operation).
func venuePin(db *gorm.DB, operationID uint) (lat, lng, radius float64, ok bool) {
	if operationID == 0 {
		return 0, 0, 0, false
	}
	var pin struct {
		VenueLatitude  *float64
		VenueLongitude *float64
		VenueRadiusM   *uint
	}
	if err := db.Table("operations").Select("venue_latitude, venue_longitude, venue_radius_m").
		Where("id = ?", operationID).Scan(&pin).Error; err != nil || pin.VenueLatitude == nil || pin.VenueLongitude == nil {
		return 0, 0, 0, false
	}
	radius = float64(operationsModel.DefaultVenueRadiusM)
	if pin.VenueRadiusM != nil {
		radius = float64(*pin.VenueRadiusM)
	}
	return *pin.VenueLatitude, *pin.VenueLongitude, radius, true
}

var (
	errOnlyAdminResets = errors.New("only the Admin can reset a person's phone")
	// ErrPersonNotFound: no such person, or the account is not active.
	ErrPersonNotFound = errors.New("that person was not found")
)

// IsNotAdmin / IsNotFound let the API pick 403 / 404 without comparing text.
func IsNotAdmin(err error) bool { return errors.Is(err, errOnlyAdminResets) }
func IsNotFound(err error) bool { return errors.Is(err, ErrPersonNotFound) }

// DeviceStatus is what the Admin sees about a person's check-in phone. It never holds the phone's
// id (that is the secret the check-in compares against) or anything biometric. Only the date the
// phone was registered is stored; the app and browser share this one slot.
type DeviceStatus struct {
	UserID       uint       `json:"user_id"`
	Name         string     `json:"name"`
	Registered   bool       `json:"registered"`
	RegisteredAt *time.Time `json:"registered_at,omitempty"`
}

// GetDeviceStatus tells the Admin whether a person has a registered check-in phone and since when.
func GetDeviceStatus(actor userModel.Users, userID uint) (*DeviceStatus, error) {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil, errOnlyAdminResets
	}
	db := database.GetDB()
	var u userModel.Users
	if err := db.First(&u, userID).Error; err != nil || u.Status != userModel.USER_STATUS_ACTIVE {
		return nil, ErrPersonNotFound
	}
	out := &DeviceStatus{UserID: u.ID, Name: strings.TrimSpace(u.Firstname + " " + u.Lastname)}
	var d model.UserDevice
	if err := db.Where("user_id = ?", userID).Limit(1).Find(&d).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if d.ID != 0 {
		out.Registered = true
		t := d.RegisteredAt
		out.RegisteredAt = &t
	}
	return out, nil
}

// ResetDevice lets the Admin clear a person's registered phone (new or lost phone); their next
// secure check-in registers the phone they use then.
func ResetDevice(actor userModel.Users, userID uint) error {
	_, err := ResetDeviceWithMessage(actor, userID)
	return err
}

// ResetDeviceWithMessage is ResetDevice that also says in plain words what happened. When the
// person had no registered phone nothing is changed or recorded, and the message says so.
func ResetDeviceWithMessage(actor userModel.Users, userID uint) (string, error) {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return "", errOnlyAdminResets
	}
	db := database.GetDB()
	var u userModel.Users
	if err := db.First(&u, userID).Error; err != nil {
		return "", ErrPersonNotFound
	}
	res := db.Where("user_id = ?", userID).Delete(&model.UserDevice{})
	if res.Error != nil {
		return "", exception.HandleDBError(res.Error)
	}
	if res.RowsAffected == 0 {
		return u.Firstname + " has no registered phone, nothing to reset.", nil
	}
	userrepo.UpdateAuditLogAbout(actor, userID, "attendance", "admin reset the registered phone of "+u.Firstname+" "+u.Lastname)
	return "Phone reset. " + u.Firstname + " can now check in from a new phone, which becomes their only phone.", nil
}
