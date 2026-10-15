package usecase

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// Owner decision 2026-10-15: M&E gets the plain refusal for transport sentences; the Admin and transport roles do not.
func TestTransportWallForMonitoring(t *testing.T) {
	w := transportTutorWorld(t)
	for _, text := range []string{"show me the transport programs", "how many vehicles are on the road", "who is the dispatcher", "list the fleet", "any transport alerts"} {
		clearTutor(t, w)
		r := sayTo(t, w.actors["me"], text)
		require.Contains(t, said(r), transportRefusal, "[me] %q", text)
	}
	for _, who := range []string{"admin", "tlead", "tdisp", "tcoord", "tcond", "member"} {
		for _, text := range []string{"show me the transport programs", "who is the dispatcher"} {
			clearTutor(t, w)
			r := sayTo(t, w.actors[who], text)
			require.False(t, strings.Contains(said(r), transportRefusal), "[%s] %q was refused", who, text)
		}
	}
}
