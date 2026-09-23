package usecase

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/Broadcast/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

// A recipient must receive the sender's name, never how to reach them.
func TestBroadcastSenderIsNameOnly(t *testing.T) {
	email := "grace@org.example"
	sender := &userModel.Users{
		ID: 5, Firstname: "Grace", Lastname: "Mensah", UserName: "grace.m",
		Contact: "0700123456", Email: &email, Rank: "Colonel", Photo: "https://img/x.jpg",
	}
	list := []model.Broadcast{
		{ID: 1, Title: "Hello", Creator: sender, CreatorId: 5},
		{ID: 2, Title: "No sender loaded"},
	}

	nameOnlySenders(list)

	body, err := json.Marshal(list)
	if err != nil {
		t.Fatal(err)
	}
	text := string(body)
	for _, leak := range []string{"grace.m", "0700123456", "grace@org.example", "Colonel", "https://img/x.jpg"} {
		if strings.Contains(text, leak) {
			t.Errorf("the broadcast list still carries %q: %s", leak, text)
		}
	}
	if list[0].Creator == nil || list[0].Creator.Firstname != "Grace" || list[0].Creator.Lastname != "Mensah" || list[0].Creator.ID != 5 {
		t.Errorf("the sender's name was lost: %+v", list[0].Creator)
	}
	if list[1].Creator != nil {
		t.Error("a broadcast with no loaded sender must stay without one")
	}
	if list[0].CreatorId != 5 {
		t.Error("creator_id must be kept")
	}
	// The original object (the sender's own record) is not modified.
	if sender.Contact != "0700123456" {
		t.Error("the sender's own record was changed")
	}
}
