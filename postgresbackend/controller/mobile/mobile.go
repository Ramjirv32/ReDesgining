package mobile

import (
	"fmt"
	"strings"
	"ticpin-backend/config"
	eventctrl "ticpin-backend/controller/event"
	"ticpin-backend/models"
	mobileservice "ticpin-backend/services/mobile"

	"github.com/gofiber/fiber/v2"
)

func GetMobileHomeData(c *fiber.Ctx) error {
	events, dinings, plays, err := mobileservice.GetHomeData()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	if eventList, ok := events.([]models.Event); ok {
		for i := range eventList {
			eventctrl.RedactPrivateEventFields(&eventList[i])
			eventctrl.CompactPublicEventListFields(&eventList[i])
		}
		events = eventList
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
	date := c.Query("date")
	artist := c.Query("artist")
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	events, nextCursor, err := mobileservice.GetEvents(category, city, date, artist, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	if eventList, ok := events.([]models.Event); ok {
		for i := range eventList {
			eventctrl.RedactPrivateEventFields(&eventList[i])
			eventctrl.CompactPublicEventListFields(&eventList[i])
		}
		events = eventList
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
		if err.Error() == "invalid Indian mobile number" {
			return c.Status(400).JSON(fiber.Map{"error": "Please enter a valid 10-digit Indian mobile number"})
		}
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
		return c.Status(401).JSON(fiber.Map{"error": otpErrorMessage(err)})
	}

	if err := config.SetUserAuthCookies(c, u.ID, u.Phone, ""); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to set session"})
	}

	// Native clients cannot read the HttpOnly session cookie reliably, so the
	// signed JWT is also returned in the body for Authorization: Bearer use.
	sessionToken, err := config.GenerateUserToken(u.ID, u.Phone)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to issue session token"})
	}

	return c.JSON(fiber.Map{
		"message":       "logged in successfully",
		"user":          u,
		"id":            u.ID,
		"phone":         u.Phone,
		"name":          u.Name,
		"session_token": sessionToken,
	})
}

// otpErrorMessage turns the OTP service's internal errors into messages a mobile
// user can act on, without leaking storage details.
func otpErrorMessage(err error) string {
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "expired"):
		return "This OTP has expired. Please request a new one."
	case strings.Contains(msg, "invalid otp"), strings.Contains(msg, "invalid token"):
		return "That code is incorrect. Please check and try again."
	case strings.Contains(msg, "not found"):
		return "We couldn't find an OTP for this number. Please request a new one."
	default:
		return "We couldn't verify that code. Please request a new OTP and try again."
	}
}
