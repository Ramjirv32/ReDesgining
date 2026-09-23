package mobile

import (
	"fmt"
	"strings"
	"ticpin-backend/config"
	mobileservice "ticpin-backend/services/mobile"

	"github.com/gofiber/fiber/v2"
)

func GetMobileHomeData(c *fiber.Ctx) error {
	events, dinings, plays, err := mobileservice.GetHomeData()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"events":  events,
		"dinings": dinings,
		"plays":   plays,
	})
}

func GetEventDetails(c *fiber.Ctx) error {
	id := c.Params("id")
	event, offers, err := mobileservice.GetEventDetails(id)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	return c.JSON(fiber.Map{
		"event":  event,
		"offers": offers,
	})
}

func GetEventChooseTickets(c *fiber.Ctx) error {
	id := c.Params("id")
	event, booked, offers, err := mobileservice.GetEventChooseTickets(id)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	return c.JSON(fiber.Map{
		"event":  event,
		"booked": booked,
		"offers": offers,
	})
}

func GetDiningDetails(c *fiber.Ctx) error {
	id := c.Params("id")
	fmt.Printf("Fetching mobile dining details for: %s\n", id)
	dining, offers, err := mobileservice.GetDiningDetails(id)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	return c.JSON(fiber.Map{
		"venue":  dining,
		"offers": offers,
	})
}

func GetPlayDetails(c *fiber.Ctx) error {
	id := c.Params("id")
	fmt.Printf("Fetching mobile play details for: %s\n", id)
	play, offers, err := mobileservice.GetPlayDetails(id)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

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

	events, nextCursor, err := mobileservice.GetEvents(category, city, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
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

	dinings, nextCursor, err := mobileservice.GetDinings(category, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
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

	plays, nextCursor, err := mobileservice.GetPlays(category, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"plays":       plays,
		"next_cursor": nextCursor,
	})
}

func SendOTP(c *fiber.Ctx) error {
	var req struct {
		Phone string `json:"phone"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if req.Phone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone is required"})
	}

	alreadySent, remaining, err := mobileservice.SendOTP(req.Phone)
	if err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			msg := strings.TrimPrefix(err.Error(), "cooldown:")
			return c.Status(429).JSON(fiber.Map{"error": msg})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"message":            "otp sent successfully",
		"already_sent":       alreadySent,
		"remaining_cooldown": remaining,
	})
}

func VerifyOTP(c *fiber.Ctx) error {
	var req struct {
		Token string `json:"token"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if req.Token == "" {
		return c.Status(400).JSON(fiber.Map{"error": "token is required"})
	}

	u, err := mobileservice.VerifyOTP(req.Token)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	if err := config.SetUserAuthCookies(c, u.ID, u.Phone, ""); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to set session"})
	}

	return c.JSON(fiber.Map{
		"message": "logged in successfully",
		"user":    u,
		"id":      u.ID,
		"phone":   u.Phone,
		"name":    u.Name,
	})
}
