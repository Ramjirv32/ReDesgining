package admincoupon

import (
	"fmt"
	"strings"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	couponsvc "ticpin-backend/services/coupon"
	"ticpin-backend/utils"

	"github.com/google/uuid"
	"github.com/gofiber/fiber/v2"
)

func parseCouponDate(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}, nil
	}
	formats := []string{
		time.RFC3339,
		"2006-01-02T15:04:05Z07:00",
		"2006-01-02T15:04:05",
		"2006-01-02T15:04",
		"2006-01-02",
	}
	for _, f := range formats {
		if t, err := time.Parse(f, s); err == nil {
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("invalid date format: %s", s)
}

func CreateCoupon(c *fiber.Ctx) error {
	var input struct {
		Code          string   `json:"code" validate:"required"`
		Description   string   `json:"description"`
		Category      string   `json:"category" validate:"required,oneof=event play dining"`
		DiscountType  string   `json:"discount_type" validate:"required,oneof=percent flat"`
		DiscountValue float64  `json:"discount_value" validate:"required,gt=0"`
		UserIDs       []string `json:"user_ids"`
		EntityIDs     []string `json:"entity_ids"`
		IsPublic      bool     `json:"is_public"`
		ValidFrom     string   `json:"valid_from"`
		ValidUntil    string   `json:"valid_until"`
		MaxUses       int      `json:"max_uses"`
	}
	if err := utils.ParseAndValidate(c, &input); err != nil {
		return err
	}

	var userIDs []string
	for _, sid := range input.UserIDs {
		if sid == "" {
			continue
		}
		userIDs = append(userIDs, sid)
	}

	var validFrom, validUntil time.Time
	var err error
	if input.ValidFrom != "" {
		validFrom, err = parseCouponDate(input.ValidFrom)
		if err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "Invalid valid_from date format"})
		}
	}
	if input.ValidUntil != "" {
		validUntil, err = parseCouponDate(input.ValidUntil)
		if err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "Invalid valid_until date format"})
		}
	}

	coupon := models.Coupon{
		ID:            uuid.New().String(),
		Code:          input.Code,
		Description:   input.Description,
		Category:      input.Category,
		DiscountType:  input.DiscountType,
		DiscountValue: input.DiscountValue,
		UserIDs:       userIDs,
		EntityIDs:     input.EntityIDs,
		IsPublic:      input.IsPublic,
		ValidFrom:     validFrom,
		ValidUntil:    validUntil,
		MaxUses:       input.MaxUses,
		IsActive:      true,
		CreatedAt:     time.Now(),
	}

	if err := couponsvc.Create(&coupon); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("coupon")

	return c.Status(201).JSON(fiber.Map{"message": "coupon created", "coupon": coupon})
}

func ListCoupons(c *fiber.Ctx) error {
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	coupons, nextCursor, err := couponsvc.GetAll(limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{
		"data":        coupons,
		"next_cursor": nextCursor,
	})
}

func GetCouponsByCategory(c *fiber.Ctx) error {
	category := c.Params("category")
	if category != "event" && category != "play" && category != "dining" {
		return c.Status(400).JSON(fiber.Map{"error": "invalid category"})
	}
	userID := c.Query("user_id")
	entityID := c.Query("entity_id")
	coupons, err := couponsvc.GetByCategory(category, userID, entityID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(coupons)
}

func ListUsers(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}
	var users []models.User
	if err := config.DB.Find(&users).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(users)
}

func ValidateCoupon(c *fiber.Ctx) error {
	var req struct {
		Code        string  `json:"code"`
		Category    string  `json:"category"`
		OrderAmount float64 `json:"order_amount"`
		UserID      string  `json:"user_id"`
		UserEmail   string  `json:"user_email"`
		EntityID    string  `json:"entity_id"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}
	if req.UserID == "" {
		if uID, ok := c.Locals("userId").(string); ok && uID != "" {
			req.UserID = uID
		}
	}
	result, err := couponsvc.Validate(req.Code, req.Category, req.OrderAmount, req.UserID, req.UserEmail, req.EntityID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	return c.JSON(fiber.Map{
		"valid":           true,
		"discount_amount": result.DiscountAmount,
		"coupon":          result.Coupon,
	})
}

func UpdateCoupon(c *fiber.Ctx) error {
	id := c.Params("id")
	var input struct {
		Code          string   `json:"code"`
		Description   string   `json:"description"`
		Category      string   `json:"category"`
		DiscountType  string   `json:"discount_type"`
		DiscountValue float64  `json:"discount_value"`
		UserIDs       []string `json:"user_ids"`
		EntityIDs     []string `json:"entity_ids"`
		IsPublic      bool     `json:"is_public"`
		ValidFrom     string   `json:"valid_from"`
		ValidUntil    string   `json:"valid_until"`
		MaxUses       int      `json:"max_uses"`
		IsActive      bool     `json:"is_active"`
	}
	if err := c.BodyParser(&input); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	var userIDs []string
	for _, sid := range input.UserIDs {
		if sid == "" {
			continue
		}
		userIDs = append(userIDs, sid)
	}

	var validFrom, validUntil time.Time
	if input.ValidFrom != "" {
		validFrom, _ = parseCouponDate(input.ValidFrom)
	}
	if input.ValidUntil != "" {
		validUntil, _ = parseCouponDate(input.ValidUntil)
	}

	coupon := models.Coupon{
		Code:          input.Code,
		Description:   input.Description,
		Category:      input.Category,
		DiscountType:  input.DiscountType,
		DiscountValue: input.DiscountValue,
		UserIDs:       userIDs,
		EntityIDs:     input.EntityIDs,
		IsPublic:      input.IsPublic,
		ValidFrom:     validFrom,
		ValidUntil:    validUntil,
		MaxUses:       input.MaxUses,
		IsActive:      input.IsActive,
	}

	if err := couponsvc.Update(id, &coupon); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("coupon")
	return c.JSON(fiber.Map{"message": "coupon updated"})
}

func DeleteCoupon(c *fiber.Ctx) error {
	id := c.Params("id")
	if err := couponsvc.Delete(id); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("coupon")
	return c.JSON(fiber.Map{"message": "coupon deleted"})
}
