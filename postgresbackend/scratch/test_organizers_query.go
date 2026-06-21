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

	vertical := "event" // Wait, frontend calls it `vertical=events` but DB might have `event`

	var orgs []models.Organizer
	query := config.DB.Model(&models.Organizer{})
	if vertical != "" {
		// Let's print the SQL error
		query = query.Where(
			"organizer_category @> ? OR category_status ->> ? = ?",
			fmt.Sprintf(`["%s"]`, vertical), vertical, "approved",
		)
	}

	if err := query.Find(&orgs).Error; err != nil {
		fmt.Println("Error:", err)
		return
	}

	fmt.Printf("Found %d organizers\n", len(orgs))
}
