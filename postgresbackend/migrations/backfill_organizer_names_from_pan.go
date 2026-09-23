package migrations

import (
	"fmt"
	"log"

	"ticpin-backend/models"
	"gorm.io/gorm"
)

// BackfillOrganizerNamesFromPAN updates organizers' names from their PAN card data
// Run this to fix already-created organizers showing "Unnamed Organizer"
func BackfillOrganizerNamesFromPAN(db *gorm.DB) error {
	log.Println("[Migration] Starting: Backfill organizer names from PAN card data")

	// Get all organizers with empty or default names
	var organizers []models.Organizer
	if err := db.Where("(name IS NULL OR name = '' OR name = 'Unnamed Organizer' OR name = 'New Organizer')").
		Find(&organizers).Error; err != nil {
		return fmt.Errorf("failed to fetch organizers: %w", err)
	}

	updated := 0
	for _, org := range organizers {
		// Try to find PAN name from organizer_setups
		var setup models.OrganizerSetup
		err := db.Where("organizer_id = ?", org.ID).
			Order("updated_at DESC").
			First(&setup).Error

		if err == nil && (setup.VerifiedName != "" || setup.PANName != "") {
			newName := setup.VerifiedName
			if newName == "" {
				newName = setup.PANName
			}

			if err := db.Model(&org).Update("name", newName).Error; err != nil {
				log.Printf("[Migration] Failed to update organizer %s: %v\n", org.ID, err)
				continue
			}

			updated++
			log.Printf("[Migration] Updated organizer %s: %s -> %s\n", org.ID, org.Name, newName)
		}
	}

	log.Printf("[Migration] Completed: Backfilled %d organizer names from PAN card data\n", updated)
	return nil
}
