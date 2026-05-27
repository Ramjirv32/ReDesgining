package cache

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"
)

var (
	redisClient       *redis.Client
	isRedisConnected  bool
	redisTimeout      time.Duration
	redisHealthTicker *time.Ticker
)

func init() {
	// Read Redis timeout from env, default to 2 seconds
	timeoutStr := os.Getenv("REDIS_TIMEOUT_MS")
	if timeoutStr == "" {
		timeoutStr = "2000"
	}
	timeoutMs, _ := strconv.Atoi(timeoutStr)
	redisTimeout = time.Duration(timeoutMs) * time.Millisecond
}

// InitRedis attempts to connect to Redis. If it fails, caching falls back to in-memory.
func InitRedis() {
	redisURL := os.Getenv("REDIS_URL")
	if redisURL == "" {
		redisHost := os.Getenv("REDIS_HOST")
		if redisHost == "" {
			redisHost = "localhost"
		}
		redisPort := os.Getenv("REDIS_PORT")
		if redisPort == "" {
			redisPort = "6379"
		}
		redisPassword := os.Getenv("REDIS_PASSWORD")
		redisURL = fmt.Sprintf("redis://:%s@%s:%s/0", redisPassword, redisHost, redisPort)
		if redisPassword == "" {
			redisURL = fmt.Sprintf("redis://%s:%s/0", redisHost, redisPort)
		}
	}

	opt, err := redis.ParseURL(redisURL)
	if err != nil {
		fmt.Printf("Failed to parse Redis URL: %v. Falling back to memory cache.\n", err)
		isRedisConnected = false
		return
	}

	redisClient = redis.NewClient(opt)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	_, err = redisClient.Ping(ctx).Result()
	if err != nil {
		fmt.Printf("Redis connection failed: %v. Falling back to memory cache.\n", err)
		isRedisConnected = false
	} else {
		fmt.Println("Connected to Redis successfully.")
		isRedisConnected = true
		// Start health check loop after successful connection
		go startRedisHealthCheck()
	}
}

// startRedisHealthCheck periodically verifies Redis connectivity
func startRedisHealthCheck() {
	redisHealthTicker = time.NewTicker(30 * time.Second)
	defer redisHealthTicker.Stop()

	for range redisHealthTicker.C {
		if !isRedisConnected {
			// Try to reconnect if currently disconnected
			ctx, cancel := context.WithTimeout(context.Background(), redisTimeout)
			_, err := redisClient.Ping(ctx).Result()
			cancel()
			if err == nil {
				fmt.Println("✓ Redis reconnected successfully")
				isRedisConnected = true
			}
		} else {
			// Verify existing connection
			ctx, cancel := context.WithTimeout(context.Background(), redisTimeout)
			_, err := redisClient.Ping(ctx).Result()
			cancel()
			if err != nil {
				fmt.Printf("✗ Redis health check failed: %v. Switching to memory cache.\n", err)
				isRedisConnected = false
			}
		}
	}
}

// CheckAndFlushOnDBChange compares current Database URI against the sys:last_db_uri key in Redis.
// If it is different or doesn't exist, it flushes Redis cache and updates the key.
func CheckAndFlushOnDBChange(dbURI string) {
	if !isRedisConnected || redisClient == nil {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), redisTimeout)
	defer cancel()

	lastURI, err := redisClient.Get(ctx, "sys:last_db_uri").Result()
	if err == redis.Nil || lastURI != dbURI {
		fmt.Printf("[Cache-Sync] Database change detected (Last: %q, Current: %q). Flushing Redis...\n", lastURI, dbURI)
		
		flushErr := redisClient.FlushDB(ctx).Err()
		if flushErr != nil {
			fmt.Printf("[Cache-Sync] Error flushing Redis: %v\n", flushErr)
		} else {
			fmt.Println("[Cache-Sync] Redis database flushed successfully.")
		}

		setErr := redisClient.Set(ctx, "sys:last_db_uri", dbURI, 0).Err()
		if setErr != nil {
			fmt.Printf("[Cache-Sync] Error saving new Database URI in Redis: %v\n", setErr)
		}
	} else {
		fmt.Println("[Cache-Sync] Database URI matches sys:last_db_uri. Serving cache normally.")
	}
}
