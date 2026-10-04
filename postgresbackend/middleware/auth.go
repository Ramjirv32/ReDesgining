package middleware

import (
	stdlog "log"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

func jwtSecret() []byte {
	return config.JWTSecret()
}

func requireOrganizerClaims(c *fiber.Ctx, cookieName string) error {
	var tokenStr string

	// 1. Explicit Authorization Bearer header takes top priority
	authHeader := c.Get("Authorization")
	if strings.HasPrefix(authHeader, "Bearer ") {
		tokenStr = strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	}

	// 2. Check requested cookie
	if tokenStr == "" && cookieName != "" {
		tokenStr = c.Cookies(cookieName)
	}

	// 3. Fallback to admin or organizer cookie
	if tokenStr == "" {
		adminCookieName := config.AdminAccessCookieName()
		if c.Cookies(adminCookieName) != "" {
			tokenStr = c.Cookies(adminCookieName)
		} else if c.Cookies("ticpin_token") != "" {
			tokenStr = c.Cookies("ticpin_token")
		}
	}

	// 4. Fallback to query params
	if tokenStr == "" {
		tokenStr = c.Query("token")
		if tokenStr == "" {
			tokenStr = c.Query("admin_token")
		}
		if tokenStr == "" {
			tokenStr = c.Query("ticpin_token")
		}
	}
	if tokenStr == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: missing token"})
	}

	claims := &config.OrganizerClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fiber.ErrUnauthorized
		}
		return jwtSecret(), nil
	})
	if err != nil || !token.Valid {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: invalid or expired token"})
	}

	c.Locals("organizerId", claims.OrganizerID)
	c.Locals("email", claims.Email)
	c.Locals("role", claims.Role)
	c.Locals("isAdmin", claims.IsAdmin)
	c.Locals("approvals", claims.CategoryStatus)

	return c.Next()
}

func RequireAuth(c *fiber.Ctx) error {
	return requireOrganizerClaims(c, "ticpin_token")
}

func RequireAdminPanelAuth(c *fiber.Ctx) error {
	return requireOrganizerClaims(c, config.AdminAccessCookieName())
}

func RequireLegacyOrAdminPanelAuth(c *fiber.Ctx) error {
	authHeader := c.Get("Authorization")
	if strings.HasPrefix(authHeader, "Bearer ") {
		return requireOrganizerClaims(c, "")
	}
	adminCookieName := config.AdminAccessCookieName()
	if c.Cookies(adminCookieName) != "" {
		return requireOrganizerClaims(c, adminCookieName)
	}
	if c.Cookies("ticpin_token") != "" {
		return requireOrganizerClaims(c, "ticpin_token")
	}
	return requireOrganizerClaims(c, "")
}

func RequireAdmin(c *fiber.Ctx) error {
	role, _ := c.Locals("role").(string)
	isAdmin, _ := c.Locals("isAdmin").(bool)
	if role != "admin" && !isAdmin {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: admin access required"})
	}
	return c.Next()
}

func RequireSelfOrAdmin(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		organizerID = c.Params("organizerId")
	}

	authIDRaw := c.Locals("organizerId")
	if authIDRaw == nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: organizer session data missing"})
	}
	authID := authIDRaw.(string)

	isAdmin, _ := c.Locals("isAdmin").(bool)

	if !isAdmin && authID != organizerID {
		stdlog.Printf("RequireSelfOrAdmin Forbidden: authID=%s, paramID=%s", authID, organizerID)
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: you can only access your own data"})
	}

	return c.Next()
}

type UserClaims struct {
	UserID string `json:"userId"`
	Phone  string `json:"phone"`
	jwt.RegisteredClaims
}

func RequireUserAuth(c *fiber.Ctx) error {
	tokenStr := c.Cookies("ticpin_user_token")
	if tokenStr == "" {
		authHeader := c.Get("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			tokenStr = strings.TrimPrefix(authHeader, "Bearer ")
		}
	}
	if tokenStr == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: missing user token"})
	}

	claims := &UserClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fiber.ErrUnauthorized
		}
		return jwtSecret(), nil
	})

	if err != nil || !token.Valid {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: invalid or expired user token"})
	}

	c.Locals("userId", claims.UserID)
	c.Locals("phone", claims.Phone)
	return c.Next()
}

func OptionalUserAuth(c *fiber.Ctx) error {
	tokenStr := c.Cookies("ticpin_user_token")
	if tokenStr == "" {
		authHeader := c.Get("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			tokenStr = strings.TrimPrefix(authHeader, "Bearer ")
		}
	}
	if tokenStr == "" {
		return c.Next()
	}

	claims := &UserClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fiber.ErrUnauthorized
		}
		return jwtSecret(), nil
	})

	if err != nil || !token.Valid {
		return c.Next()
	}

	c.Locals("userId", claims.UserID)
	c.Locals("phone", claims.Phone)
	return c.Next()
}

func RequireSelfUser(c *fiber.Ctx) error {
	targetUserID := c.Params("userId")
	if targetUserID == "" {
		targetUserID = c.Params("id")
	}

	authUserIDRaw := c.Locals("userId")
	if authUserIDRaw == nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: session data missing"})
	}
	authUserID := authUserIDRaw.(string)

	authPhoneRaw := c.Locals("phone")
	var authPhone string
	if authPhoneRaw != nil {
		authPhone = authPhoneRaw.(string)
	}

	if authUserID == targetUserID || (authPhone != "" && authPhone == targetUserID) {
		return c.Next()
	}

	return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: you can only access your own data"})
}

func RequireCategoryApproval(category string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		isAdmin, _ := c.Locals("isAdmin").(bool)
		if isAdmin {
			return c.Next()
		}

		organizerID, _ := c.Locals("organizerId").(string)
		var organizer models.Organizer
		if organizerID == "" || config.DB.Select("id", "category_status", "event_status", "play_status", "dining_status").First(&organizer, "id = ?", organizerID).Error != nil {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unable to verify organizer approval"})
		}
		if organizer.CategoryStatus == nil || organizer.CategoryStatus[category] != "approved" {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
				"error": "forbidden: your application for " + category + " is not approved yet",
			})
		}

		return c.Next()
	}
}
