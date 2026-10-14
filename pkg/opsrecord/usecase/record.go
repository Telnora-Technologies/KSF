package usecase

import (
	"math"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/opsrecord/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
)

// now is replaceable in tests.
var now = time.Now

func requireAdmin(actor userModel.Users) error {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return ErrForbidden
	}
	return nil
}

// ---------------------------------------------------------------- asking

func parseDay(label, v string) (time.Time, error) {
	t, err := time.ParseInLocation("2006-01-02", v, timeutil.WAT)
	if err != nil {
		return time.Time{}, bad("The " + label + " date must look like 2026-10-14 (year-month-day).")
	}
	return t, nil
}

// ParseQuery reads and checks the filters of a request.
func ParseQuery(v url.Values) (model.Query, error) {
	q := model.Query{
		From: strings.TrimSpace(v.Get("from")), To: strings.TrimSpace(v.Get("to")), Q: strings.TrimSpace(v.Get("q")),
		Severity: strings.TrimSpace(v.Get("severity")), Status: strings.TrimSpace(v.Get("status")), Kind: strings.TrimSpace(v.Get("kind")),
		Order: strings.ToLower(strings.TrimSpace(v.Get("order"))), Page: 1, Limit: model.DefaultLimit, MaxPoints: model.DefaultMaxGPS,
	}
	var fromT, toT time.Time
	var err error
	if q.From != "" {
		if fromT, err = parseDay("start", q.From); err != nil {
			return q, err
		}
	}
	if q.To != "" {
		if toT, err = parseDay("end", q.To); err != nil {
			return q, err
		}
	}
	if q.From != "" && q.To != "" && toT.Before(fromT) {
		return q, bad("The end date cannot be before the start date.")
	}
	if s := strings.TrimSpace(v.Get("person_id")); s != "" {
		n, err := strconv.ParseUint(s, 10, 32)
		if err != nil || n == 0 {
			return q, bad("The person must be chosen from the list.")
		}
		q.PersonID = uint(n)
	}
	switch q.Order {
	case "", "asc", "desc":
	default:
		return q, bad("The order must be asc (oldest first) or desc (newest first).")
	}
	if s := strings.TrimSpace(v.Get("page")); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 {
			return q, bad("The page number must be 1 or more.")
		}
		q.Page = n
	}
	if s := strings.TrimSpace(v.Get("limit")); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 || n > model.MaxLimit {
			return q, bad("The number of rows per page must be between 1 and 200.")
		}
		q.Limit = n
	}
	if s := strings.TrimSpace(v.Get("max_points")); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 2 || n > model.MaxGPSPoints {
			return q, bad("The number of points per person must be between 2 and 2000.")
		}
		q.MaxPoints = n
	}
	if len([]rune(q.Q)) > 200 {
		return q, bad("The search words are too long.")
	}
	return q, nil
}

// bounds turns the from/to days into real moments: the start of the first day and the start of the day after the last
// one, both in Nigerian time. A zero value means "no limit".
func bounds(q model.Query) (time.Time, time.Time) {
	var from, to time.Time
	if q.From != "" {
		from, _ = time.ParseInLocation("2006-01-02", q.From, timeutil.WAT)
	}
	if q.To != "" {
		d, _ := time.ParseInLocation("2006-01-02", q.To, timeutil.WAT)
		to = d.AddDate(0, 0, 1)
	}
	return from.UTC(), to.UTC()
}

func matchKind(r Row, want string) bool {
	w := strings.ToLower(want)
	k := strings.ToLower(r.Kind)
	return w == k || w == strings.ToLower(r.Cat+"."+r.Kind) || w == strings.ToLower(r.Cat) ||
		(strings.Contains(k, ".") && strings.HasSuffix(k, "."+w))
}

// filterRows applies every filter and sorts. Dates are checked here as well as in the database so the answer is the same
// whichever way a database stores its times.
func (b *builder) filterRows(rows []Row, q model.Query) []Row {
	from, to := bounds(q)
	needle := strings.ToLower(q.Q)
	out := make([]Row, 0, len(rows))
	for _, r := range rows {
		if !from.IsZero() && r.At.Before(from) {
			continue
		}
		if !to.IsZero() && !r.At.Before(to) {
			continue
		}
		if q.PersonID != 0 {
			found := false
			for _, p := range r.People {
				if p == q.PersonID {
					found = true
					break
				}
			}
			if !found {
				continue
			}
		}
		if q.Severity != "" && !strings.EqualFold(r.Severity, q.Severity) {
			continue
		}
		if q.Status != "" && !strings.EqualFold(r.Status, q.Status) {
			continue
		}
		if q.Kind != "" && !matchKind(r, q.Kind) {
			continue
		}
		if needle != "" && !strings.Contains(b.searchText(r), needle) {
			continue
		}
		out = append(out, r)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if !out[i].At.Equal(out[j].At) {
			if q.Order == "asc" {
				return out[i].At.Before(out[j].At)
			}
			return out[i].At.After(out[j].At)
		}
		if q.Order == "asc" {
			return out[i].ID < out[j].ID
		}
		return out[i].ID > out[j].ID
	})
	return out
}

func (b *builder) filtersUsed(q model.Query) model.Filters {
	f := model.Filters{From: q.From, To: q.To, PersonID: q.PersonID, Q: q.Q, Severity: q.Severity, Status: q.Status, Kind: q.Kind, Order: q.Order}
	if q.PersonID != 0 {
		b.prefetch([]uint{q.PersonID})
		f.Person = b.name(q.PersonID)
	}
	return f
}

// ---------------------------------------------------------------- the answers

func (b *builder) info() model.OperationInfo {
	var end string
	if b.op.EndDate != nil {
		end = *b.op.EndDate
	}
	i := model.OperationInfo{ID: b.op.ID, Name: b.op.Name, Status: b.op.Status, Venue: b.op.Venue, EventDate: b.op.EventDate,
		EndDate: end, StartTime: b.op.StartTime, EndTime: b.op.EndTime}
	if b.op.GideonId != 0 {
		b.prefetch([]uint{b.op.GideonId})
		i.GideonName = b.name(b.op.GideonId)
	}
	return i
}

// Summary answers the header of the record: what is on file, when it started and when it last moved.
func Summary(actor userModel.Users, opID uint) (model.Summary, error) {
	if err := requireAdmin(actor); err != nil {
		return model.Summary{}, err
	}
	b, err := newBuilder(opID, now())
	if err != nil {
		return model.Summary{}, err
	}
	s := model.Summary{Operation: b.info(), GPSRetentionDs: model.GPSRetentionDays}
	people := map[uint]bool{}
	if b.op.GideonId != 0 {
		people[b.op.GideonId] = true
	}
	for id := range b.roster {
		people[id] = true
	}
	var first, last time.Time
	track := func(rows []Row, involve bool) {
		for _, r := range rows {
			if first.IsZero() || r.At.Before(first) {
				first = r.At
			}
			if r.At.After(last) {
				last = r.At
			}
			if involve {
				for _, p := range r.People {
					if p != 0 {
						people[p] = true
					}
				}
			}
		}
	}
	inc, err := b.incidentRows()
	if err != nil {
		return s, err
	}
	rc, err := b.routineRows()
	if err != nil {
		return s, err
	}
	att, err := b.attendanceRows()
	if err != nil {
		return s, err
	}
	actv, _ := b.activityRows()
	track(inc, true)
	track(rc, true)
	track(att, true)
	track(actv, false)
	s.Counts.Incidents = len(inc)
	for _, r := range rc {
		if r.Kind == "request" {
			s.Counts.RoutineRequests++
		} else {
			s.Counts.RoutineChecks++
		}
	}
	s.Counts.Attendance = len(att)
	s.Counts.Activity = len(actv)
	if tr, err := b.trails(0, time.Time{}, time.Time{}); err != nil {
		b.note("The location trails could not be read, so they are not counted.")
	} else {
		for _, pts := range tr {
			if len(pts) > 0 {
				s.Counts.GPSPeople++
				s.Counts.GPSPoints += len(pts)
			}
		}
	}
	if !first.IsZero() {
		f, l := rfc(first), rfc(last)
		s.FirstEventAt, s.LastEventAt = &f, &l
	}
	s.PeopleTotal = len(people)
	s.Notes = b.notes
	return s, nil
}

// List answers one category with the Admin's filters, one page at a time.
func List(actor userModel.Users, opID uint, category string, q model.Query) (model.Page, error) {
	if err := requireAdmin(actor); err != nil {
		return model.Page{}, err
	}
	b, err := newBuilder(opID, now())
	if err != nil {
		return model.Page{}, err
	}
	if category == model.CatAll || category == model.CatGPS {
		return model.Page{}, bad("That is not a list. Choose timeline, incidents, routine_checks, attendance or activity (use /gps for where people were).")
	}
	rows, err := b.rowsFor(category)
	if err != nil {
		return model.Page{}, err
	}
	if q.Order == "" {
		q.Order = "desc" // newest first
	}
	rows = b.filterRows(rows, q)
	total := len(rows)
	start := (q.Page - 1) * q.Limit
	if start > total {
		start = total
	}
	end := start + q.Limit
	if end > total {
		end = total
	}
	items := make([]map[string]interface{}, 0, end-start)
	for _, r := range rows[start:end] {
		items = append(items, b.item(r))
	}
	return model.Page{Items: items, Total: total, Page: q.Page, Limit: q.Limit, FiltersUsed: b.filtersUsed(q)}, nil
}

// ---------------------------------------------------------------- GPS

func haversineM(lat1, lng1, lat2, lng2 float64) float64 {
	const r = 6371000.0
	rad := math.Pi / 180
	dLat := (lat2 - lat1) * rad
	dLng := (lng2 - lng1) * rad
	a := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * r * math.Asin(math.Min(1, math.Sqrt(a)))
}

// sample keeps at most max points, spread evenly, always keeping the first and the last.
func sample(p []rawPoint, max int) []rawPoint {
	n := len(p)
	if n <= max || max < 2 {
		return p
	}
	out := make([]rawPoint, 0, max)
	for i := 0; i < max; i++ {
		out = append(out, p[int(math.Round(float64(i)*float64(n-1)/float64(max-1)))])
	}
	return out
}

func distance(p []rawPoint) float64 {
	d := 0.0
	for i := 1; i < len(p); i++ {
		d += haversineM(p[i-1].lat, p[i-1].lng, p[i].lat, p[i].lng)
	}
	return math.Round(d*10) / 10
}

const gpsNote = "Only positions recorded while the person was checked in on this operation are shown. The phones' location history is kept for 90 days, so older trails are no longer available. There are no phone numbers or email addresses here."

type trail struct {
	id  uint
	pts []rawPoint
}

func (b *builder) sortedTrails(q model.Query) ([]trail, error) {
	from, to := bounds(q)
	m, err := b.trails(q.PersonID, from, to)
	if err != nil {
		return nil, err
	}
	var ids []uint
	for id, pts := range m {
		if len(pts) > 0 {
			ids = append(ids, id)
		}
	}
	b.prefetch(ids)
	sort.Slice(ids, func(i, j int) bool {
		ni, nj := strings.ToLower(b.name(ids[i])), strings.ToLower(b.name(ids[j]))
		if ni != nj {
			return ni < nj
		}
		return ids[i] < ids[j]
	})
	out := make([]trail, 0, len(ids))
	for _, id := range ids {
		out = append(out, trail{id: id, pts: m[id]})
	}
	return out, nil
}

// GPS answers the trails of the people who were on duty on the operation.
func GPS(actor userModel.Users, opID uint, q model.Query) (model.GPSResult, error) {
	if err := requireAdmin(actor); err != nil {
		return model.GPSResult{}, err
	}
	b, err := newBuilder(opID, now())
	if err != nil {
		return model.GPSResult{}, err
	}
	trails, err := b.sortedTrails(q)
	if err != nil {
		return model.GPSResult{}, err
	}
	res := model.GPSResult{People: []model.GPSPerson{}, Note: gpsNote}
	for _, t := range trails {
		kept := sample(t.pts, q.MaxPoints)
		if len(kept) < len(t.pts) {
			res.Downsampled = true
		}
		g := model.GPSPerson{Person: *b.person(t.id), PointCount: len(t.pts), FirstAt: rfc(t.pts[0].at), LastAt: rfc(t.pts[len(t.pts)-1].at),
			DistanceM: distance(t.pts), Points: make([]model.GPSPoint, 0, len(kept))}
		for _, p := range kept {
			g.Points = append(g.Points, model.GPSPoint{Lat: p.lat, Lng: p.lng, At: rfc(p.at)})
		}
		res.TotalPoints += len(t.pts)
		res.People = append(res.People, g)
	}
	return res, nil
}

// Row caps and PDF compression; variables only so tests can make them small.
var (
	exportRowCap = model.MaxExportRows
	pdfRowCap    = model.MaxPDFRows
	pdfCompress  = true
)
