package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Failed to connect to DB: %v", err)
	}

	db := config.DB

	targetOrgID := "b5d1119e-b482-4306-b14e-598a5e01708e" // existing ramjib929@gmail.com row

	tables := []string{"organizer_profiles", "organizer_setups", "events", "plays", "dinings", "bookings", "verifiers", "gates"}
	for _, t := range tables {
		var cnt int64
		db.Table(t).Where("organizer_id = ?", targetOrgID).Count(&cnt)
		fmt.Printf("Table [%s] count for %s: %d\n", t, targetOrgID, cnt)
	}
}
