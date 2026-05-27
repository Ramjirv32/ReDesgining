package middleware

import (
	"context"
	stdlog "log"
	"ticpin-backend/config"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

func jwtSecret() []byte {
	return config.JWTSecret()
}

func RequireAuth(c *fiber.Ctx) error {
	tokenStr := c.Cookies("ticpin_token")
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

	// Verify organizer still exists in the database
	objID, err := primitive.ObjectIDFromHex(claims.OrganizerID)
	if err != nil {
		config.ClearAuthCookies(c)
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: invalid organizer ID"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	var orgExists bson.M
	err = config.OrgsCol.FindOne(ctx, bson.M{"_id": objID}).Decode(&orgExists)
	if err != nil {
		config.ClearAuthCookies(c)
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: organizer not found in database"})
	}

	c.Locals("organizerId", claims.OrganizerID)
	c.Locals("email", claims.Email)
	c.Locals("role", claims.Role)
	c.Locals("isAdmin", claims.IsAdmin)
	c.Locals("approvals", claims.CategoryStatus)

	return c.Next()
}

func RequireAdmin(c *fiber.Ctx) error {
	role, ok := c.Locals("role").(string)
	if !ok || role != "admin" {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: admin access required"})
	}
	return c.Next()
}

func RequireSelfOrAdmin(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		organizerID = c.Params("organizerId")
	}

	authID := c.Locals("organizerId").(string)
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

	// Verify user still exists in the database
	objID, err := primitive.ObjectIDFromHex(claims.UserID)
	if err != nil {
		config.ClearUserAuthCookies(c)
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: invalid user ID"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	var userExists bson.M
	err = config.UsersCol.FindOne(ctx, bson.M{"_id": objID}).Decode(&userExists)
	if err != nil {
		config.ClearUserAuthCookies(c)
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: user not found in database"})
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

	authUserID := c.Locals("userId").(string)
	authPhone, _ := c.Locals("phone").(string)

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

		approvals, ok := c.Locals("approvals").(map[string]string)
		if !ok || approvals == nil || approvals[category] != "approved" {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
				"error": "forbidden: your application for " + category + " is not approved yet",
			})
		}

		return c.Next()
	}
}
