package usecase

// Zone status: how full each parking zone is, kept up to date by the officers on it.
//
// Every zone can take cars at the same time. When one fills up, an officer marks it full
// and the alert names the OTHER zones that still have room (or the ones the officer chose),
// so cars can be sent to several zones, not one fixed "next" zone. The alert goes to all
// traffic officers, the traffic team lead, the Gideon of every running operation and Admin
// - never M&E. Every count / full / reopen is saved in the zone's history.

import (
	"errors"
	"fmt"
	"log"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

const (
	zoneEventCount  = "count"
	zoneEventFull   = "full"
	zoneEventReopen = "reopen"
)

// authorizeZoneReporting: who may update a zone's count and mark it full or reopened - Admin,
// the Traffic Team Lead, or an officer currently assigned to THAT zone.
func authorizeZoneReporting(db *gorm.DB, actor userModel.Users, zoneID uint) error {
	if authorizeZoneManagement(actor) == nil {
		return nil
	}
	var assigned int64
	if err := db.Model(&tcModel.ZoneOfficerAssignment{}).
		Where("zone_id = ? AND officer_id = ? AND is_active = ?", zoneID, actor.ID, true).
		Count(&assigned).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if assigned == 0 {
		return errors.New("only the officers on this zone, the Traffic Team Lead or Admin can update it")
	}
	return nil
}

func spacesLeft(z tcModel.ParkingZone) int {
	if z.Capacity <= 0 {
		return -1
	}
	if left := z.Capacity - z.Occupied; left > 0 {
		return left
	}
	return 0
}

// routesFor lists the zones cars can be sent to from a full zone: the ones the officer named,
// or - when none were named - every other zone that is open, not full and has room.
func routesFor(db *gorm.DB, zone tcModel.ParkingZone) []tcModel.ZoneRoute {
	var others []tcModel.ParkingZone
	if err := db.Where("id <> ?", zone.ID).Order("name ASC").Find(&others).Error; err != nil {
		return []tcModel.ZoneRoute{}
	}
	chosen := map[uint]bool{}
	for _, part := range strings.Split(zone.RouteTo, ",") {
		if n, err := strconv.ParseUint(strings.TrimSpace(part), 10, 32); err == nil {
			chosen[uint(n)] = true
		}
	}
	out := []tcModel.ZoneRoute{}
	for _, o := range others {
		if len(chosen) > 0 && !chosen[o.ID] {
			continue
		}
		if len(chosen) == 0 && (!o.IsOpen || o.IsFull || spacesLeft(o) == 0) {
			continue
		}
		out = append(out, tcModel.ZoneRoute{ID: o.ID, Name: o.Name, SpacesLeft: spacesLeft(o)})
	}
	return out
}

func routeText(routes []tcModel.ZoneRoute) string {
	if len(routes) == 0 {
		return "No other zone has room right now."
	}
	parts := make([]string, 0, len(routes))
	for _, r := range routes {
		if r.SpacesLeft < 0 {
			parts = append(parts, r.Name)
		} else {
			parts = append(parts, fmt.Sprintf("%s (%d left)", r.Name, r.SpacesLeft))
		}
	}
	return "Route cars to: " + strings.Join(parts, ", ") + "."
}

// withOver fills OverBy: the cars parked beyond the capacity the lead set (0 when within it).
func withOver(z tcModel.ParkingZone) tcModel.ParkingZone {
	z.OverBy = 0
	if z.Capacity > 0 && z.Occupied > z.Capacity {
		z.OverBy = z.Occupied - z.Capacity
	}
	return z
}

// attachRoutes fills RouteToZones on every zone that is currently full, and OverBy on all.
func attachRoutes(db *gorm.DB, zones []tcModel.ParkingZone) []tcModel.ParkingZone {
	for i := range zones {
		if zones[i].IsFull {
			zones[i].RouteToZones = routesFor(db, zones[i])
		}
		zones[i] = withOver(zones[i])
	}
	return zones
}

// zoneLeadAndAdminRecipients: the Traffic team lead(s) of a running operation and every Admin -
// the people who decide to raise a zone's capacity or send cars elsewhere. Never the actor.
func zoneLeadAndAdminRecipients(db *gorm.DB, exclude uint) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT ur.user_id FROM user_roles ur
		JOIN roles r ON r.id = ur.role_id AND r.name = ?`, string(userModel.ROLE_ADMIN)).Scan(&ids)
	var leads []uint
	db.Raw(`SELECT DISTINCT s.user_id FROM special_role_assignments s
		JOIN operations o ON o.id = s.operation_id AND o.status = 'active'
		WHERE s.role = ? AND s.is_lead = ?`, string(userModel.ROLE_TRAFFIC_UNIT), true).Scan(&leads)
	ids = append(ids, leads...)

	seen := map[uint]bool{}
	candidates := make([]uint, 0, len(ids))
	for _, id := range ids {
		if id == 0 || id == exclude || seen[id] {
			continue
		}
		seen[id] = true
		candidates = append(candidates, id)
	}
	if len(candidates) == 0 {
		return candidates
	}
	var live []uint
	db.Table("users").Where("id IN ? AND deleted_at IS NULL", candidates).Pluck("id", &live)
	return live
}

// overCapacityText is the plain sentence used in alerts: "Zone A is over capacity: 30 cars, space for 20."
func overCapacityText(z tcModel.ParkingZone) string {
	return fmt.Sprintf("%s is over capacity: %d cars, space for %d.", z.Name, z.Occupied, z.Capacity)
}

// alertOverCapacity tells the team lead and Admin that cars are still arriving at a zone that
// is already over the capacity they set. The officers are not repeated to: the zone is already
// marked full for them.
func alertOverCapacity(db *gorm.DB, zone tcModel.ParkingZone, actor userModel.Users) {
	to := zoneLeadAndAdminRecipients(db, actor.ID)
	if len(to) == 0 {
		return
	}
	id := zone.ID
	body := overCapacityText(zone) + " Raise the capacity or send cars to another zone."
	if err := notificationsUsecase.CreateNotificationsBulk(to, notificationsModel.NotifOperationalUpdate, "Parking zone over capacity: "+zone.Name, body, "parking_zone_full", &id); err != nil {
		log.Printf("zone %d: over-capacity alert to %d people failed: %v", zone.ID, len(to), err)
	}
}

// zoneAlertRecipients: all traffic officers and team leads (permanent role or running-operation
// roster, or assigned to a zone), the Gideon of every running operation, and Admin. Not M&E.
func zoneAlertRecipients(db *gorm.DB, exclude uint) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT ur.user_id FROM user_roles ur
		JOIN roles r ON r.id = ur.role_id AND r.name IN ?`, []string{string(userModel.ROLE_TRAFFIC_UNIT), string(userModel.ROLE_ADMIN)}).Scan(&ids)
	if roster, err := specialRolesUsecase.ActiveRosterUserIdsForRole(string(userModel.ROLE_TRAFFIC_UNIT)); err == nil {
		ids = append(ids, roster...)
	}
	var assigned []uint
	db.Model(&tcModel.ZoneOfficerAssignment{}).Where("is_active = ?", true).Pluck("officer_id", &assigned)
	ids = append(ids, assigned...)
	var gideons []uint
	db.Raw(`SELECT DISTINCT gideon_id FROM operations WHERE status = 'active' AND gideon_id > 0`).Scan(&gideons)
	ids = append(ids, gideons...)

	seen := map[uint]bool{}
	candidates := make([]uint, 0, len(ids))
	for _, id := range ids {
		if id == 0 || id == exclude || seen[id] {
			continue
		}
		seen[id] = true
		candidates = append(candidates, id)
	}
	if len(candidates) == 0 {
		return candidates
	}
	var live []uint
	db.Table("users").Where("id IN ? AND deleted_at IS NULL", candidates).Pluck("id", &live)
	return live
}

func logZoneEvent(db *gorm.DB, zone tcModel.ParkingZone, event, note string, actor userModel.Users) {
	entry := tcModel.ParkingZoneLog{ZoneID: zone.ID, Event: event, Count: zone.Occupied, Capacity: zone.Capacity, Note: note, ByUserID: actor.ID}
	if err := db.Create(&entry).Error; err != nil {
		log.Printf("zone %d: saving history entry failed: %v", zone.ID, err)
	}
}

func alertZone(db *gorm.DB, zone tcModel.ParkingZone, title, body string, actor userModel.Users) {
	to := zoneAlertRecipients(db, actor.ID)
	if len(to) == 0 {
		return
	}
	id := zone.ID
	if err := notificationsUsecase.CreateNotificationsBulk(to, notificationsModel.NotifOperationalUpdate, title, body, "parking_zone_full", &id); err != nil {
		log.Printf("zone %d: alerting %d people failed: %v", zone.ID, len(to), err)
	}
}

func loadZone(db *gorm.DB, zoneID uint) (tcModel.ParkingZone, error) {
	var zone tcModel.ParkingZone
	if err := db.First(&zone, zoneID).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	return zone, nil
}

func markFull(db *gorm.DB, zone tcModel.ParkingZone, note string, routeTo []uint, actor userModel.Users) (tcModel.ParkingZone, error) {
	ids := make([]string, 0, len(routeTo))
	for _, id := range routeTo {
		if id != 0 && id != zone.ID {
			ids = append(ids, strconv.FormatUint(uint64(id), 10))
		}
	}
	now := time.Now()
	zone.IsFull, zone.FullNote, zone.FullAt, zone.RouteTo = true, strings.TrimSpace(note), &now, strings.Join(ids, ",")
	if err := db.Save(&zone).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	logZoneEvent(db, zone, zoneEventFull, zone.FullNote, actor)

	routes := routesFor(db, zone)
	title := "Parking zone full: " + zone.Name
	body := fmt.Sprintf("%s is full (%d cars).", zone.Name, zone.Occupied)
	if zone.Capacity > 0 && zone.Occupied > zone.Capacity {
		title = "Parking zone over capacity: " + zone.Name
		body = overCapacityText(zone)
	}
	if zone.FullNote != "" {
		body += " " + zone.FullNote
	}
	body += " " + routeText(routes)
	alertZone(db, zone, title, body, actor)
	zone.RouteToZones = routes
	return withOver(zone), nil
}

// UpdateZoneCount sets how many cars are parked in a zone right now. When the count reaches
// the zone's capacity the zone is marked full automatically (and the alert goes out).
func UpdateZoneCount(zoneID uint, req tcModel.ZoneCountRequest, actor userModel.Users) (tcModel.ParkingZone, error) {
	if err := req.Validate(); err != nil {
		return tcModel.ParkingZone{}, err
	}
	db := database.GetDB()
	if err := authorizeZoneReporting(db, actor, zoneID); err != nil {
		return tcModel.ParkingZone{}, err
	}
	zone, err := loadZone(db, zoneID)
	if err != nil {
		return tcModel.ParkingZone{}, err
	}
	// An officer may record MORE cars than the capacity the lead set: the real number is what
	// matters. The capacity itself is never changed here; the lead and Admin are told instead.
	before := zone.Occupied
	zone.Occupied = req.Count
	if err := db.Model(&zone).UpdateColumn("occupied", req.Count).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	logZoneEvent(db, zone, zoneEventCount, strings.TrimSpace(req.Note), actor)

	over := zone.Capacity > 0 && zone.Occupied > zone.Capacity
	if zone.Capacity > 0 && zone.Occupied >= zone.Capacity && !zone.IsFull {
		note := strings.TrimSpace(req.Note)
		if note == "" {
			note = "Reached capacity."
			if over {
				note = "Over capacity."
			}
		}
		return markFull(db, zone, note, nil, actor)
	}
	// Already full and still filling: tell the lead and Admin each time the count goes up.
	if over && zone.IsFull && zone.Occupied > before {
		alertOverCapacity(db, zone, actor)
	}
	if zone.IsFull {
		zone.RouteToZones = routesFor(db, zone)
	}
	return withOver(zone), nil
}

// MarkZoneFull marks a zone full by hand (for example when it is full before it reaches its
// stated capacity), optionally naming the zones to send cars to.
func MarkZoneFull(zoneID uint, req tcModel.ZoneFullRequest, actor userModel.Users) (tcModel.ParkingZone, error) {
	if err := req.Validate(); err != nil {
		return tcModel.ParkingZone{}, err
	}
	db := database.GetDB()
	if err := authorizeZoneReporting(db, actor, zoneID); err != nil {
		return tcModel.ParkingZone{}, err
	}
	zone, err := loadZone(db, zoneID)
	if err != nil {
		return tcModel.ParkingZone{}, err
	}
	return markFull(db, zone, req.Note, req.RouteTo, actor)
}

// ReopenZone says a full zone has room again, and tells the same people.
func ReopenZone(zoneID uint, req tcModel.ZoneReopenRequest, actor userModel.Users) (tcModel.ParkingZone, error) {
	if err := req.Validate(); err != nil {
		return tcModel.ParkingZone{}, err
	}
	db := database.GetDB()
	if err := authorizeZoneReporting(db, actor, zoneID); err != nil {
		return tcModel.ParkingZone{}, err
	}
	zone, err := loadZone(db, zoneID)
	if err != nil {
		return tcModel.ParkingZone{}, err
	}
	// A zone cannot be reopened while it still sits at capacity: the officer says how many
	// cars are parked now (or updates the count first).
	newCount := zone.Occupied
	if req.Count != nil {
		newCount = *req.Count
		if zone.Capacity > 0 && newCount > zone.Capacity {
			return tcModel.ParkingZone{}, fmt.Errorf("that is more than this zone holds (%d)", zone.Capacity)
		}
	}
	if zone.Capacity > 0 && newCount >= zone.Capacity {
		return tcModel.ParkingZone{}, fmt.Errorf("this zone is still at capacity (%d). Update the cars parked now before reopening it", zone.Capacity)
	}
	note := strings.TrimSpace(req.Note)
	if req.Count != nil && newCount != zone.Occupied {
		zone.Occupied = newCount
		if err := db.Model(&zone).UpdateColumn("occupied", newCount).Error; err != nil {
			return tcModel.ParkingZone{}, exception.HandleDBError(err)
		}
		logZoneEvent(db, zone, zoneEventCount, "", actor)
	}
	zone.IsFull, zone.FullNote, zone.FullAt, zone.RouteTo = false, "", nil, ""
	if err := db.Save(&zone).Error; err != nil {
		return tcModel.ParkingZone{}, exception.HandleDBError(err)
	}
	logZoneEvent(db, zone, zoneEventReopen, note, actor)
	body := fmt.Sprintf("%s has space again (%d cars parked).", zone.Name, zone.Occupied)
	if note != "" {
		body += " " + note
	}
	alertZone(db, zone, "Parking zone open again: "+zone.Name, body, actor)
	return zone, nil
}

// GetZoneHistory lists a zone's saved updates, newest first (the last 200).
func GetZoneHistory(zoneID uint) ([]tcModel.ParkingZoneLog, error) {
	var rows []tcModel.ParkingZoneLog
	if err := database.GetDB().Preload("ByUser").
		Where("zone_id = ?", zoneID).
		Order("created_at DESC, id DESC").
		Limit(200).
		Find(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].CreatedAt.After(rows[j].CreatedAt) })
	return rows, nil
}
