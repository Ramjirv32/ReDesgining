package middleware

import (
	cacheService "ticpin-backend/services/cache"

	"github.com/gofiber/fiber/v2"
)

// InvalidateResponsesAfterMutation clears response-cache entries only after a
// successful write. It deliberately does not flush Redis globally because
// Redis also stores slot locks and other coordination state.
func InvalidateResponsesAfterMutation(c *fiber.Ctx) error {
	if err := c.Next(); err != nil {
		return err
	}
	if c.Response().StatusCode() >= fiber.StatusOK && c.Response().StatusCode() < fiber.StatusMultipleChoices {
		cacheService.InvalidateResponseCaches()
	}
	return nil
}
