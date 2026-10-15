package usecase

import "testing"

// A blank method (every check-in since check-in became location-only) reads "location", not "not recorded".
func TestMethodColumnSaysLocationWhenBlank(t *testing.T) {
	cases := map[string]string{"": "location", "biometric": "fingerprint", "pin": "PIN", "none": "no phone lock", "something else": "not recorded"}
	for in, want := range cases {
		if got := unlockWords(in); got != want {
			t.Errorf("unlockWords(%q) = %q, want %q", in, got, want)
		}
	}
}
