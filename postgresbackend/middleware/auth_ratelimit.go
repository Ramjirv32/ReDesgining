package middleware

import (
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/rs/zerolog/log"
)

// AdminLoginRateLimit - stricter rate limiting for admin login operations (5 attempts / 15 min per IP)
func AdminLoginRateLimit(c *fiber.Ctx) error {
	key := "admin:" + c.IP()
	const max = 5
	const expiration = 15 * time.Minute

	count := storage.Get(key)
	if count >= max {
		log.Warn().
			Str("ip", c.IP()).
			Int("attempts", count).
			Msg("Admin login rate limit exceeded")
		return c.Status(429).JSON(fiber.Map{
			"error": "Too many login attempts. Please try again in 15 minutes.",
		})
	}

	storage.Increment(key, expiration)
	return c.Next()
}

// OTPRateLimit - prevent OTP brute force attacks (3 requests / hour per email+IP)
func OTPRateLimit(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	c.BodyParser(&req)

	key := "otp:" + req.Email + ":" + c.IP()
	const max = 3
	const expiration = time.Hour

	count := storage.Get(key)
	if count >= max {
		log.Warn().
			Str("email", req.Email).
			Str("ip", c.IP()).
			Int("attempts", count).
			Msg("OTP rate limit exceeded")
		return c.Status(429).JSON(fiber.Map{
			"error": "Too many OTP requests. Please try again later.",
		})
	}

	storage.Increment(key, expiration)
	return c.Next()
}

// OTPVerifyRateLimit - prevent OTP verification brute force (10 attempts / hour per email+IP)
func OTPVerifyRateLimit(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	c.BodyParser(&req)

	key := "otp_verify:" + req.Email + ":" + c.IP()
	const max = 10
	const expiration = time.Hour

	count := storage.Get(key)
	if count >= max {
		log.Warn().
			Str("email", req.Email).
			Str("ip", c.IP()).
			Int("attempts", count).
			Msg("OTP verify rate limit exceeded")
		return c.Status(429).JSON(fiber.Map{
			"error": "Too many OTP verification attempts. Account temporarily locked.",
		})
	}

	storage.Increment(key, expiration)
	return c.Next()
}
