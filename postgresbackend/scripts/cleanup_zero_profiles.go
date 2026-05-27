// +build ignore

package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	godotenv.Load("../.env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal(err)
	}

	// Delete profiles with zeroed/empty userId
	res := config.DB.Where("user_id = ? OR user_id IS NULL OR user_id = ?", "", "").Delete(&models.Profile{})
	if res.Error != nil {
		log.Fatal(res.Error)
	}

	fmt.Printf("Deleted %d profiles with zeroed/empty userId.\n", res.RowsAffected)
}
