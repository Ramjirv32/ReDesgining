// +build ignore

package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/joho/godotenv"
)

func main() {
	godotenv.Load("../.env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal(err)
	}

	fifteenMinutesAgo := time.Now().Add(-15 * time.Minute)

	// Case 1: Locks with created_at older than 15 mins
	res1 := config.DB.Where("created_at < ?", fifteenMinutesAgo).Delete(&models.SlotLock{})
	if res1.Error != nil {
		log.Printf("Error deleting old timed locks: %v", res1.Error)
	} else {
		fmt.Printf("Cleaned up %d timed stale locks\n", res1.RowsAffected)
	}

	// Case 2: Locks MISSING created_at (null values)
	res2 := config.DB.Where("created_at IS NULL").Delete(&models.SlotLock{})
	if res2.Error != nil {
		log.Printf("Error deleting untimed stale locks: %v", res2.Error)
	} else {
		fmt.Printf("Cleaned up %d untimed stale locks\n", res2.RowsAffected)
	}

	fmt.Println("Cleanup complete.")
}
