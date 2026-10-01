package api

import (
	"encoding/json"
	"testing"
)

// The phone sends the person's details and the organization/branch in ONE flat
// body; there is no user_id.
func TestCreateWorkforceRequestIsFlatAndHasNoUser(t *testing.T) {
	var body createWorkforceRequest
	err := json.Unmarshal([]byte(`{"name":"Ngozi Eze","age":34,"phone_number":"0803 123 4567","organization_id":3,"location_id":4,"user_id":99}`), &body)
	if err != nil {
		t.Fatal(err)
	}
	if body.Name != "Ngozi Eze" || body.Age != 34 || body.PhoneNumber != "0803 123 4567" || body.OrganizationId != 3 || body.LocationId != 4 {
		t.Errorf("request not read correctly: %+v", body)
	}
}
