package dining

import (
	"time"

	offerctrl "ticpin-backend/controller/admin/offer"
	ctrl "ticpin-backend/controller/dining"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func DiningRoutes(app *fiber.App) {
	dining := app.Group("/api/dining")
	dining.Get("", middleware.CacheResponse(5*time.Minute, "dining_list"), ctrl.GetAllDinings)
	dining.Get("/:id", middleware.CacheResponse(5*time.Minute, "dining_detail"), ctrl.GetDiningByID)
	dining.Get("/:id/offers", middleware.CacheResponse(5*time.Minute, "dining_offers"), offerctrl.GetDiningOffers)
}
