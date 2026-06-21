package main

import (
	"fmt"
	"ticpin-backend/cache"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	cache.InitRedis()

	eventID := "95c4f2e0-a24e-41c7-8d9b-f196d6432161"

	cm := cache.NewCacheManager()
	// Delete the specific event entity cache
	cm.DeleteEntity("event", eventID)
	cm.DeleteEntity("event", "TESTING") // decoded name as ID if applicable
	
	// Invalidate all event-related lists
	cm.InvalidateEntityType("event")

	fmt.Println("Successfully cleared Redis/In-Memory Cache for event: " + eventID)
}
