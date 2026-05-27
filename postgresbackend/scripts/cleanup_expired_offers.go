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

	cutoffDate := time.Now().AddDate(0, 0, -1)

	log.Printf("Starting cleanup of offers/coupons expired before: %s", cutoffDate.Format("2006-01-02 15:04:05"))

	// Delete expired offers
	res1 := config.DB.Where("valid_until < ? AND is_active = ?", cutoffDate, true).Delete(&models.EventOffer{})
	if res1.Error != nil {
		log.Printf("Error deleting expired offers: %v", res1.Error)
	} else {
		log.Printf("Offers cleanup: %d deleted", res1.RowsAffected)
	}

	// Delete expired coupons
	res2 := config.DB.Where("valid_until < ? AND is_active = ?", cutoffDate, true).Delete(&models.Coupon{})
	if res2.Error != nil {
		log.Printf("Error deleting expired coupons: %v", res2.Error)
	} else {
		log.Printf("Coupons cleanup: %d deleted", res2.RowsAffected)
	}

	log.Println("Cleanup completed")
}
