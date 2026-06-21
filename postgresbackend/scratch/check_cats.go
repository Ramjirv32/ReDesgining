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
	config.DB.Select("organizer_category").Find(&orgs)
	
	uniqueCats := make(map[string]bool)
	for _, org := range orgs {
		for _, c := range org.OrganizerCategory {
			uniqueCats[c] = true
		}
	}
	
	fmt.Println("Unique Categories in DB:")
	for c := range uniqueCats {
		fmt.Println("-", c)
	}
}
