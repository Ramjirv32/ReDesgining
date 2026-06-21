package scanner

import (
	scannerctrl "ticpin-backend/controller/scanner"

	"github.com/gofiber/fiber/v2"
)

func ScannerRoutes(app *fiber.App) {
	app.Post("/api/scanner/login/send-otp", scannerctrl.SendScannerOTP)
	app.Post("/api/scanner/login/verify-otp", scannerctrl.VerifyScannerOTP)
	app.Post("/api/scanner/logout", scannerctrl.LogoutScanner)

	app.Post("/api/scanner/verifiers", scannerctrl.CreateVerifier)
	app.Get("/api/scanner/verifiers", scannerctrl.ListVerifiers)
	app.Delete("/api/scanner/verifiers/:phone", scannerctrl.DeleteVerifier)
	app.Put("/api/scanner/verifiers/:phone", scannerctrl.UpdateVerifier)

	app.Post("/api/scanner/gates", scannerctrl.CreateGate)
	app.Get("/api/scanner/gates", scannerctrl.ListGates)
	app.Delete("/api/scanner/gates/:id", scannerctrl.DeleteGate)

	app.Get("/api/scanner/active-event", scannerctrl.GetActiveEventAPI)

	app.Post("/api/bookings/public/:id/checkin", scannerctrl.PublicCheckIn)
	app.Post("/api/bookings/public/:id/checkout", scannerctrl.PublicCheckOut)
}
