package stats

import (
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
)

func GetStats(c *fiber.Ctx) error {
	var orgCount, setupCount int64
	config.DB.Model(&models.Organizer{}).Count(&orgCount)
	config.DB.Model(&models.OrganizerSetup{}).Count(&setupCount)

	return c.JSON(fiber.Map{
		"total_organizers": orgCount,
		"total_setups":     setupCount,
	})
}
