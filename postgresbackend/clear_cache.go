package main

import (
	"fmt"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/services/organizer/gatecontrol"
	"os"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	cache.InitRedis()
	
	organizerID := "af4a0813-b730-48ff-a030-3f426003851c"
	eventID := "95c4f2e0-a24e-41c7-8d9b-f196d6432161"
	
	gatecontrol.InvalidateGateCache(organizerID, eventID)
	fmt.Println("Successfully invalidated Redis cache for Gate Control.")
	os.Exit(0)
}
