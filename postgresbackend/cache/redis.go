package cache

import (
	"context"
	"crypto/tls"
	"fmt"
	"net/url"
	"os"
	"regexp"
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

var passwordDSNPattern = regexp.MustCompile(`(?i)(password\s*=\s*)(?:'[^']*'|"[^"]*"|[^\s]+)`)

func redactDatabaseURI(uri string) string {
	if parsed, err := url.Parse(uri); err == nil && parsed.Scheme != "" && parsed.User != nil {
		uri = parsed.Redacted()
	}
	return passwordDSNPattern.ReplaceAllString(uri, `${1}[REDACTED]`)
}

func init() {
	// Read Redis timeout from env, default to 2 seconds
	timeoutStr := os.Getenv("REDIS_TIMEOUT_MS")
	if timeoutStr == "" {
		timeoutStr = "2000"
	}
	timeoutMs, _ := strconv.Atoi(timeoutStr)
	redisTimeout = time.Duration(timeoutMs) * time.Millisecond
}

// createRedisClient attempts to parse and ping a Redis host configuration
func createRedisClient(host, port, password string) (redis.UniversalClient, bool) {
	if host == "" {
		host = "localhost"
	}
	if port == "" {
		port = "6379"
	}
	if strings.Contains(host, ":") {
		parts := strings.Split(host, ":")
		host = parts[0]
		if len(parts) > 1 && parts[1] != "" {
			port = parts[1]
		}
	}

	scheme := "redis"
	if strings.Contains(host, "redis.azure.net") || port == "6380" || port == "10000" {
		scheme = "rediss"
	}
	redisURL := fmt.Sprintf("%s://%s:%s/0", scheme, host, port)
	if password != "" {
		redisURL = fmt.Sprintf("%s://:%s@%s:%s/0", scheme, password, host, port)
	}

	opt, err := redis.ParseURL(redisURL)
	if err != nil {
		return nil, false
	}

	opt.PoolSize = 100
	opt.MinIdleConns = 20
	opt.DialTimeout = 5 * time.Second
	opt.ReadTimeout = 3 * time.Second
	opt.WriteTimeout = 3 * time.Second

	var client redis.UniversalClient
	isCluster := strings.Contains(opt.Addr, "redis.azure.net") || strings.Contains(opt.Addr, "cache.amazonaws.com") || strings.HasSuffix(opt.Addr, ":10000") || strings.HasSuffix(opt.Addr, ":6380")
	if isCluster {
		client = redis.NewClusterClient(&redis.ClusterOptions{
			Addrs:        []string{opt.Addr},
			Password:     opt.Password,
			PoolSize:     100,
			MinIdleConns: 20,
			TLSConfig:    &tls.Config{MinVersion: tls.VersionTLS12},
		})
	} else {
		client = redis.NewClient(opt)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if _, err := client.Ping(ctx).Result(); err != nil {
		client.Close()
		return nil, false
	}

	return client, true
}

// InitRedis attempts to connect to Redis.
// Order of priority: 1. Primary configured Redis (e.g. AWS) -> 2. Localhost Redis (localhost:6379) -> 3. In-memory cache
func InitRedis() {
	initOnce.Do(func() {
		redisHost := os.Getenv("REDIS_HOST")
		redisPort := os.Getenv("REDIS_PORT")
		redisPassword := os.Getenv("REDIS_PASSWORD")

		// 1. Try Primary configured Redis (e.g. AWS ElastiCache)
		client, ok := createRedisClient(redisHost, redisPort, redisPassword)
		if ok {
			redisClient = client
			isRedisConnected = true
			log.Info().Str("host", redisHost).Msg("Connected to primary Redis successfully")
		} else {
			// 2. Fallback to Localhost Redis if primary host is remote and failed
			if redisHost != "localhost" && redisHost != "127.0.0.1" && redisHost != "" {
				log.Warn().Str("primary_host", redisHost).Msg("Primary Redis unreachable, trying local Redis (localhost:6379)...")
				localClient, localOk := createRedisClient("localhost", "6379", "")
				if localOk {
					redisClient = localClient
					isRedisConnected = true
					log.Info().Msg("Connected to Localhost Redis (localhost:6379) successfully")
				}
			}
		}

		if !isRedisConnected {
			log.Error().Msg("Redis connection failed (primary & local) – falling back to in-memory cache")
			return
		}

		// Start health-check goroutine with cancellable context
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

// TryAcquireWorkerLock tries to acquire a short-lived distributed lock for a periodic background worker across replicas.
// If Redis is unavailable, it returns true so single-node fallback continues.
func TryAcquireWorkerLock(workerName string, ttl time.Duration) bool {
	if !isRedisConnected || redisClient == nil {
		return true
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	ok, err := redisClient.SetNX(ctx, fmt.Sprintf("%s:worker_lock:%s", redisKeyPrefix, workerName), "locked", ttl).Result()
	if err != nil {
		return true
	}
	return ok
}

// GetRedisClient returns the underlying Redis client if connected, or nil if using in-memory fallback.
func GetRedisClient() redis.UniversalClient {
	if !isRedisConnected {
		return nil
	}
	return redisClient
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
		fmt.Printf("[Cache-Sync] Database change detected (Last: %q, Current: %q). Flushing Redis...\n", redactDatabaseURI(lastURI), redactDatabaseURI(dbURI))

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
