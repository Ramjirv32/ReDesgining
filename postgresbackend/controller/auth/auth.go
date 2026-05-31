package auth

import (
	"ticpin-backend/config"

	"github.com/gofiber/fiber/v2"
)

// GetSession retrieves the current active role and session states
func GetSession(c *fiber.Ctx) error {
	role := c.Cookies("active_role")
	hasUser := c.Cookies("ticpin_user_session") != ""
	hasOrganizer := c.Cookies("ticpin_session") != ""

	if role == "" {
		if hasUser {
			role = "user"
		} else if hasOrganizer {
			role = "organizer"
		} else {
			role = "guest"
		}
	}

	return c.JSON(fiber.Map{
		"active_role":   role,
		"has_user":      hasUser,
		"has_organizer": hasOrganizer,
	})
}

// SwitchOrganizer sets the active_role to organizer if organizer is logged in
func SwitchOrganizer(c *fiber.Ctx) error {
	organizer := c.Cookies("ticpin_session")
	if organizer == "" {
		return c.Status(401).JSON(fiber.Map{
			"error": "No organizer session",
		})
	}

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    "organizer",
		HTTPOnly: false,
		Secure:   config.IsProduction(),
		SameSite: "Lax",
		Path:     "/",
	})

	return c.JSON(fiber.Map{
		"success": true,
	})
}

// SwitchUser sets the active_role to user if user is logged in
func SwitchUser(c *fiber.Ctx) error {
	user := c.Cookies("ticpin_user_session")
	if user == "" {
		return c.Status(401).JSON(fiber.Map{
			"error": "No user session",
		})
	}

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    "user",
		HTTPOnly: false,
		Secure:   config.IsProduction(),
		SameSite: "Lax",
		Path:     "/",
	})

	return c.JSON(fiber.Map{
		"success": true,
	})
}

// LogoutUser clears only the user session and restores organizer role if present
func LogoutUser(c *fiber.Ctx) error {
	config.ClearUserAuthCookies(c)

	hasOrganizer := c.Cookies("ticpin_session") != ""
	role := "guest"
	if hasOrganizer {
		role = "organizer"
	}

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    role,
		HTTPOnly: false,
		Secure:   config.IsProduction(),
		SameSite: "Lax",
		Path:     "/",
	})

	return c.JSON(fiber.Map{
		"success": true,
	})
}

// LogoutOrganizer clears only the organizer session and restores user role if present
func LogoutOrganizer(c *fiber.Ctx) error {
	config.ClearAuthCookies(c)

	hasUser := c.Cookies("ticpin_user_session") != ""
	role := "guest"
	if hasUser {
		role = "user"
	}

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    role,
		HTTPOnly: false,
		Secure:   config.IsProduction(),
		SameSite: "Lax",
		Path:     "/",
	})

	return c.JSON(fiber.Map{
		"success": true,
	})
}
