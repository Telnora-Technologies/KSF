package usecase

import (
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

// risingZoneMinIncidents/risingZoneMultiplier define a "rising hotspot": a
// zone needs at least this many incidents in the trailing week to be worth
// flagging at all, AND at least double its prior week's count — a small
// absolute bump (e.g. 1 -> 2) isn't a meaningful trend, just noise.
const (
	risingZoneMinIncidents = 3
	risingZoneMultiplier   = 2.0
	repeatSubjectWindow    = 30 * 24 * time.Hour
	repeatSubjectMinCount  = 3
)

// ZoneTrend flags a location whose incident count is climbing week over
// week, not just a snapshot total (which is all the existing Analytics
// zone-frequency chart shows).
type ZoneTrend struct {
	Region        string `json:"region"`
	CurrentWeek   int    `json:"current_week_count"`
	PreviousWeek  int    `json:"previous_week_count"`
	IncidentCount int    `json:"total_last_14_days"`
}

// RepeatSubject flags a person or vehicle that keeps showing up across
// separate incidents within the trailing window — a pattern a human
// reviewer would otherwise have to notice by memory alone.
type RepeatSubject struct {
	SubjectType string `json:"subject_type"` // "person" or "vehicle"
	Subject     string `json:"subject"`      // suspect name or plate number
	Count       int    `json:"count"`
	IncidentIDs []int  `json:"incident_ids"`
}

// RecurringRiskReport is the combined view M&E/Admin use to see patterns
// that a single incident, or a plain totals snapshot, can't reveal on its
// own — deliberately a read-only report, not something that changes any
// other record (see GetRecurringRiskPatterns doc comment for why).
type RecurringRiskReport struct {
	RisingZones    []ZoneTrend     `json:"rising_zones"`
	RepeatSubjects []RepeatSubject `json:"repeat_subjects"`
}

// GetRecurringRiskPatterns computes recurring-risk signals from real
// incident history — the capability that was completely missing before:
// nothing else in this codebase looks backward across time to flag "this
// keeps happening." Two independent signals:
//
//  1. Rising zones: a location whose incident count this week is at least
//     risingZoneMultiplier times last week's, with a minimum floor so a
//     1-incident zone doesn't get flagged for going to 2.
//  2. Repeat subjects: the same named person or vehicle plate appearing
//     across repeatSubjectMinCount+ separate incidents in the trailing
//     repeatSubjectWindow.
//
// Deliberately read-only and human-facing only — it does NOT auto-create
// Blacklist entries or fire alerts on its own. Auto-blacklisting a real
// person from an algorithm with no review is a real harm risk (false
// positives, no appeal), so a repeat subject is only ever a suggestion for
// a human to review, never an automatic action.
func GetRecurringRiskPatterns(actor userModel.Users) (RecurringRiskReport, error) {
	db := database.GetDB()
	now := time.Now()

	report := RecurringRiskReport{
		RisingZones:    []ZoneTrend{},
		RepeatSubjects: []RepeatSubject{},
	}

	// Both signals below only need creator-independent fields going back at
	// most repeatSubjectWindow (30 days), which comfortably covers the
	// 14-day rising-zone window too. Fetching that range once and slicing it
	// in memory avoids scanning the incidents table twice on every call.
	var windowIncidents []model.Incident
	windowStart := now.Add(-repeatSubjectWindow)
	// Select only the columns this computation actually reads — Description,
	// MediaURLs, and the rest of Incident's free-text fields would otherwise
	// be pulled across the wire for every incident in the window on every
	// call, which the doc comment above already calls out as expensive.
	q := db
	if actor.IsMonitoringOnly() { // no transport data for an M&E-only account
		q = withoutTransportReports(q)
	}
	if err := q.Select("id", "created_at", "incident_location_id", "suspect_id", "suspect_name", "other_suspect_id", "vehicle_plate").
		Preload("IncidentLocation", func(db *gorm.DB) *gorm.DB {
			return db.Select("id", "region")
		}).
		Where("created_at >= ?", windowStart).
		Find(&windowIncidents).Error; err != nil {
		return report, exception.HandleDBError(err)
	}

	// ---- Rising zones: trailing 14 days, split into two 7-day buckets ----
	fourteenDaysAgo := now.Add(-14 * 24 * time.Hour)
	sevenDaysAgo := now.Add(-7 * 24 * time.Hour)
	type zoneCounts struct {
		current, previous, total int
	}
	byZone := map[string]*zoneCounts{}
	for _, inc := range windowIncidents {
		if inc.CreatedAt.Before(fourteenDaysAgo) {
			continue
		}
		if inc.IncidentLocation == nil || inc.IncidentLocation.Region == "" {
			continue
		}
		region := inc.IncidentLocation.Region
		if _, ok := byZone[region]; !ok {
			byZone[region] = &zoneCounts{}
		}
		byZone[region].total++
		if inc.CreatedAt.After(sevenDaysAgo) {
			byZone[region].current++
		} else {
			byZone[region].previous++
		}
	}

	for region, counts := range byZone {
		if counts.current < risingZoneMinIncidents {
			continue
		}
		// Guard against dividing by zero: a brand-new hotspot with 0 prior
		// incidents is exactly the kind of thing worth flagging too, not an
		// edge case to skip.
		isRising := counts.previous == 0 || float64(counts.current) >= float64(counts.previous)*risingZoneMultiplier
		if !isRising {
			continue
		}
		report.RisingZones = append(report.RisingZones, ZoneTrend{
			Region:        region,
			CurrentWeek:   counts.current,
			PreviousWeek:  counts.previous,
			IncidentCount: counts.total,
		})
	}

	// ---- Repeat subjects: same 30-day window, grouped by named suspect or plate ----
	type subjectHits struct {
		subjectType string
		label       string
		ids         []int
	}
	bySubject := map[string]*subjectHits{}
	// addHit keys by a synthetic, type-prefixed key rather than the raw
	// subject string — this does two things a plain string key couldn't:
	// (1) keeps a person and a vehicle from merging into one entry just
	// because they happen to share the same literal value (e.g. both left
	// as "N/A"), and (2) lets a suspect ID take priority over their name, so
	// "John Smith"/"john smith"/a typo on the same real person (same
	// SuspectID) still count as one repeat offender instead of three that
	// each individually stay under the threshold.
	addHit := func(key, label, subjectType string, incidentID int) {
		if key == "" {
			return
		}
		if _, ok := bySubject[key]; !ok {
			bySubject[key] = &subjectHits{subjectType: subjectType, label: label}
		}
		bySubject[key].ids = append(bySubject[key].ids, incidentID)
	}
	for _, inc := range windowIncidents {
		switch {
		case inc.SuspectID != nil:
			addHit(fmt.Sprintf("person-id:%d", *inc.SuspectID), inc.SuspectName, "person", inc.ID)
		case strings.TrimSpace(inc.SuspectName) != "":
			normalized := strings.ToLower(strings.TrimSpace(inc.SuspectName))
			addHit("person-name:"+normalized, inc.SuspectName, "person", inc.ID)
		}
		// OtherSuspectID identifies a second, independent suspect on the same
		// incident — the Rule Engine's blacklist matcher (evaluateBlacklistMatch)
		// checks it alongside SuspectID rather than as a fallback for it, so it
		// needs its own hit here too instead of being ignored.
		if inc.OtherSuspectID != nil {
			addHit(fmt.Sprintf("person-id:%d", *inc.OtherSuspectID), fmt.Sprintf("Suspect #%d", *inc.OtherSuspectID), "person", inc.ID)
		}
		if plate := strings.TrimSpace(inc.VehiclePlate); plate != "" {
			normalized := strings.ToUpper(plate)
			addHit("vehicle:"+normalized, inc.VehiclePlate, "vehicle", inc.ID)
		}
	}

	for _, hits := range bySubject {
		if len(hits.ids) < repeatSubjectMinCount {
			continue
		}
		report.RepeatSubjects = append(report.RepeatSubjects, RepeatSubject{
			SubjectType: hits.subjectType,
			Subject:     hits.label,
			Count:       len(hits.ids),
			IncidentIDs: hits.ids,
		})
	}

	return report, nil
}
