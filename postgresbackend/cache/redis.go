package cache

import (
	"context"
	"crypto/tls"
	"fmt"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
	"github.com/rs/zerolog/log"
)

var (
	redisClient       redis.UniversalClient
	isRedisConnected  bool
	redisTimeout      time.Duration
	redisHealthTicker *time.Ticker
	healthCtxCancel   context.CancelFunc // cancels health‑check goroutine
	initOnce          sync.Once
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
	// Ensure the init block runs only once, but allow retry on subsequent calls
	initOnce.Do(func() {
		// Build the Redis URL from env vars if not supplied directly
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
			// Allow host:port syntax in REDIS_HOST
			if strings.Contains(redisHost, ":") {
				parts := strings.Split(redisHost, ":")
				redisHost = parts[0]
				if len(parts) > 1 && parts[1] != "" {
					redisPort = parts[1]
				}
			}
			redisPassword := os.Getenv("REDIS_PASSWORD")

			scheme := "redis"
			if strings.Contains(redisHost, "redis.azure.net") || redisPort == "6380" || redisPort == "10000" {
				scheme = "rediss"
			}
			if redisPassword != "" {
				redisURL = fmt.Sprintf("%s://:%s@%s:%s/0", scheme, redisPassword, redisHost, redisPort)
			} else {
				redisURL = fmt.Sprintf("%s://%s:%s/0", scheme, redisHost, redisPort)
			}
		}

		opt, err := redis.ParseURL(redisURL)
		if err != nil {
			log.Error().Err(err).Msg("Failed to parse Redis URL – falling back to in‑memory cache")
			isRedisConnected = false
			return
		}

		// Detect Azure managed Redis (cluster) vs single node
		isCluster := strings.Contains(opt.Addr, "redis.azure.net") || strings.HasSuffix(opt.Addr, ":10000") || strings.HasSuffix(opt.Addr, ":6380")
		if isCluster {
			redisClient = redis.NewClusterClient(&redis.ClusterOptions{
				Addrs:     []string{opt.Addr},
				Password:  opt.Password,
				TLSConfig: &tls.Config{InsecureSkipVerify: true},
			})
		} else {
			redisClient = redis.NewClient(opt)
		}

		// Initial ping to verify connectivity
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if _, err = redisClient.Ping(ctx).Result(); err != nil {
			log.Error().Err(err).Msg("Redis connection failed – falling back to in‑memory cache")
			isRedisConnected = false
			return
		}

		log.Info().Msg("Connected to Redis successfully")
		isRedisConnected = true

		// Start health‑check goroutine with cancellable context
		var healthCtx context.Context
		healthCtx, healthCtxCancel = context.WithCancel(context.Background())
		go startRedisHealthCheck(healthCtx)
	})
}

// startRedisHealthCheck periodically verifies Redis connectivity
func startRedisHealthCheck(ctx context.Context) {
	redisHealthTicker = time.NewTicker(30 * time.Second)
	defer redisHealthTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			// Graceful shutdown of health‑check loop
			log.Info().Msg("Redis health‑check goroutine stopped")
			return
		case <-redisHealthTicker.C:
			if !isRedisConnected || redisClient == nil {
				// Attempt reconnection
				reconCtx, cancel := context.WithTimeout(context.Background(), redisTimeout)
				_, err := redisClient.Ping(reconCtx).Result()
				cancel()
				if err == nil {
					log.Info().Msg("Redis reconnected successfully")
					isRedisConnected = true
				} else {
					log.Error().Err(err).Msg("Redis reconnection attempt failed")
				}
				continue
			}

			// Normal health check for an active connection
			healthCtx, cancel := context.WithTimeout(context.Background(), redisTimeout)
			_, err := redisClient.Ping(healthCtx).Result()
			cancel()
			if err != nil {
				log.Error().Err(err).Msg("Redis health check failed – falling back to in‑memory cache")
				isRedisConnected = false
			}
		}
	}
}

// StopHealthCheck can be called during application shutdown to clean up the goroutine.
func StopHealthCheck() {
	if healthCtxCancel != nil {
		healthCtxCancel()
	}
}

// ScanKeys scans keys in a cluster-safe manner across all masters if clustered, or normal scan if single node.
func ScanKeys(ctx context.Context, pattern string) ([]string, error) {
	var keys []string
	if !isRedisConnected || redisClient == nil {
		return nil, nil
	}

	if cc, ok := redisClient.(*redis.ClusterClient); ok {
		err := cc.ForEachMaster(ctx, func(ctx context.Context, client *redis.Client) error {
			var cursor uint64
			for {
				var nodeKeys []string
				var scanErr error
				nodeKeys, cursor, scanErr = client.Scan(ctx, cursor, pattern, 100).Result()
				if scanErr != nil {
					return scanErr
				}
				if len(nodeKeys) > 0 {
					keys = append(keys, nodeKeys...)
				}
				if cursor == 0 {
					break
				}
			}
			return nil
		})
		if err != nil {
			return nil, err
		}
	} else {
		var cursor uint64
		for {
			var nodeKeys []string
			var err error
			nodeKeys, cursor, err = redisClient.Scan(ctx, cursor, pattern, 100).Result()
			if err != nil {
				return nil, err
			}
			if len(nodeKeys) > 0 {
				keys = append(keys, nodeKeys...)
			}
			if cursor == 0 {
				break
			}
		}
	}

	// De-duplicate keys from different cluster masters
	if len(keys) > 0 {
		seen := make(map[string]bool)
		var uniqueKeys []string
		for _, k := range keys {
			if !seen[k] {
				seen[k] = true
				uniqueKeys = append(uniqueKeys, k)
			}
		}
		return uniqueKeys, nil
	}
	return keys, nil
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

		// Delete only keys that belong to our namespace (tt:*)
		keys, scanErr := ScanKeys(ctx, fmt.Sprintf("%s:*", redisKeyPrefix))
		if scanErr != nil {
			fmt.Printf("[Cache-Sync] Scan error while flushing: %v\n", scanErr)
		} else if len(keys) > 0 {
			if delErr := redisClient.Del(ctx, keys...).Err(); delErr != nil {
				fmt.Printf("[Cache-Sync] Error deleting keys: %v\n", delErr)
			}
		}

		fmt.Println("[Cache-Sync] Namespaced Redis keys flushed successfully.")

		setErr := redisClient.Set(ctx, "sys:last_db_uri", dbURI, 0).Err()
		if setErr != nil {
			fmt.Printf("[Cache-Sync] Error saving new Database URI in Redis: %v\n", setErr)
		}
	} else {
		fmt.Println("[Cache-Sync] Database URI matches sys:last_db_uri. Serving cache normal.")
	}
}

// GetRedisClient returns the underlying Redis UniversalClient.
func GetRedisClient() redis.UniversalClient {
	return redisClient
}
