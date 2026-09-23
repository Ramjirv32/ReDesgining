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

	oldPAN := "DNKPR0517MM"
	newPAN := "DNKPR0517R"

	// Check if old PAN exists anywhere in organizer_verifications
	var countOld int64
	config.DB.Table("organizer_verifications").Where("pan_number = ?", oldPAN).Count(&countOld)

	var countNew int64
	config.DB.Table("organizer_verifications").Where("pan_number = ?", newPAN).Count(&countNew)

	fmt.Printf("Before/After check in organizer_verifications:\n")
	fmt.Printf(" - Records with old PAN (%s): %d\n", oldPAN, countOld)
	fmt.Printf(" - Records with new PAN (%s): %d\n", newPAN, countNew)

	if countOld > 0 {
		res := config.DB.Table("organizer_verifications").Where("pan_number = ?", oldPAN).Update("pan_number", newPAN)
		fmt.Printf("✅ Updated %d row(s) to %s in organizer_verifications\n", res.RowsAffected, newPAN)
	}

	// Also check organizer_setups pan column
	var countSetupsOld int64
	config.DB.Table("organizer_setups").Where("pan = ?", oldPAN).Count(&countSetupsOld)

	var countSetupsNew int64
	config.DB.Table("organizer_setups").Where("pan = ?", newPAN).Count(&countSetupsNew)

	fmt.Printf("Before/After check in organizer_setups:\n")
	fmt.Printf(" - Records with old PAN (%s): %d\n", oldPAN, countSetupsOld)
	fmt.Printf(" - Records with new PAN (%s): %d\n", newPAN, countSetupsNew)

	if countSetupsOld > 0 {
		res := config.DB.Table("organizer_setups").Where("pan = ?", oldPAN).Update("pan", newPAN)
		fmt.Printf("✅ Updated %d row(s) to %s in organizer_setups\n", res.RowsAffected, newPAN)
	}

	// Print details of modified records
	type Verif struct {
		ID            string `gorm:"column:id"`
		OrganizerID   string `gorm:"column:organizer_id"`
		PANNumber     string `gorm:"column:pan_number"`
		EntityName    string `gorm:"column:entity_name"`
	}
	var verifs []Verif
	config.DB.Table("organizer_verifications").Where("pan_number = ?", newPAN).Find(&verifs)
	for _, v := range verifs {
		fmt.Printf("📌 Verif Record: ID=%s | OrgID=%s | EntityName=%s | PAN=%s\n", v.ID, v.OrganizerID, v.EntityName, v.PANNumber)
	}
}
