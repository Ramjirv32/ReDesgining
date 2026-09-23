package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB error: %v\n", err)
		return
	}

	var orgs []models.Organizer
	config.DB.Where("email LIKE ?", "%succes%").Find(&orgs)

	fmt.Println("=== SUCCESS EVENTS ORGANIZERS IN DB ===")
	for _, o := range orgs {
		fmt.Printf("ID: %s | Name: %q | Email: %q | BackupID: %q | BackupType: %q | CreatedAt: %s\n",
			o.ID, o.Name, o.Email, o.BackupIdentifier, o.BackupType, o.CreatedAt.Format("2006-01-02 15:04"))

		var profs []models.OrganizerProfile
		config.DB.Where("organizer_id = ?", o.ID).Find(&profs)
		for _, p := range profs {
			fmt.Printf("   -> Profile: ID=%s Name=%q\n", p.ID, p.Name)
		}

		var setups []models.OrganizerSetup
		config.DB.Where("organizer_id = ?", o.ID).Find(&setups)
		for _, s := range setups {
			fmt.Printf("   -> Setup: ID=%s Cat=%s Holder=%q PANName=%q Sign=%t\n",
				s.ID, s.Category, s.AccountHolder, s.PANName, s.Signature != "")
		}

		var events []models.Event
		config.DB.Where("organizer_id = ?", o.ID).Find(&events)
		for _, e := range events {
			fmt.Printf("   -> Event: ID=%s Name=%q Status=%s\n", e.ID, e.Name, e.Status)
		}
		fmt.Println("--------------------------------------------------------------------------------")
	}
}
