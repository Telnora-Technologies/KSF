package dbmigrate

import (
	"errors"
	"strings"
	"testing"
)

func TestCheckRemembersFailuresAndSaysWhere(t *testing.T) {
	reset()
	Check(nil)
	Check(nil)
	Check(errors.New("Error 1050: table already exists"))

	got := Summary()
	if len(got) != 1 {
		t.Fatalf("want 1 failure, got %v", got)
	}
	if !strings.Contains(got[0], "dbmigrate_test.go") || !strings.Contains(got[0], "table already exists") {
		t.Errorf("the failure should say where and why: %q", got[0])
	}
}

func TestSummaryIsEmptyWhenAllIsWell(t *testing.T) {
	reset()
	Check(nil)
	Check(nil)
	if got := Summary(); len(got) != 0 {
		t.Errorf("nothing failed but got %v", got)
	}
}
