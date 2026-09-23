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
	config.DB.Find(&orgs)

	fmt.Println("=== ORGANIZERS IN DB ===")
	for _, o := range orgs {
		fmt.Printf("ID: %s | Name: %q | Email: %q | Phone: %q | BackupID: %q | BackupType: %q | CreatedAt: %s\n",
			o.ID, o.Name, o.Email, o.Phone, o.BackupIdentifier, o.BackupType, o.CreatedAt.Format("2006-01-02 15:04"))

		var profs []models.OrganizerProfile
		config.DB.Where("organizer_id = ?", o.ID).Find(&profs)
		for _, p := range profs {
			fmt.Printf("   -> Profile: ID=%s Name=%q Phone=%q Address=%q\n", p.ID, p.Name, p.Phone, p.Address)
		}

		var setups []models.OrganizerSetup
		config.DB.Where("organizer_id = ?", o.ID).Find(&setups)
		for _, s := range setups {
			fmt.Printf("   -> Setup: ID=%s Cat=%s Holder=%q Bank=%q Acc=%q IFSC=%q PAN=%q PANName=%q Sign=%t AgreementURL=%q\n",
				s.ID, s.Category, s.AccountHolder, s.BankName, s.BankAccountNo, s.BankIfsc, s.PAN, s.PANName, s.Signature != "", s.AgreementPDFURL)
		}

		var events []models.Event
		config.DB.Where("organizer_id = ?", o.ID).Find(&events)
		for _, e := range events {
			fmt.Printf("   -> Event: ID=%s Name=%q Status=%s Date=%s\n", e.ID, e.Name, e.Status, e.Date)
		}
		fmt.Println("--------------------------------------------------------------------------------")
	}
}
