package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load(".env")

	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	targetNewPAN := "DNKPR0517R"

	// 1. Update in organizer_setups
	res1 := config.DB.Table("organizer_setups").Where("pan LIKE 'DNKPR0517%'").Update("pan", targetNewPAN)
	fmt.Printf("✅ Updated %d row(s) in organizer_setups to '%s'\n", res1.RowsAffected, targetNewPAN)

	// 2. Update in organizer_verifications if pan_number matches
	res2 := config.DB.Table("organizer_verifications").Where("pan_number LIKE 'DNKPR0517%'").Update("pan_number", targetNewPAN)
	fmt.Printf("✅ Updated %d row(s) in organizer_verifications to '%s'\n", res2.RowsAffected, targetNewPAN)

	// Verify all records in organizer_setups
	var setups []map[string]interface{}
	config.DB.Table("organizer_setups").Where("pan = ?", targetNewPAN).Find(&setups)
	fmt.Printf("\nVerification: Found %d row(s) in organizer_setups with PAN '%s':\n", len(setups), targetNewPAN)
	for _, s := range setups {
		fmt.Printf(" - Setup ID: %v | Org ID: %v | Category: %v | Updated PAN: %v\n", s["id"], s["organizer_id"], s["category"], s["pan"])
	}
}
