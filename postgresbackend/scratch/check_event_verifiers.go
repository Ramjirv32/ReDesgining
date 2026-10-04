package main

import (
	"fmt"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB error: %v\n", err)
		return
	}

	// Search for event named "final-test"
	var event struct {
		ID   string
		Name string
	}
	config.DB.Table("events").Where("name ILIKE ?", "%final-test%").First(&event)

	if event.ID == "" {
		fmt.Println("No event found with name containing 'final-test'")
		return
	}

	fmt.Printf("Found event: %s (ID: %s)\n", event.Name, event.ID)

	// Get verifier details for this event
	var verifiers []struct {
		Phone  string
		Gate   string
		Role   string
		Active bool
	}
	config.DB.Table("verifier_event_assignments").
		Where("event_id = ? AND is_active = ?", event.ID, true).
		Find(&verifiers)

	fmt.Printf("\nEvent '%s' has %d active verifiers:\n", event.Name, len(verifiers))
	for _, v := range verifiers {
		fmt.Printf("  Phone: %s | Gate: %s | Role: %s\n", v.Phone, v.Gate, v.Role)
	}
}
