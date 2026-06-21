package main

import (
	"context"
	"fmt"
	stdlog "log"
	"ticpin-backend/cache"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	cache.InitRedis()

	rc := cache.GetRedisClient()
	if rc == nil {
		stdlog.Fatal("Could not connect to Redis client")
	}

	ctx := context.Background()
	status, err := rc.FlushAll(ctx).Result()
	if err != nil {
		stdlog.Fatalf("Failed to flush Redis: %v", err)
	}

	fmt.Printf("Redis flushed: %s\n", status)
}
