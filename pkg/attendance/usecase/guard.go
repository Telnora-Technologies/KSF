package usecase

import (
	"errors"
	"fmt"

	"github.com/ksf-service/pkg/attendance/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/geo"
	"gorm.io/gorm"
)

// Check-in rule (owner decision 2026-10-15): a check-in or check-out is refused unless the person is
// inside the venue circle. Besides the position itself only two things are looked at: a fake-location flag
// and a GPS signal that is too weak to trust. There is no fingerprint, no phone PIN and no registered phone:
// any device or unlock details an older app still sends are ignored. Admin and M&E are exempt from all of
// it: they oversee, they do not stand a post. An operation with NO venue pin cannot be checked in to by a
// member at all ("Ask your Admin to set the venue."); people who are on no running operation (Finance,
// Secretary, Inventory ...) are not held to a venue, as before.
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

// guardCheck applies the location rule. kind is "in" or "out". It returns nil when the check may go
// ahead, otherwise the (already logged) refusal. Device and unlock fields in req are ignored.
func guardCheck(db *gorm.DB, actor userModel.Users, opID uint, kind string, req model.CheckRequest) error {
	if seesEveryone(actor) {
		return nil
	}
	if req.MockLocation {
		return refuse(db, actor, opID, kind, model.ReasonMockLocation,
			"Your phone says the location is fake. Turn off any fake-location app and try again.", nil, req.AccuracyM)
	}
	return guardVenue(db, actor, opID, kind, req)
}

// guardVenue is the position rule: inside the venue circle. The attempt is logged for the Admin when refused.
func guardVenue(db *gorm.DB, actor userModel.Users, opID uint, kind string, req model.CheckRequest) error {
	acc := req.AccuracyM
	lat, lng, radius, ok := venuePin(db, opID)
	if opID != 0 && !ok {
		// An operation without a venue pin: there is nothing to measure against, so the check is refused
		// (and logged, so the Admin's Problems page can warn about the missing pin).
		return refuse(db, actor, opID, kind, model.ReasonNoVenue,
			"This operation has no venue set. Ask your Admin to set the venue.", nil, acc)
	}
	// Inside the venue circle. A person on no operation (opID 0) has no venue to be inside.
	if ok {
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
