package database

import (
	"context"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/go-redis/redis/v8"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
)

var dbInstance *gorm.DB
var redisClientInstance *redis.Client

// GetDB retrieves the database connection instance
func GetDB() *gorm.DB {
	return dbInstance
}

// SetTestDB sets a test database instance (for testing purposes only)
func SetTestDB(testDB *gorm.DB) {
	dbInstance = testDB
}

// GetRedisClient retrieves the redis connection instance
func GetRedisClient() *redis.Client {
	return redisClientInstance
}

// ConnectDB connects to the database
func ConnectDB() {

	// Construct the connection string
	con := fmt.Sprintf("%s:%s@tcp(%s)/%s?charset=utf8mb4&parseTime=True&loc=Local",
		os.Getenv("DB_USER"),
		os.Getenv("DB_PASSWORD"),
		os.Getenv("DB_HOST"),
		os.Getenv("DB_NAME"))

	// Connect to the database
	// G8b: CreateBatchSize makes GORM split a `Create(&slice)` call into
	// several INSERTs of at most this many rows each, instead of one INSERT
	// holding every row's values. Unset (the default before this), a single
	// bulk insert past ~7,280 rows (e.g. broadcasting a notification to
	// "Everyone" once the organisation grows past that many active people)
	// hit MySQL's own hard ceiling on how many bound values one statement
	// can hold - not a missing batching step exactly, but the practical
	// effect was the same, and this fixes it everywhere in the app a bulk
	// create like that happens, not just broadcasts.
	db, err := gorm.Open(mysql.Open(con), &gorm.Config{CreateBatchSize: 1000})
	if err != nil {
		panic("failed to connect database")
	}
	fmt.Println("Connected to database")
	dbInstance = db
}

// connect redis
func ConnectRedis() {

	// G7b: session tokens are used as the literal Redis key, so an
	// unauthenticated Redis connection meant anyone who could reach the
	// Redis port could read every live session. REDIS_USER/REDIS_PASSWORD
	// were already present in .env.example but never actually wired up -
	// this makes them real. Left blank (as in a fresh local dev setup with
	// no password set on the Redis server itself), this is a no-op, exactly
	// as before.
	client := redis.NewClient(&redis.Options{
		Addr:         os.Getenv("REDIS_ADDR"),
		Username:     os.Getenv("REDIS_USER"),
		Password:     os.Getenv("REDIS_PASSWORD"),
		DialTimeout:  time.Second * 30,
		ReadTimeout:  time.Second * 30,
		WriteTimeout: time.Second * 30,
	})

	// Ping the Redis server to test the connection
	_, err := client.Ping(context.Background()).Result()
	if err != nil {
		log.Println("error connecting to redis instance, app will not start", err)
		panic("failed to connect redis")
	}
	fmt.Println("Connected to redis")
	redisClientInstance = client
}
