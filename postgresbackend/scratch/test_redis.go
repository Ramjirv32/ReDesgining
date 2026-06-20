package main

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

func main() {
	host := "ticpinredis6658.centralindia.redis.azure.net"
	port := "10000"
	pass := "HRF6VLclOg2hY3g9Swwqoycwd0cC9XJJPAZCAHdSLR8="

	// Test rediss:// (TLS)
	urlTLS := fmt.Sprintf("rediss://:%s@%s:%s/0", pass, host, port)
	optTLS, err := redis.ParseURL(urlTLS)
	if err != nil {
		fmt.Printf("Parse TLS error: %v\n", err)
	} else {
		client := redis.NewClient(optTLS)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		res, err := client.Ping(ctx).Result()
		cancel()
		if err != nil {
			fmt.Printf("PING TLS error: %v\n", err)
		} else {
			fmt.Printf("PING TLS success: %s\n", res)
		}
	}

	// Test redis:// (non-TLS)
	urlNormal := fmt.Sprintf("redis://:%s@%s:%s/0", pass, host, port)
	optNormal, err := redis.ParseURL(urlNormal)
	if err != nil {
		fmt.Printf("Parse normal error: %v\n", err)
	} else {
		client := redis.NewClient(optNormal)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		res, err := client.Ping(ctx).Result()
		cancel()
		if err != nil {
			fmt.Printf("PING normal error: %v\n", err)
		} else {
			fmt.Printf("PING normal success: %s\n", res)
		}
	}
}
