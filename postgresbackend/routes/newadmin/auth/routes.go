package auth

import (
	"github.com/gofiber/fiber/v2"
	authCtrl "ticpin-backend/controller/newadmin/auth"
)

func RegisterRoutes(router fiber.Router) {
	router.Post("/send-otp", authCtrl.SendAdminOTP)
	router.Post("/verify-otp", authCtrl.VerifyAdminOTP)
	router.Post("/logout", authCtrl.LogoutAdmin)
}
