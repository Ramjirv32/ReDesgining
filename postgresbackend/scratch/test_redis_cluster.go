package main

import (
	"context"
	"crypto/tls"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

func main() {
	host := "ticpinredis6658.centralindia.redis.azure.net"
	port := "10000"
	pass := "HRF6VLclOg2hY3g9Swwqoycwd0cC9XJJPAZCAHdSLR8="

	addr := fmt.Sprintf("%s:%s", host, port)
	
	// Create Cluster Client with TLS configuration
	rdb := redis.NewClusterClient(&redis.ClusterOptions{
		Addrs:    []string{addr},
		Password: pass,
		TLSConfig: &tls.Config{
			InsecureSkipVerify: true,
		},
	})

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	pong, err := rdb.Ping(ctx).Result()
	if err != nil {
		fmt.Printf("Cluster PING error: %v\n", err)
		return
	}
	fmt.Printf("Cluster PING success: %s\n", pong)

	// Test writing and reading key
	err = rdb.Set(ctx, "sys:last_db_uri", "test-value", 0).Err()
	if err != nil {
		fmt.Printf("Cluster SET error: %v\n", err)
		return
	}
	fmt.Println("Cluster SET success!")

	val, err := rdb.Get(ctx, "sys:last_db_uri").Result()
	if err != nil {
		fmt.Printf("Cluster GET error: %v\n", err)
		return
	}
	fmt.Printf("Cluster GET success: %s\n", val)
}
