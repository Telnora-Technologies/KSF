package usecase

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/operations/model"
)

// A Gideon can only be named for a RUNNING operation, and only one at a time.
func TestValidateGideonAssignment(t *testing.T) {
	running := model.Operations{ID: 1, Name: "Sunday Service", Status: model.OperationStatusActive}
	other := model.Operations{ID: 2, Name: "Youth Conference", Status: model.OperationStatusActive}

	tests := []struct {
		name     string
		op       model.Operations
		already  []model.Operations
		wantText string // empty = allowed
	}{
		{"a running operation, person commands nothing", running, nil, ""},
		{"the same operation again is fine", running, []model.Operations{running}, ""},
		{"an ended operation", model.Operations{ID: 3, Status: model.OperationStatusCompleted}, nil, "has ended"},
		{"an archived operation", model.Operations{ID: 3, Status: model.OperationStatusArchived}, nil, "is archived"},
		{"a cancelled operation", model.Operations{ID: 3, Status: model.OperationStatusCancelled}, nil, "was cancelled"},
		{"an operation with an unknown status", model.Operations{ID: 3, Status: "weird"}, nil, "is not running"},
		{"person already commands another running operation", running, []model.Operations{other}, "already commands \"Youth Conference\""},
		{"ended operation is refused even if the person is free", model.Operations{ID: 3, Status: model.OperationStatusCompleted}, nil, "Choose a running operation"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := validateGideonAssignment(tc.op, tc.already)
			if tc.wantText == "" {
				if err != nil {
					t.Fatalf("expected to be allowed, got %v", err)
				}
				return
			}
			if err == nil {
				t.Fatalf("expected a refusal mentioning %q, got nil", tc.wantText)
			}
			if !strings.Contains(err.Error(), tc.wantText) {
				t.Fatalf("message %q does not mention %q", err.Error(), tc.wantText)
			}
		})
	}
}
