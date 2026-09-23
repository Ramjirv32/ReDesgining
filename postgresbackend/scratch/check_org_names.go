package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
)

func main() {
	config.LoadConfig()
	config.ConnectDB()

	var orgs []models.Organizer
	config.DB.Order("created_at desc").Limit(5).Find(&orgs)

	fmt.Println("=== Recent Organizers ===")
	for _, o := range orgs {
		fmt.Printf("ID: %s | Name: '%s' | Email: '%s' | Phone: '%s'\n", o.ID, o.Name, o.Email, o.Phone)
		var setups []models.OrganizerSetup
		config.DB.Where("organizer_id = ?", o.ID).Find(&setups)
		for _, s := range setups {
			fmt.Printf("   Setup Category: %s | PAN: %s | PANName: '%s' | VerifiedName: '%s' | AccountHolder: '%s'\n",
				s.Category, s.PAN, s.PANName, s.VerifiedName, s.AccountHolder)
		}
	}
}
