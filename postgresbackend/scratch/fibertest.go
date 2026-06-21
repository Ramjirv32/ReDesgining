package main

import (
	"bytes"
	"fmt"
	"net/http/httptest"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
)

func main() {
	app := fiber.New()

	app.Put("/test", func(c *fiber.Ctx) error {
		var body models.Event
		if err := c.BodyParser(&body); err != nil {
			return c.Status(400).SendString(err.Error())
		}
		
		fmt.Printf("Parsed TicketOpenDate: %v\n", body.TicketOpenDate)
		fmt.Printf("Parsed TicketCloseDate: %v\n", body.TicketCloseDate)
		return c.SendString("OK")
	})

	payload := []byte(`{
		"ticket_open_date": "2026-06-25T10:00:00.000Z",
		"ticket_close_date": "2026-06-26T10:00:00Z"
	}`)

	req := httptest.NewRequest("PUT", "/test", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")

	resp, _ := app.Test(req)
	fmt.Printf("Response Status: %d\n", resp.StatusCode)
}
