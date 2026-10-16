package model

// The protected Finance seat (owner decision 2026-10-16). The Finance module owns every rule about
// who may hold the seat, but the Admin's account code (roles, suspend, delete, password reset) lives in the users
// module, which must not import Finance. So Finance registers these hooks when the server starts, and the users
// code only ever calls the small functions below. Every one is safe to call when nothing is registered (tests and
// a server without Finance): it then does nothing.

// SeatEvent kinds sent to the hook. They carry only who and what, never money.
const (
	SeatEventRefusedRemove  = "admin_refused_remove"  // the Admin tried to take the Finance role from a holder
	SeatEventRefusedGrant   = "admin_refused_grant"   // the Admin tried to give the Finance role without approval
	SeatEventRefusedBoth    = "admin_refused_both"    // the Admin tried to make one person Admin and Finance
	SeatEventRefusedDisable = "admin_refused_disable" // the Admin tried to suspend or switch off a holder
	SeatEventRefusedDelete  = "admin_refused_delete"  // the Admin tried to delete a holder
	SeatEventPasswordReset  = "password_reset"        // the Admin reset a holder's password
	SeatEventPasswordChange = "password_changed"      // a holder's password was changed
	SeatEventBootstrap      = "bootstrap_grant"       // the first holder was seated directly by the Admin
)

// FinanceSeatHooks is what Finance plugs in.
type FinanceSeatHooks struct {
	// Event is told about anything that touches a protected seat.
	Event func(kind string, actor Users, target Users, detail string)
	// Propose records an Admin's proposal to add (add=true) or remove (add=false) a holder and returns the plain
	// sentence to show the Admin.
	Propose func(actor Users, targetID uint, add bool, reason string) (string, error)
	// CheckDevice decides whether a Finance request may go ahead from this device. ok=false comes with a short
	// machine reason (update_app, needs_seat_code, wrong_device) and the plain sentence to show.
	CheckDevice func(user Users, deviceID string) (ok bool, reason string, message string)
}

// SeatHooks is set once at start-up by the Finance module.
var SeatHooks FinanceSeatHooks

// SeatEvent tells Finance about something (no-op when Finance is not registered).
func SeatEvent(kind string, actor Users, target Users, detail string) {
	if SeatHooks.Event != nil {
		SeatHooks.Event(kind, actor, target, detail)
	}
}

// FinanceDeviceHeader is the request header the website and the phone send on Finance calls: the id of this
// phone or browser for Finance (a different id from the check-in one). The server keeps only a fingerprint.
const FinanceDeviceHeader = "X-Device-Id"
