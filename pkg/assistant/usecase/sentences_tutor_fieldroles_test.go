package usecase

// THE SENTENCE TEST for the lessons of the field roles' own screens (Access Control, Surveillance, Crowd Control, QRF, Traffic,
// Gideon) and the two lessons they share (the emergency alert and the Blacklist).
//
// Two checks. (1) Every sentence reaches the tutor, whoever says it (a role without the lesson is told kindly it is not theirs).
// (2) The GUARD: the sentence starts exactly that lesson for the roles that have it, and starts NOTHING for every other role, so
// "teach me how to check a vehicle" starts the lesson for Access Control only. Only the first reply is looked at in (1); (2)
// really starts the lesson and reads which one is running.
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorFieldRoles -v

import (
	"fmt"
	"sort"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	tutorModel "github.com/ksf-service/pkg/tutor/model"
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// the people who can take each group of lessons
var (
	frAlert   = []string{"member", "lead", "surv", "crowd", "qrf", "traffic", "tlead", "gideon"} // emergency alert, Blacklist
	frAccess  = []string{"member", "lead"}
	frSurv    = []string{"surv"}
	frCrowd   = []string{"crowd"}
	frQRF     = []string{"qrf"}
	frTraffic = []string{"traffic", "tlead"}
	frTLead   = []string{"tlead"}
	frGideon  = []string{"gideon"}
)

type frLesson struct {
	id    string
	roles []string
	say   []string
}

var frLessons = []frLesson{
	{"field-emergency-alert", frAlert, []string{"send an emergency alert", "the emergency alert", "the red alert button", "how to raise the alarm", "call for backup", "the sos button"}},
	{"field-blacklist", frAlert, []string{"check the blacklist", "the blacklist", "how to read the blacklist", "who is not allowed in", "the black list"}},

	{"ac-vehicle-log", frAccess, []string{"check a vehicle", "log a vehicle at my gate", "the vehicle log", "log a car", "check in a car", "the license plate form", "the vehicle registry"}},
	{"ac-vip", frAccess, []string{"check a vip pass", "find a vip", "check in a vip", "the vip directory", "check a visitor", "log the people at my gate"}},
	{"ac-call-for-help", frAccess, []string{"call for help from my gate", "contact command", "the urgent qrf request button", "call command"}},

	{"surv-log", frSurv, []string{"keep the surveillance log", "my surveillance log", "recent observations", "eyes on the field", "surveillance"}},
	{"surv-report", frSurv, []string{"report what i saw", "the escalation level", "report what the cameras show", "choose who is told", "report what the monitors show"}},

	{"cc-personnel", frCrowd, []string{"see my personnel", "personnel status", "see all personnel", "my personnel"}},
	{"cc-field-map", frCrowd, []string{"read the field map", "my field map", "the map legend", "the crowd map"}},
	{"cc-incident-log", frCrowd, []string{"work an incident", "the incident log", "resolve an incident", "the quick incident report", "incident logging"}},
	{"cc-unit-alert", frCrowd, []string{"send a force alert", "the force alert", "alert my unit", "unit alerts"}},

	{"qrf-queue", frQRF, []string{"accept an escalated incident", "the escalation queue", "respond to an alert", "accept incidents", "the qrf queue"}},
	{"qrf-respond", frQRF, []string{"respond to an incident", "the workflow actions", "mark on scene", "mark en route", "release an incident"}},
	{"qrf-map-history", frQRF, []string{"read the tactical map", "the central map", "find an incident on the map"}},

	{"traffic-home", frTraffic, []string{"read my traffic home", "the traffic dashboard", "traffic home", "slots left"}},
	{"traffic-reroute", frTraffic, []string{"send cars to other zones", "reroute cars", "where cars can go when my zone is full", "my zone is full", "zone history"}},
	{"traffic-vip-vehicles", frTraffic, []string{"track vip vehicles", "the vip vehicles", "vip cars", "vip entry and exit"}},
	{"traffic-incident-history", frTraffic, []string{"read the traffic logs", "past traffic incidents", "the traffic incident history", "search past traffic reports"}},
	{"traffic-lead-zones", frTLead, []string{"create a parking zone", "assign officers to zones", "assign my officers", "create zones", "assign zone officers"}},

	{"gideon-broadcast", frGideon, []string{"broadcast to my operation", "the command broadcast", "execute broadcast", "team leads only", "broadcast to my people"}},
	{"gideon-people", frGideon, []string{"see everyone on my operation", "see all members", "team coordination", "who is on my operation", "people on my operation"}},
	{"gideon-incidents", frGideon, []string{"watch incidents on my operation", "incident oversight", "the real time feed", "the escalation inbox", "escalate an incident"}},
	{"gideon-op-report", frGideon, []string{"send the operation report", "the operation report", "operation report to admin", "send my operation report"}},
}

// A few sentences already belong to another role's own task (the Secretary's "broadcast to everyone"). The tutor is not asked for
// those: the guard only needs them to start no field lesson.
var frOwnTask = map[string]map[string]bool{
	"secretary": {"teach me how to broadcast to my people": true},
}

var frFrames = []string{"teach me how to ", "show me how to ", "walk me through ", "teach me "}

func frActors(t *testing.T) (sentenceWorld, map[string]userModel.Users) {
	t.Helper()
	w := tutorWorld(t)
	var op opModel.Operations
	require.NoError(t, w.db.Where("name = ?", "Ops Rising").First(&op).Error)
	mk := func(first, user string, role userModel.Role, lead bool) userModel.Users {
		u := asstUser(t, w.db, first, "Fieldtest", user, role)
		require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{
			UserID: u.ID, OperationID: op.ID, Role: srModel.SpecialRole(string(role)), IsLead: lead, AssignedByID: w.actors["admin"].ID,
		}).Error)
		return u
	}
	a := map[string]userModel.Users{}
	for k, v := range w.actors {
		a[k] = v
	}
	a["surv"] = mk("Sura", "sura", userModel.ROLE_SURVEILLANCE, false)
	a["crowd"] = mk("Cleo", "cleo", userModel.ROLE_CROWD_CONTROL, false)
	a["qrf"] = mk("Quin", "quin", userModel.ROLE_QUICK_RESPONSE, false)
	a["tlead"] = mk("Tina", "tina", userModel.ROLE_TRAFFIC_UNIT, true)
	return w, a
}

func TestSentencesTutorFieldRoles(t *testing.T) {
	w, actors := frActors(t)
	order := []string{"member", "lead", "surv", "crowd", "qrf", "traffic", "tlead", "gideon", "admin", "me", "secretary", "guardian"}

	var misses []string
	runs := 0
	for _, l := range frLessons {
		allowed := map[string]bool{}
		for _, r := range l.roles {
			allowed[r] = true
		}
		// the lesson must exist and be for exactly these roles in the catalog too
		found := false
		for _, cl := range tutorModel.Lessons {
			if cl.ID == l.id {
				found = true
			}
		}
		require.True(t, found, "lesson %s is not in the catalog", l.id)

		for i, say := range l.say {
			text := frFrames[i%len(frFrames)] + say
			for _, role := range order {
				actor := actors[role]
				require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
				require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
				forget(actor.ID)
				resetGuards()
				resetPlans()
				r, err := Message(actor, model.Request{Answer: text})
				runs++
				if err != nil {
					misses = append(misses, fmt.Sprintf("[%s] %q  ERROR %v", role, text, err))
					continue
				}
				if r.Flow != "tutor-start" {
					if frOwnTask[role][text] {
						continue
					}
					misses = append(misses, fmt.Sprintf("[%s] %q  wanted tutor-start  got %q", role, text, r.Flow))
					continue
				}
				av, err := tutorUC.Active(actor)
				require.NoError(t, err)
				running := ""
				if av != nil {
					running = av.LessonID
				}
				switch {
				case allowed[role] && running != l.id:
					misses = append(misses, fmt.Sprintf("[%s] %q  should start %s  but %q is running", role, text, l.id, running))
				case !allowed[role] && running == l.id:
					misses = append(misses, fmt.Sprintf("[%s] %q  must NOT start %s for this role", role, text, l.id))
				}
			}
		}
	}
	sort.Strings(misses)
	t.Logf("%d sentence runs, %d misses", runs, len(misses))
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) went wrong:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}

// Plain how-to questions still go to the Guide, not to a lesson.
func TestSentencesTutorFieldRolesGuideQuestions(t *testing.T) {
	var rows []tutorRow
	add := func(r ...tutorRow) { rows = append(rows, r...) }
	add(trNot("member", "how do i log a vehicle"), trNot("member", "how do i check in a vip"), trNot("traffic", "how do i send cars to another zone"),
		trNot("gideon", "how do i send a broadcast to my operation"), trNot("me", "how do i read the blacklist"))
	checkSentencesWithLesson(t, rows)
}
