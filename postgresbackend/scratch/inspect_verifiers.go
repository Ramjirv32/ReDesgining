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

	fmt.Println("=== VERIFIERS TABLE IN DB ===")
	var verifiers []models.Verifier
	config.DB.Find(&verifiers)
	for _, v := range verifiers {
		fmt.Printf("Phone: %s | Name: %q | Gate: %q | OrganizerID: %s | EventID: %s | Password: %q | CreatedAt: %s\n",
			v.Phone, v.Name, v.Gate, v.OrganizerID, v.EventID, v.Password, v.CreatedAt.Format("2006-01-02 15:04"))
	}

	fmt.Println("\n=== GATES TABLE IN DB ===")
	var gates []models.Gate
	config.DB.Find(&gates)
	for _, g := range gates {
		fmt.Printf("ID: %s | Name: %q | OrganizerID: %s | CreatedAt: %s\n",
			g.ID, g.Name, g.OrganizerID, g.CreatedAt.Format("2006-01-02 15:04"))
	}

	fmt.Println("\n=== VERIFIED BOOKINGS IN DB ===")
	var vb []models.VerifiedBooking
	config.DB.Find(&vb)
	for _, b := range vb {
		fmt.Printf("ID: %d | BookingID: %s | EventName: %q | VerifiedBy: %s | Gate: %s | Status: %s\n",
			b.ID, b.BookingID, b.EventName, b.VerifiedBy, b.Gate, b.Status)
	}
}
