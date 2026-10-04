package play

import (
	"time"

	offerctrl "ticpin-backend/controller/admin/offer"
	ctrl "ticpin-backend/controller/play"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func PlayRoutes(app *fiber.App) {
	play := app.Group("/api/play")
	play.Get("", middleware.CacheResponse(3*time.Second, "play_list"), ctrl.GetAllPlays)
	play.Get("/:id", middleware.CacheResponse(3*time.Second, "play_detail"), ctrl.GetPlayByID)
	play.Get("/:id/offers", middleware.CacheResponse(1*time.Minute, "play_offers"), offerctrl.GetPlayOffers)
}
