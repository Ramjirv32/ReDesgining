package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"github.com/joho/godotenv"
)

func main() {
	godotenv.Load("../.env")
	godotenv.Load(".env")
	config.InitConfig()
	config.ConnectDB()

	var orgs []models.Organizer
	config.DB.Select("category_status").Find(&orgs)
	
	uniqueCats := make(map[string]bool)
	for _, org := range orgs {
		for k := range org.CategoryStatus {
			uniqueCats[k] = true
		}
	}
	
	fmt.Println("Unique Categories in CategoryStatus:")
	for c := range uniqueCats {
		fmt.Println("-", c)
	}
}
