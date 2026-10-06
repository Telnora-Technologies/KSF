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
)

// Beat records that the person's app is open right now.
func Beat(userID uint) error {
	client := database.GetRedisClient()
	if client == nil || userID == 0 {
		return nil
	}
	return client.Set(context.Background(), keyPrefix+strconv.FormatUint(uint64(userID), 10), time.Now().Unix(), OnlineWindow).Err()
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