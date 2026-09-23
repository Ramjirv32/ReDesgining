package pass

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	passservice "ticpin-backend/services/pass"
	"time"

	"github.com/gofiber/fiber/v2"
)

func CreatePass(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	var req struct {
		UserID         string `json:"user_id"`
		OrderID        string `json:"order_id"`
		PaymentID      string `json:"payment_id"`
		Amount         int    `json:"amount"`
		DurationMonths int    `json:"duration_months"`
		Phone          string `json:"phone"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if req.UserID == "" || req.PaymentID == "" || req.OrderID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "user_id, payment_id, and order_id required"})
	}

	expiryDate := time.Now().AddDate(0, req.DurationMonths, 0)

	passDetails := models.TicpinPass{
		UserID:    req.UserID,
		PaymentID: req.PaymentID,
		Price:     float64(req.Amount),
		Status:    "active",
		StartDate: time.Now(),
		EndDate:   expiryDate,
		Benefits: models.PassBenefits{
			TurfBookings: models.BenefitCounter{
				Total:     2,
				Used:      0,
				Remaining: 2,
			},
			DiningVouchers: models.DiningVoucherBenefit{
				Total:     2,
				Used:      0,
				Remaining: 2,
				ValueEach: 250.0,
			},
			EventsDiscountActive: true,
		},
		Renewals:  []models.RenewalRecord{},
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	p, err := passservice.Apply(passDetails.UserID, req.PaymentID, req.Phone, req.OrderID, passDetails)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Failed to apply pass. Please verify request details."})
	}
	return c.Status(201).JSON(p)
}

func ApplyPass(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	var req struct {
		UserID    string `json:"user_id"`
		PaymentID string `json:"payment_id"`
		OrderID   string `json:"order_id"`
		Phone     string `json:"phone"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if req.UserID == "" || req.PaymentID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "user_id and payment_id required"})
	}

	details := models.TicpinPass{}

	p, err := passservice.Apply(req.UserID, req.PaymentID, req.Phone, req.OrderID, details)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Failed to apply pass. Please verify request details."})
	}
	return c.Status(201).JSON(p)
}

func GetPassByUser(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	p, err := passservice.GetActiveByUserID(c.Params("userId"))
	if err != nil {
		return c.Status(200).JSON(nil)
	}
	return c.JSON(p)
}

func GetLatestPassByUser(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	fmt.Printf("DEBUG: GetLatestPassByUser called for User: %s\n", c.Params("userId"))
	p, err := passservice.GetLatestByUserID(c.Params("userId"))
	if err != nil {
		fmt.Printf("DEBUG: GetLatestPassByUser error: %v\n", err)
		return c.Status(200).JSON(nil)
	}
	return c.JSON(p)
}

func RenewPass(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	var req struct {
		PaymentID string `json:"payment_id"`
		OrderID   string `json:"order_id"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if req.PaymentID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "payment_id required"})
	}

	p, err := passservice.Renew(c.Params("id"), req.PaymentID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Failed to renew pass. Please try again."})
	}
	return c.JSON(p)
}

func UseTurfBooking(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	p, err := passservice.UseTurfBooking(c.Params("id"))
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Failed to use turf booking benefit."})
	}
	return c.JSON(p)
}

func UseDiningVoucher(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	p, err := passservice.UseDiningVoucher(c.Params("id"))
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Failed to use dining voucher benefit."})
	}
	return c.JSON(p)
}

// CheckEmailExists validates if email already exists in user profiles
func CheckEmailExists(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(500).JSON(fiber.Map{"error": "database connection unavailable"})
	}
	email := c.Query("email")
	if email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email is required"})
	}

	var profileCount int64
	config.DB.Model(&models.Profile{}).Where("email = ?", email).Count(&profileCount)

	var orgCount int64
	config.DB.Model(&models.Organizer{}).Where("email = ?", email).Count(&orgCount)

	if profileCount > 0 || orgCount > 0 {
		return c.Status(409).JSON(fiber.Map{
			"exists": true,
			"error":  "email already registered",
		})
	}

	return c.JSON(fiber.Map{"exists": false})
}
