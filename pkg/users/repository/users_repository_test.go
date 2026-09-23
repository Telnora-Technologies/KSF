package repository

import "testing"

// Id 0 and a blank username mean "no user". They used to match the FIRST user in
// the table (in practice an Admin) because GORM drops zero-value struct
// conditions. Both are refused before the database is even touched, so this test
// needs no database.
func TestGetUserByIdZeroIsRefused(t *testing.T) {
	u, err := GetUserById(0)
	if err == nil {
		t.Fatalf("GetUserById(0) must fail, returned user %d", u.ID)
	}
}

func TestGetUserByUsernameBlankIsRefused(t *testing.T) {
	u, err := GetUserByUsername("")
	if err == nil {
		t.Fatalf("GetUserByUsername(\"\") must fail, returned user %d", u.ID)
	}
}
