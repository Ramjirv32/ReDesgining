package main

import (
	"fmt"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
)

func main() {
	config.InitConfig()
	cache.InitRedis()

	fmt.Println("Stats before:", cache.GlobalCache.Stats())

	cache.GlobalCache.Set("resp:test1", `{"hello":"world"}`, 60*time.Second)

	val, found := cache.GlobalCache.Get("resp:test1")
	fmt.Printf("Get result: found=%v, val=%v (type=%T)\n", found, val, val)

	fmt.Println("Stats after:", cache.GlobalCache.Stats())
}
