package usecase

// The Assistant's safety guard. It sits between "the person said Yes" and "the action runs":
//
//   - A Yes only counts if the server itself showed this exact summary a moment ago (a one-time ticket
//     made when the summary is shown). A request that jumps straight to "confirm" is shown the summary instead.
//   - Tapping Yes twice (or a replayed request) never runs the action twice: the second tap is told it is
//     already done. Actions of one person run one at a time.
//   - An action that stops half way says so honestly (partialError), instead of "nothing was changed".
//   - Too many messages in a minute from one person are slowed down.
//
// Everything here is in this server's memory, like the conversation memory: if the server restarts between
// the summary and the Yes, the person is simply shown the summary again.

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
)

const (
	ticketLife      = 15 * time.Minute
	doneLife        = 5 * time.Minute
	maxTickets      = 30
	maxAnswerBytes  = 1000
	messagesPerMin  = 60
	rateWindow      = time.Minute
	maxRememberDone = 20
)

type doneRecord struct {
	hash     string
	at       time.Time
	messages []string
}

type actorGuard struct {
	exec    sync.Mutex // one action of this person at a time
	tickets map[string]time.Time
	done    []doneRecord
	recent  []time.Time // message times, for the rate limit
}

var guardStore = struct {
	sync.Mutex
	byUser map[uint]*actorGuard
}{byUser: map[uint]*actorGuard{}}

func guardOf(id uint) *actorGuard {
	guardStore.Lock()
	defer guardStore.Unlock()
	g := guardStore.byUser[id]
	if g == nil {
		if len(guardStore.byUser) > 5000 { // never grow without limit
			guardStore.byUser = map[uint]*actorGuard{}
		}
		g = &actorGuard{tickets: map[string]time.Time{}}
		guardStore.byUser[id] = g
	}
	return g
}

// resetGuards forgets every ticket and record (tests start fresh).
func resetGuards() {
	guardStore.Lock()
	guardStore.byUser = map[uint]*actorGuard{}
	guardStore.Unlock()
}

// confirmHash identifies "this flow with exactly these answers".
func confirmHash(flowID string, f fields) string {
	keys := make([]string, 0, len(f))
	for k := range f {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	h := sha256.New()
	h.Write([]byte(flowID))
	for _, k := range keys {
		h.Write([]byte{0})
		h.Write([]byte(k))
		h.Write([]byte{1})
		h.Write([]byte(f[k]))
	}
	return hex.EncodeToString(h.Sum(nil))
}

// armConfirm is called when a summary is shown: it makes the one-time ticket the next Yes will use.
func armConfirm(actorID uint, flowID string, f fields) {
	g := guardOf(actorID)
	guardStore.Lock()
	defer guardStore.Unlock()
	now := time.Now()
	for h, at := range g.tickets {
		if now.Sub(at) > ticketLife {
			delete(g.tickets, h)
		}
	}
	if len(g.tickets) >= maxTickets { // keep the newest
		var oldestH string
		var oldest time.Time
		for h, at := range g.tickets {
			if oldestH == "" || at.Before(oldest) {
				oldestH, oldest = h, at
			}
		}
		delete(g.tickets, oldestH)
	}
	g.tickets[confirmHash(flowID, f)] = now
}

// takeTicket uses up the ticket for this exact summary. It reports false when there is none.
func takeTicket(actorID uint, hash string) bool {
	g := guardOf(actorID)
	guardStore.Lock()
	defer guardStore.Unlock()
	at, ok := g.tickets[hash]
	if !ok {
		return false
	}
	delete(g.tickets, hash)
	return time.Since(at) <= ticketLife
}

// recentDone finds the same action finished a moment ago (a double tap or a replay).
func recentDone(actorID uint, hash string) *doneRecord {
	g := guardOf(actorID)
	guardStore.Lock()
	defer guardStore.Unlock()
	for i := len(g.done) - 1; i >= 0; i-- {
		if g.done[i].hash == hash && time.Since(g.done[i].at) <= doneLife {
			rec := g.done[i]
			return &rec
		}
	}
	return nil
}

func rememberDone(actorID uint, hash string, messages []string) {
	g := guardOf(actorID)
	guardStore.Lock()
	defer guardStore.Unlock()
	keep := g.done[:0]
	for _, d := range g.done {
		if time.Since(d.at) <= doneLife {
			keep = append(keep, d)
		}
	}
	g.done = append(keep, doneRecord{hash: hash, at: time.Now(), messages: append([]string{}, messages...)})
	if len(g.done) > maxRememberDone {
		g.done = g.done[len(g.done)-maxRememberDone:]
	}
}

// lockActor makes one person's actions run one at a time.
func lockActor(actorID uint) func() {
	g := guardOf(actorID)
	g.exec.Lock()
	return g.exec.Unlock
}

// tooFast says whether this person has sent too many messages in the last minute.
func tooFast(actorID uint) bool {
	g := guardOf(actorID)
	guardStore.Lock()
	defer guardStore.Unlock()
	now := time.Now()
	keep := g.recent[:0]
	for _, t := range g.recent {
		if now.Sub(t) <= rateWindow {
			keep = append(keep, t)
		}
	}
	g.recent = append(keep, now)
	return len(g.recent) > messagesPerMin
}

// ---------------------------------------------------------------- honest partial results

// partialError is what an action returns when it did some of its work and then stopped. Done lists what
// really happened; Err is why it stopped.
type partialError struct {
	Done []string
	Err  error
}

func (p *partialError) Error() string { return p.Err.Error() }
func (p *partialError) Unwrap() error { return p.Err }

// partial builds a partialError.
func partial(done []string, err error) error {
	if err == nil {
		return nil
	}
	if len(done) == 0 {
		return err
	}
	return &partialError{Done: done, Err: err}
}

// failureMessages words a failed action for the person: what did get done, what did not, what to do.
func failureMessages(err error) []string {
	var p *partialError
	if errors.As(err, &p) {
		out := []string{"I only did part of that."}
		for _, d := range p.Done {
			out = append(out, "Done: "+d)
		}
		out = append(out, "Stopped because: "+p.Err.Error(), "Please check the record before you try the rest again, so nothing is done twice.")
		return out
	}
	return []string{"I could not do that: " + err.Error(), "I stopped there and did nothing further. If you want to be sure, check the record before trying again."}
}

// summaryForAudit squeezes a summary into one line for the audit log.
func summaryForAudit(lines []string) string {
	text := strings.Join(lines, " ")
	if len([]rune(text)) > 300 {
		text = string([]rune(text)[:300]) + "..."
	}
	return text
}

// alreadyDoneResponse is shown when the same Yes arrives again.
func alreadyDoneResponse(rec *doneRecord) []string {
	ago := time.Since(rec.at).Round(time.Second)
	out := []string{fmt.Sprintf("That was already done %s ago, so I did not do it again.", ago)}
	return append(out, rec.messages...)
}

// ---------------------------------------------------------------- limits on what is sent

// tidyRequest cuts oversized text down before anything reads it.
func tidyRequest(in model.Request) model.Request {
	if len(in.Answer) > maxAnswerBytes {
		in.Answer = in.Answer[:maxAnswerBytes]
	}
	if len(in.Choice) > model.MaxValueBytes {
		in.Choice = in.Choice[:model.MaxValueBytes]
	}
	if len(in.Flow) > 60 {
		in.Flow = in.Flow[:60]
	}
	return in
}
