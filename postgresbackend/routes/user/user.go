package user

import (
	admincoupon "ticpin-backend/controller/admin/coupon"
	adminoffer "ticpin-backend/controller/admin/offer"
	ctrl "ticpin-backend/controller/user"
	"ticpin-backend/middleware"

	"ticpin-backend/controller/otp"

	"github.com/gofiber/fiber/v2"
)

func UserRoutes(app *fiber.App) {
	api := app.Group("/api")
	user := api.Group("/user")

	user.Post("/send-otp", otp.SendOTP)
	user.Post("/verify-otp", otp.VerifyOTP)

	// Likes functionality
	user.Post("/likes/:type/:id", middleware.RequireUserAuth, ctrl.ToggleLike)
	user.Get("/likes/:type/:id", middleware.OptionalUserAuth, ctrl.GetLikeStatus)
	// Backward compatibility/aliases
	user.Post("/likes/:eventId", middleware.RequireUserAuth, ctrl.ToggleLike)
	user.Get("/likes/:eventId", middleware.OptionalUserAuth, ctrl.GetLikeStatus)
	user.Get("/likes", middleware.RequireUserAuth, ctrl.GetLikedEvents)

	user.Get("/:id", middleware.RequireUserAuth, ctrl.GetUser)
	user.Put("/:id", middleware.RequireUserAuth, ctrl.UpdateUser)

	api.Get("/coupons/:category", admincoupon.GetCouponsByCategory)
	api.Get("/offers/:category", adminoffer.GetOffersByCategory)
}
