package shortlink

import (
	"ticpin-backend/config"
	"ticpin-backend/models"
	shortlinksvc "ticpin-backend/services/shortlink"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

func Resolve(c *fiber.Ctx) error {
	link, err := shortlinksvc.Resolve(c.Params("code"))
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "short link not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to resolve short link"})
	}

	var ev models.Event
	var city, venueName, imageURL string
	if err := config.DB.Select("name, city, venue_name, landscape_image_url, portrait_image_url").Where("id = ? OR slug = ?", link.EventID, link.EventSlug).First(&ev).Error; err == nil {
		city = ev.City
		venueName = ev.VenueName
		if ev.LandscapeImageURL != "" {
			imageURL = ev.LandscapeImageURL
		} else {
			imageURL = ev.PortraitImageURL
		}
	}

	return c.JSON(fiber.Map{
		"destination_url": link.DestinationURL,
		"short_code":      link.ShortCode,
		"short_url":       link.ShortURL,
		"event_name":      link.EventName,
		"city":            city,
		"venue_name":      venueName,
		"image_url":       imageURL,
	})
}

func GetOrCreateForEvent(c *fiber.Ctx) error {
	slugOrID := c.Params("id")
	if slugOrID == "" {
		slugOrID = c.Params("slug")
	}
	link, err := shortlinksvc.GetOrCreateForEvent(slugOrID)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(link)
}
