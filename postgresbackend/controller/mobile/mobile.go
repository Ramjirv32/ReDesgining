package mobile

import (
	"fmt"
	diningservice "ticpin-backend/services/dining"
	eventservice "ticpin-backend/services/event"
	offerservice "ticpin-backend/services/offer"
	playservice "ticpin-backend/services/play"

	"github.com/gofiber/fiber/v2"
)

func GetMobileHomeData(c *fiber.Ctx) error {
	events, _, err := eventservice.GetAll("", "", 10, "")
	if err != nil {
		events = nil
	}

	dinings, _, err := diningservice.GetAll("", 10, "")
	if err != nil {
		dinings = nil
	}

	plays, _, err := playservice.GetAll("", "approved", 10, "")
	if err != nil {
		plays = nil
	}

	return c.JSON(fiber.Map{
		"events":  events,
		"dinings": dinings,
		"plays":   plays,
	})
}

func GetEventDetails(c *fiber.Ctx) error {
	id := c.Params("id")
	event, err := eventservice.GetByID(id, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}

	offers, _ := offerservice.GetForEntity("event", event.ID)

	return c.JSON(fiber.Map{
		"event":  event,
		"offers": offers,
	})
}

func GetDiningDetails(c *fiber.Ctx) error {
	id := c.Params("id")
	fmt.Printf("Fetching mobile dining details for: %s\n", id)
	dining, err := diningservice.GetByID(id, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining not found"})
	}

	offers, _ := offerservice.GetForEntity("dining", dining.ID)

	return c.JSON(fiber.Map{
		"venue":  dining,
		"offers": offers,
	})
}

func GetPlayDetails(c *fiber.Ctx) error {
	id := c.Params("id")
	fmt.Printf("Fetching mobile play details for: %s\n", id)
	play, err := playservice.GetByID(id, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}

	offers, _ := offerservice.GetForEntity("play", play.ID)

	return c.JSON(fiber.Map{
		"play":   play,
		"offers": offers,
	})
}

func GetMobileEvents(c *fiber.Ctx) error {
	category := c.Query("category")
	city := c.Query("city")
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	events, nextCursor, err := eventservice.GetAll(category, city, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"events":      events,
		"next_cursor": nextCursor,
	})
}

func GetMobileDinings(c *fiber.Ctx) error {
	category := c.Query("category")
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	dinings, nextCursor, err := diningservice.GetAll(category, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"dinings":     dinings,
		"next_cursor": nextCursor,
	})
}

func GetMobilePlays(c *fiber.Ctx) error {
	category := c.Query("category")
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	plays, nextCursor, err := playservice.GetAll(category, "approved", limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"plays":       plays,
		"next_cursor": nextCursor,
	})
}
