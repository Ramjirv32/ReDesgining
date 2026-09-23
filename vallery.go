package main

import (
	"context"
	"crypto/tls"
	"fmt"
	"log"

	"github.com/redis/go-redis/v9"
	"github.com/valkey-io/valkey-go"
)

// Option 1: Valkey Client (github.com/valkey-io/valkey-go)
func connectWithValkey() {
	client, err := valkey.NewClient(valkey.ClientOption{
		InitAddress: []string{"ticpin-s0ghmk.serverless.aps2.cache.amazonaws.com:6379"},
		TLSConfig: &tls.Config{
			MinVersion: tls.VersionTLS12,
		},
	})
	if err != nil {
		log.Fatalf("Valkey connection failed: %v", err)
	}
	defer client.Close()

	ctx := context.Background()

	// Set key
	if err := client.Do(ctx, client.B().Set().Key("key").Value("value").Build()).Error(); err != nil {
		log.Fatalf("Valkey SET error: %v", err)
	}
	fmt.Println("Valkey SET: OK")

	// Get key
	val, err := client.Do(ctx, client.B().Get().Key("key").Build()).ToString()
	if err != nil {
		log.Fatalf("Valkey GET error: %v", err)
	}
	fmt.Printf("Valkey GET: %s\n", val)
}

// Option 2: Go-Redis Cluster Client (github.com/redis/go-redis/v9)
func connectWithGoRedis() {
	ctx := context.Background()

	rdb := redis.NewClusterClient(&redis.ClusterOptions{
		Addrs: []string{"ticpin-s0ghmk.serverless.aps2.cache.amazonaws.com:6379"},
		TLSConfig: &tls.Config{
			MinVersion: tls.VersionTLS12,
		},
	})
	defer rdb.Close()

	// Set key
	if err := rdb.Set(ctx, "key", "value", 0).Err() ; err != nil {
		log.Fatalf("go-redis SET error: %v", err)
	}
	fmt.Println("go-redis SET: OK")

	// Get key
	val, err := rdb.Get(ctx, "key").Result()
	if err != nil {
		log.Fatalf("go-redis GET error: %v", err)
	}
	fmt.Printf("go-redis GET: %s\n", val)
}

func main() {
	fmt.Println("Connecting to AWS ElastiCache Valkey/Redis via Go...")

	// Choose either implementation:
	connectWithGoRedis()
	// connectWithValkey()
}
