package middleware

import (
	"github.com/gofiber/fiber/v2"
	"github.com/rs/zerolog/log"
)

// AdminRateLimit - stricter rate limiting for admin operations
func AdminLoginRateLimit(c *fiber.Ctx) error {
	key := "admin:" + c.IP()
	
	// Allow 5 login attempts per 15 minutes
	adminConfig := RateLimitConfig{
		Max:        5,
		Expiration: 15 * 60, // 15 minutes in seconds
	}
	
	count := storage.Get(key)
	if count >= adminConfig.Max {
		log.Warn().
			Str("ip", c.IP()).
			Int("attempts", count).
			Msg("Admin login rate limit exceeded")
		return c.Status(429).JSON(fiber.Map{
			"error": "Too many login attempts. Please try again in 15 minutes.",
		})
	}
	
	storage.Increment(key, adminConfig.Expiration)
	return c.Next()
}

// OTPRateLimit - prevent OTP brute force attacks
func OTPRateLimit(c *fiber.Ctx) error {
	// Extract email from request if available
	var req struct {
		Email string `json:"email"`
	}
	c.BodyParser(&req)
	
	key := "otp:" + req.Email + ":" + c.IP()
	
	// Allow 3 OTP requests per hour
	otpConfig := RateLimitConfig{
		Max:        3,
		Expiration: 3600, // 1 hour
	}
	
	count := storage.Get(key)
	if count >= otpConfig.Max {
		log.Warn().
			Str("email", req.Email).
			Str("ip", c.IP()).
			Int("attempts", count).
			Msg("OTP rate limit exceeded")
		return c.Status(429).JSON(fiber.Map{
			"error": "Too many OTP requests. Please try again later.",
		})
	}
	
	storage.Increment(key, otpConfig.Expiration)
	return c.Next()
}

// OTPVerifyRateLimit - prevent OTP verification brute force
func OTPVerifyRateLimit(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	c.BodyParser(&req)
	
	key := "otp_verify:" + req.Email + ":" + c.IP()
	
	// Allow 10 verification attempts per hour
	otpConfig := RateLimitConfig{
		Max:        10,
		Expiration: 3600, // 1 hour
	}
	
	count := storage.Get(key)
	if count >= otpConfig.Max {
		log.Warn().
			Str("email", req.Email).
			Str("ip", c.IP()).
			Int("attempts", count).
			Msg("OTP verify rate limit exceeded")
		return c.Status(429).JSON(fiber.Map{
			"error": "Too many OTP verification attempts. Account temporarily locked.",
		})
	}
	
	storage.Increment(key, otpConfig.Expiration)
	return c.Next()
}
