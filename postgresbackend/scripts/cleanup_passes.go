// +build ignore

package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	err := godotenv.Load("../.env")
	if err != nil {
		log.Fatal("Error loading .env file")
	}

	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal(err)
	}

	res := config.DB.Where("1 = 1").Delete(&models.TicpinPass{})
	if res.Error != nil {
		log.Fatalf("Failed to delete passes: %v", res.Error)
	}

	fmt.Printf("Successfully deleted %d passes\n", res.RowsAffected)
	os.Exit(0)
}
