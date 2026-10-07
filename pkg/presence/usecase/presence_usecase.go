package usecase

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
)

// A person is "online" while the app has told us it is open within the last
// OnlineWindow. Phones send a heartbeat about every minute while the app is on
// screen, so three minutes tolerates a missed beat without flicker. Nothing is
// written to the database: presence lives in Redis and expires by itself.
const (
	OnlineWindow = 3 * time.Minute
	keyPrefix    = "presence:"

	// "Last active" outlives the online window so a screen can say "last seen 14
	// minutes ago" for someone who dropped off. It is refreshed by the heartbeat
	// and by every location update, so it also moves for people who share
	// location in the background without the app open.
	lastActivePrefix = "lastactive:"
	lastActiveKeep   = 30 * 24 * time.Hour
)

// Beat records that the person's app is open right now.
func Beat(userID uint) error {
	client := database.GetRedisClient()
	if client == nil || userID == 0 {
		return nil
	}
	if err := client.Set(context.Background(), keyPrefix+strconv.FormatUint(uint64(userID), 10), time.Now().Unix(), OnlineWindow).Err(); err != nil {
		return err
	}
	Touch(userID)
	return nil
}

// Touch records that the person was active just now (their app talked to us).
// Best effort: a missing Redis must never break the request that called it.
func Touch(userID uint) {
	client := database.GetRedisClient()
	if client == nil || userID == 0 {
		return
	}
	_ = client.Set(context.Background(), lastActivePrefix+strconv.FormatUint(uint64(userID), 10), time.Now().Unix(), lastActiveKeep).Err()
}

// LastActive returns when each person was last active (unix seconds), only for
// people we have a record of. Who may see whom is decided by the caller.
func LastActive() (map[uint]int64, error) {
	out := map[uint]int64{}
	client := database.GetRedisClient()
	if client == nil {
		return out, nil
	}
	ctx := context.Background()
	var cursor uint64
	for {
		keys, next, err := client.Scan(ctx, cursor, lastActivePrefix+"*", 200).Result()
		if err != nil {
			return out, err
		}
		if len(keys) > 0 {
			vals, err := client.MGet(ctx, keys...).Result()
			if err != nil {
				return out, err
			}
			for i, k := range keys {
				s, ok := vals[i].(string)
				if !ok {
					continue
				}
				n, err1 := strconv.ParseUint(strings.TrimPrefix(k, lastActivePrefix), 10, 64)
				ts, err2 := strconv.ParseInt(s, 10, 64)
				if err1 == nil && err2 == nil {
					out[uint(n)] = ts
				}
			}
		}
		if next == 0 {
			break
		}
		cursor = next
	}
	return out, nil
}

// OnlineIDs returns the ids of everyone whose app is open right now. Ids only -
// who may see whom is decided by the screens that already list those people.
func OnlineIDs() ([]uint, error) {
	ids := []uint{}
	client := database.GetRedisClient()
	if client == nil {
		return ids, nil
	}
	ctx := context.Background()
	var cursor uint64
	for {
		keys, next, err := client.Scan(ctx, cursor, keyPrefix+"*", 200).Result()
		if err != nil {
			return ids, err
		}
		for _, k := range keys {
			if n, err := strconv.ParseUint(strings.TrimPrefix(k, keyPrefix), 10, 64); err == nil {
				ids = append(ids, uint(n))
			}
		}
		if next == 0 {
			break
		}
		cursor = next
	}
	return ids, nil
}

// OnlineSet is OnlineIDs as a lookup, for marking a list of people.
func OnlineSet() map[uint]bool {
	set := map[uint]bool{}
	ids, _ := OnlineIDs()
	for _, id := range ids {
		set[id] = true
	}
	return set
}

// OnlineSetChecked is OnlineSet that also says whether the answer can be trusted:
// ok is false when Redis is missing or the lookup failed, in which case the set
// must not be used to conclude that someone is NOT online.
func OnlineSetChecked() (set map[uint]bool, ok bool) {
	if database.GetRedisClient() == nil {
		return map[uint]bool{}, false
	}
	ids, err := OnlineIDs()
	if err != nil {
		return nil, false
	}
	set = map[uint]bool{}
	for _, id := range ids {
		set[id] = true
	}
	return set, true
}