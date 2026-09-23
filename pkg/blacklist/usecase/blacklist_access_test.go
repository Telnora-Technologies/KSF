package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/blacklist/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func withRoles(id uint, roles ...userModel.Role) userModel.Users {
	u := userModel.Users{ID: id}
	for _, r := range roles {
		role := r
		u.Roles = append(u.Roles, userModel.UserRoles{Role: &userModel.Roles{Name: role}})
	}
	return u
}

// Owner rule: only Admin and M&E manage the blacklist. Every other role - and a
// person with no role - may read it but never change it.
func TestCanManageBlacklist(t *testing.T) {
	tests := []struct {
		name string
		user userModel.Users
		want bool
	}{
		{"admin", withRoles(1, userModel.ROLE_ADMIN), true},
		{"M&E", withRoles(2, userModel.ROLE_MONITORING), true},
		{"admin and something else", withRoles(3, userModel.ROLE_SURVEILLANCE, userModel.ROLE_ADMIN), true},
		{"gideon is read-only", withRoles(4, userModel.ROLE_GIDEON), false},
		{"access control is read-only", withRoles(5, userModel.ROLE_ACCESS_CONTROL), false},
		{"surveillance is read-only", withRoles(6, userModel.ROLE_SURVEILLANCE), false},
		{"crowd control is read-only", withRoles(7, userModel.ROLE_CROWD_CONTROL), false},
		{"traffic is read-only", withRoles(8, userModel.ROLE_TRAFFIC_UNIT), false},
		{"quick response is read-only", withRoles(9, userModel.ROLE_QUICK_RESPONSE), false},
		{"transport lead is read-only", withRoles(10, userModel.ROLE_TRANSPORT_LEAD), false},
		{"team member is read-only", withRoles(11, userModel.ROLE_TEAM_MEMBER), false},
		{"no role at all", withRoles(12), false},
		{"a role entry with no role loaded", userModel.Users{ID: 13, Roles: []userModel.UserRoles{{}}}, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := CanManageBlacklist(tc.user); got != tc.want {
				t.Fatalf("CanManageBlacklist = %v, want %v", got, tc.want)
			}
		})
	}
}

func fullStaff(id uint) *userModel.Users {
	email := "staff@example.com"
	return &userModel.Users{ID: id, Firstname: "Ada", Lastname: "Obi", UserName: "ada.obi", Contact: "+234 800 000 0000",
		Email: &email, Photo: "https://x/y.jpg", Rank: "Sergeant"}
}

// The staff member who created an entry, and any linked app user, show as a name
// only; the blacklisted outsider's own record is untouched.
func TestRedactBlacklistPeople(t *testing.T) {
	outsider := &userModel.OtherUsers{ID: 9, Name: "John Outsider", Contact: "0800", Identity: "ID-123"}
	entries := []model.BlacklistEntry{
		{ID: 1, Creator: fullStaff(5), User: fullStaff(6), OtherUser: outsider},
		{ID: 2}, // nothing loaded: must not panic
	}
	redactBlacklistPeople(entries)

	for label, p := range map[string]*userModel.Users{"creator": entries[0].Creator, "linked user": entries[0].User} {
		if p == nil || p.Firstname != "Ada" || p.Lastname != "Obi" || p.ID == 0 {
			t.Fatalf("%s: name and id must remain: %+v", label, p)
		}
		if p.Contact != "" || p.Email != nil || p.Photo != "" || p.Rank != "" || p.UserName != "" {
			t.Fatalf("%s: private details must be removed: %+v", label, p)
		}
	}
	if entries[0].OtherUser == nil || entries[0].OtherUser.Contact != "0800" || entries[0].OtherUser.Identity != "ID-123" {
		t.Fatalf("the blacklisted outsider's record must be shown in full: %+v", entries[0].OtherUser)
	}
	if entries[1].Creator != nil || entries[1].User != nil {
		t.Fatalf("missing people must stay missing")
	}
}

// A name-only entry has no person to search for: its history is empty. Before,
// it had no filter at all and returned every report in the system.
func TestBlacklistHistoryFilter(t *testing.T) {
	uid, oid := uint(7), uint(8)

	if _, _, ok := blacklistHistoryFilter(model.BlacklistEntry{}); ok {
		t.Fatalf("a name-only entry must have NO filter (empty history), not 'everything'")
	}
	col, id, ok := blacklistHistoryFilter(model.BlacklistEntry{UserId: &uid})
	if !ok || col != "suspect_id" || id != 7 {
		t.Fatalf("linked app user: got %q %d %v", col, id, ok)
	}
	col, id, ok = blacklistHistoryFilter(model.BlacklistEntry{OtherUserId: &oid})
	if !ok || col != "other_suspect_id" || id != 8 {
		t.Fatalf("linked outsider: got %q %d %v", col, id, ok)
	}
	// both set: the app user link wins, as before
	col, id, ok = blacklistHistoryFilter(model.BlacklistEntry{UserId: &uid, OtherUserId: &oid})
	if !ok || col != "suspect_id" || id != 7 {
		t.Fatalf("both linked: got %q %d %v", col, id, ok)
	}
}
