package usecase

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	invModel "github.com/ksf-service/pkg/inventory/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/opsrecord/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func TestFinanceNeverAppears(t *testing.T) {
	w := newWorld(t)
	// lines that name the operation but belong to Finance, however they are worded
	w.audit(t, w.admin.ID, "payment", "paid NGN 5,000 to a vendor for operation: Jericho March", wat(0, 9, 0))
	w.audit(t, w.admin.ID, "advance_given", `gave an advance for operation "Jericho March"`, wat(0, 9, 1))
	w.audit(t, w.admin.ID, "operation", "the Steward moved naira into the petty cash for operation: Jericho March", wat(0, 9, 2))
	w.audit(t, w.admin.ID, "finance_report", "report for operation: Jericho March", wat(0, 9, 3))
	w.audit(t, w.admin.ID, "operation", "admin updated operation: Jericho March", wat(0, 9, 4))
	p, err := List(w.admin, w.opA.ID, "activity", q("limit", "200"))
	require.NoError(t, err)
	require.Equal(t, 1, p.Total)
	require.Equal(t, "admin updated operation: Jericho March", p.Items[0]["description"])
	tl, _ := List(w.admin, w.opA.ID, "timeline", q("limit", "200"))
	require.Equal(t, 1, tl.Total)
	f, err := Export(w.admin, w.opA.ID, "activity", "csv", q())
	require.NoError(t, err)
	for _, bad := range []string{"vendor", "advance", "Steward", "petty cash", "NGN"} {
		require.NotContains(t, string(f.Data), bad)
	}

	// an operation that is only CALLED something financial is not hidden
	op := opModel.Operations{Name: "Finance Retreat", Venue: "v", EventDate: "2026-10-14", CreatorId: w.admin.ID, Status: "active", CreatedAt: wat(-5, 9, 0)}
	require.NoError(t, w.db.Create(&op).Error)
	w.audit(t, w.admin.ID, "operation", "admin created a new operation: Finance Retreat", wat(0, 9, 5))
	p, _ = List(w.admin, op.ID, "activity", q())
	require.Equal(t, 1, p.Total)
}

func TestFinanceRoleNeverShownAsALabel(t *testing.T) {
	w := newWorld(t)
	r := userModel.Roles{}
	require.NoError(t, w.db.Where("name = ?", "finance").FirstOrCreate(&r, userModel.Roles{Name: userModel.ROLE_FINANCE}).Error)
	require.NoError(t, w.db.Create(&userModel.UserRoles{UserId: w.ada.ID, RoleID: &r.ID}).Error)
	w.incident(t, w.opA.ID, w.ada.ID, "INC-F", "minor", "Open", "x", wat(0, 9, 0))
	p, _ := List(w.admin, w.opA.ID, "incidents", q())
	labels := p.Items[0]["person"].(*model.Person).RoleLabels
	for _, l := range labels {
		require.NotContains(t, strings.ToLower(l), "financ")
	}
}

func TestOnlyAdminMayUseIt(t *testing.T) {
	w := newWorld(t)
	seedBoth(t, w)
	for _, u := range []userModel.Users{w.gideon, w.member, w.ada} {
		_, err := Summary(u, w.opA.ID)
		require.ErrorIs(t, err, ErrForbidden)
		_, err = List(u, w.opA.ID, "incidents", q())
		require.ErrorIs(t, err, ErrForbidden)
		_, err = GPS(u, w.opA.ID, q())
		require.ErrorIs(t, err, ErrForbidden)
		_, err = Export(u, w.opA.ID, "all", "pdf", q())
		require.ErrorIs(t, err, ErrForbidden)
	}
	var n int64
	w.db.Model(&userModel.Audit{}).Where("action = ?", "opsrecord").Count(&n)
	require.Zero(t, n)
}

func TestGPSKeepsFirstAndLastAndMeasuresEverything(t *testing.T) {
	w := newWorld(t)
	out := wat(0, 17, 0)
	w.checkin(t, w.opA.ID, w.ada.ID, wat(0, 8, 5), &out, "2026-10-14")
	w.checkin(t, w.opA.ID, w.bob.ID, wat(0, 9, 0), nil, "2026-10-14")
	var raw []rawPoint
	for i := 0; i < 100; i++ {
		lat, lng := 9.05+float64(i)*0.0003, 7.49+float64(i%7)*0.0001
		at := wat(0, 9, 0).Add(time_minutes(i))
		w.ping(t, w.ada.ID, lat, lng, at)
		raw = append(raw, rawPoint{lat: lat, lng: lng, at: at})
	}
	// outside her time on duty, someone else's, and another operation's person: never shown
	w.ping(t, w.ada.ID, 1, 1, wat(0, 7, 0))
	w.ping(t, w.ada.ID, 2, 2, wat(0, 18, 30))
	w.ping(t, w.member.ID, 3, 3, wat(0, 10, 0))
	w.ping(t, w.bob.ID, 4, 4, wat(0, 20, 0))
	w.ping(t, w.bob.ID, 5, 5, wat(0, 10, 0))

	res, err := GPS(w.admin, w.opA.ID, q("max_points", "10"))
	require.NoError(t, err)
	require.Len(t, res.People, 2)
	require.True(t, res.Downsampled)
	require.Equal(t, 101, res.TotalPoints)
	ada := res.People[0]
	require.Equal(t, "Adaeze Obi", ada.Person.Name)
	require.Equal(t, 100, ada.PointCount)
	require.Len(t, ada.Points, 10)
	require.Equal(t, rfc(raw[0].at), ada.Points[0].At)
	require.Equal(t, rfc(raw[99].at), ada.Points[9].At)
	require.Equal(t, raw[0].lat, ada.Points[0].Lat)
	require.Equal(t, raw[99].lat, ada.Points[9].Lat)
	require.Equal(t, rfc(raw[0].at), ada.FirstAt)
	require.Equal(t, rfc(raw[99].at), ada.LastAt)
	require.Nil(t, ada.Points[0].AccuracyM)
	// the distance comes from ALL 100 points, not from the 10 kept
	require.InDelta(t, distance(raw), ada.DistanceM, 0.11)
	var kept []rawPoint
	for _, p := range ada.Points {
		kept = append(kept, rawPoint{lat: p.Lat, lng: p.Lng})
	}
	require.Greater(t, ada.DistanceM, distance(kept)-0.0001)

	// bob was never checked out: he is on duty until the end of the operation (18:00)
	require.Equal(t, 1, res.People[1].PointCount)

	// not downsampled when it fits; person filter; date filter
	res, _ = GPS(w.admin, w.opA.ID, q("person_id", fmt.Sprint(w.ada.ID), "max_points", "2000"))
	require.False(t, res.Downsampled)
	require.Len(t, res.People, 1)
	require.Len(t, res.People[0].Points, 100)
	res, _ = GPS(w.admin, w.opA.ID, q("from", "2026-10-15"))
	require.Len(t, res.People, 0)
	require.NotNil(t, res.People)

	// no phone numbers or emails anywhere in the answer
	b, _ := json.Marshal(res)
	full, _ := GPS(w.admin, w.opA.ID, q())
	b2, _ := json.Marshal(full)
	for _, bad := range []string{"08000000000", "@example.com"} {
		require.NotContains(t, string(b)+string(b2), bad)
	}

	s, _ := Summary(w.admin, w.opA.ID)
	require.Equal(t, 2, s.Counts.GPSPeople)
	require.Equal(t, 101, s.Counts.GPSPoints)
	require.Equal(t, 90, s.GPSRetentionDs)

	require.Equal(t, 1, len(sample(raw[:1], 10)))
	s3 := sample(raw, 2)
	require.Len(t, s3, 2)
	require.Equal(t, raw[0], s3[0])
	require.Equal(t, raw[99], s3[1])
}

func csvRows(t *testing.T, data []byte) [][]string {
	require.True(t, bytes.HasPrefix(data, []byte("\xEF\xBB\xBF")), "the BOM is missing")
	r := csv.NewReader(bytes.NewReader(data[3:]))
	r.FieldsPerRecord = -1
	rows, err := r.ReadAll()
	require.NoError(t, err)
	return rows
}

func TestCSVIsSafeCompleteAndCapped(t *testing.T) {
	w := newWorld(t)
	hostile := []string{`=HYPERLINK("http://evil.example","x")`, "+1+1", "-2+3", "@SUM(1+1)", "\tTAB", "\rCR"}
	for i, h := range hostile {
		in := w.incident(t, w.opA.ID, w.ada.ID, fmt.Sprintf("INC-H-%d", i), "minor", "Open", h, wat(0, 9, i))
		require.NoError(t, w.db.Model(&in).Update("title", h).Error)
	}
	f, err := Export(w.admin, w.opA.ID, "incidents", "csv", q())
	require.NoError(t, err)
	require.Equal(t, "text/csv; charset=utf-8", f.ContentType)
	require.Equal(t, "Jericho-March_incidents_2026-10-15.csv", f.Name)
	rows := csvRows(t, f.Data)
	require.Len(t, rows, 1+len(hostile))
	require.Equal(t, "When (Nigerian time)", rows[0][0])
	for _, r := range rows {
		for _, c := range r {
			if c == "" {
				continue
			}
			require.NotContains(t, "=+-@\t\r", c[:1], "unsafe cell: %q", c)
		}
	}
	require.Contains(t, string(f.Data), `"'=HYPERLINK(""http://evil.example"",""x"")"`)

	// every matching row is in the file, not just one page
	for i := 0; i < 70; i++ {
		w.incident(t, w.opA.ID, w.bob.ID, fmt.Sprintf("INC-M-%d", i), "minor", "Open", "many", wat(0, 10, 0).Add(time_minutes(i)))
	}
	f, _ = Export(w.admin, w.opA.ID, "incidents", "csv", q("severity", "minor"))
	require.Len(t, csvRows(t, f.Data), 1+len(hostile)+70)
	// the filters apply
	f, _ = Export(w.admin, w.opA.ID, "incidents", "csv", q("q", "many", "person_id", fmt.Sprint(w.bob.ID)))
	require.Len(t, csvRows(t, f.Data), 71)
	// all = the timeline, times in Nigerian time
	f, _ = Export(w.admin, w.opA.ID, "all", "csv", q("q", "INC-M-60"))
	require.Contains(t, string(f.Data), "Wed 14 Oct 2026, 11:00")

	// the cap
	exportRowCap = 5
	f, _ = Export(w.admin, w.opA.ID, "incidents", "csv", q())
	rows = csvRows(t, f.Data)
	require.Len(t, rows, 1+5+1)
	last := rows[len(rows)-1]
	require.Len(t, last, 1)
	require.Contains(t, last[0], "cut")
	require.Contains(t, last[0], "first 5 of 76")
}

func TestGPSCSVIsOneRowPerPoint(t *testing.T) {
	w := newWorld(t)
	out := wat(0, 17, 0)
	w.checkin(t, w.opA.ID, w.ada.ID, wat(0, 8, 5), &out, "2026-10-14")
	for i := 0; i < 30; i++ {
		w.ping(t, w.ada.ID, 9.05+float64(i)*0.001, -7.49, wat(0, 9, 0).Add(time_minutes(i)))
	}
	f, err := Export(w.admin, w.opA.ID, "gps", "csv", q("max_points", "5"))
	require.NoError(t, err)
	rows := csvRows(t, f.Data)
	require.Len(t, rows, 31) // all points, never sampled
	require.Equal(t, []string{"Who", "Time (Nigerian time)", "Latitude", "Longitude", "Accuracy (m)"}, rows[0])
	require.Equal(t, "-7.490000", rows[1][3]) // a negative number stays a number
}

func TestPDFs(t *testing.T) {
	w := newWorld(t)
	seedBoth(t, w)
	hostileText := "\x00<script>alert(1)</script> café 日本語 ‮ " + strings.Repeat("W", 3000) + " " + strings.Repeat("long words here ", 400)
	w.incident(t, w.opA.ID, w.ada.ID, "INC-X", "critical", "Open", hostileText, wat(0, 13, 0))
	w.check(t, w.opA.ID, w.ada.ID, "issue", hostileText, wat(0, 13, 5))
	w.audit(t, w.admin.ID, "operation", "admin updated operation: Jericho March 日本語", wat(0, 13, 6))
	out := wat(0, 17, 0)
	for i := 0; i < 20; i++ {
		w.ping(t, w.ada.ID, 9.05+float64(i)*0.001, 7.49, wat(0, 9, 0).Add(time_minutes(i)))
	}
	_ = out
	for _, cat := range []string{"all", "timeline", "incidents", "routine_checks", "attendance", "activity", "gps"} {
		f, err := Export(w.admin, w.opA.ID, cat, "pdf", q())
		require.NoError(t, err, cat)
		require.Equal(t, "application/pdf", f.ContentType)
		require.True(t, bytes.HasPrefix(f.Data, []byte("%PDF")), cat)
		require.True(t, bytes.HasSuffix(bytes.TrimSpace(f.Data), []byte("%%EOF")), cat)
		s := string(f.Data)
		require.Contains(t, s, "Koinonia Special Forces - Operation record", cat)
		require.Contains(t, s, "Prepared for the Admin", cat)
		require.Contains(t, s, "Jericho March", cat)
		require.Contains(t, s, "Page 1 of", cat)
		require.NotContains(t, s, "{nb}", cat)
		require.Equal(t, "Jericho-March_"+cat+"_2026-10-15.pdf", f.Name)
	}
	f, _ := Export(w.admin, w.opA.ID, "all", "pdf", q())
	s := string(f.Data)
	require.Contains(t, s, "What is on file")
	require.Contains(t, s, "Filters used: none")
	f, _ = Export(w.admin, w.opA.ID, "incidents", "pdf", q("severity", "critical", "from", "2026-10-14"))
	require.Contains(t, string(f.Data), "Filters used: from 2026-10-14; severity: critical.")

	// the same data gives the same file
	a, _ := Export(w.admin, w.opA.ID, "all", "pdf", q())
	b, _ := Export(w.admin, w.opA.ID, "all", "pdf", q())
	require.Equal(t, a.Data, b.Data)

	// a PDF with no rows in a part, and an operation with nothing at all
	for _, cat := range []string{"all", "incidents", "activity", "gps", "timeline"} {
		f, err := Export(w.admin, w.opB.ID, cat, "pdf", q("q", "zzzz-nothing"))
		require.NoError(t, err, cat)
		require.True(t, bytes.HasPrefix(f.Data, []byte("%PDF")))
	}
	empty := opModel.Operations{Name: "Empty One", Venue: "v", EventDate: "2026-10-14", CreatorId: w.admin.ID, Status: "active"}
	require.NoError(t, w.db.Create(&empty).Error)
	for _, fm := range []string{"pdf", "csv"} {
		f, err := Export(w.admin, empty.ID, "all", fm, q())
		require.NoError(t, err)
		require.NotEmpty(t, f.Data)
	}
	sum, err := Summary(w.admin, empty.ID)
	require.NoError(t, err)
	require.Nil(t, sum.FirstEventAt)
	require.Equal(t, 0, sum.PeopleTotal)

	// the row cap on the page
	for i := 0; i < 6; i++ {
		w.incident(t, w.opA.ID, w.bob.ID, fmt.Sprintf("INC-C-%d", i), "minor", "Open", "cap", wat(0, 14, i))
	}
	pdfRowCap = 4
	f, _ = Export(w.admin, w.opA.ID, "incidents", "pdf", q("q", "cap"))
	require.Contains(t, string(f.Data), "Showing the first 4 of 6 - use CSV for everything.")

	// many rows run over several pages, with the right page count
	pdfRowCap = 2000
	for i := 0; i < 150; i++ {
		w.incident(t, w.opA.ID, w.bob.ID, fmt.Sprintf("INC-N-%d", i), "minor", "Open", "page filler text", wat(0, 15, 0).Add(time_minutes(i)))
	}
	f, _ = Export(w.admin, w.opA.ID, "incidents", "pdf", q("q", "filler"))
	require.Contains(t, string(f.Data), "Page 2 of")
}

func TestFileNameIsSanitised(t *testing.T) {
	at := fixedNow
	require.Equal(t, "Jericho-March_incidents_2026-10-15.csv", fileName("Jericho March", "incidents", "csv", at))
	n := fileName("../../Etc/passwd \"; rm -rf\r\nÉvil", "all", "pdf", at)
	require.NotRegexp(t, `[/\\"\r\n;]`, n)
	require.True(t, strings.HasSuffix(n, "_all_2026-10-15.pdf"))
	require.Equal(t, "operation_gps_2026-10-15.csv", fileName("日本", "gps", "csv", at))
}

func TestExportWritesOneAuditLineWithNoPersonalData(t *testing.T) {
	w := newWorld(t)
	seedBoth(t, w)
	_, err := Export(w.admin, w.opA.ID, "incidents", "csv", q("person_id", fmt.Sprint(w.ada.ID), "q", "secret words"))
	require.NoError(t, err)
	_, err = Export(w.admin, w.opA.ID, "all", "pdf", q())
	require.NoError(t, err)
	var lines []userModel.Audit
	require.NoError(t, w.db.Where("action = ?", "opsrecord").Order("id asc").Find(&lines).Error)
	require.Len(t, lines, 2)
	require.Equal(t, "opsrecord: exported incidents for Jericho March", lines[0].Details)
	require.Equal(t, "opsrecord: exported all for Jericho March", lines[1].Details)
	require.Equal(t, w.admin.ID, lines[0].UserId)
	require.NotContains(t, lines[0].Details, "secret words")
	// a refused or failed export writes nothing
	_, err = Export(w.admin, w.opA.ID, "bogus", "csv", q())
	require.Error(t, err)
	var n int64
	w.db.Model(&userModel.Audit{}).Where("action = ?", "opsrecord").Count(&n)
	require.EqualValues(t, 2, n)
	// and the export lines never show up in the record itself
	p, _ := List(w.admin, w.opA.ID, "activity", q("limit", "200"))
	for _, it := range p.Items {
		require.NotContains(t, it["description"], "opsrecord")
	}
}

func TestOptionalSourcesNeverBreakTheRecord(t *testing.T) {
	// the equipment table is gone: the record still works and says so in plain words
	w := newWorld(t)
	require.NoError(t, w.db.Migrator().DropTable(&invModel.Move{}))
	seedBoth(t, w)
	s, err := Summary(w.admin, w.opA.ID)
	require.NoError(t, err)
	require.NotEmpty(t, s.Notes)
	for _, n := range s.Notes {
		require.NotContains(t, strings.ToLower(n), "no such table")
	}
}

func time_minutes(i int) time.Duration { return time.Duration(i) * time.Minute }
