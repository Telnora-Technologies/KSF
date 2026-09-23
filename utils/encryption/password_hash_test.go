package crypt

import (
	"strings"
	"testing"
)

// Before: a password over 72 bytes was "hashed" to an EMPTY string, silently.
func TestHashPasswordNeverReturnsAnEmptyLock(t *testing.T) {
	for _, n := range []int{8, 20, 72} {
		pw := strings.Repeat("a", n)
		h, err := HashPassword(pw)
		if err != nil || len(h) != 60 || !CheckTextHash(pw, h) {
			t.Errorf("%d chars: hash length %d, err %v, signs in = %v", n, len(h), err, CheckTextHash(pw, h))
		}
	}
	for _, n := range []int{73, 100, 500} {
		h, err := HashPassword(strings.Repeat("a", n))
		if err == nil || h != "" {
			t.Errorf("%d chars: got hash %q and err %v; must be refused with an error and no hash", n, h, err)
		}
	}
}
