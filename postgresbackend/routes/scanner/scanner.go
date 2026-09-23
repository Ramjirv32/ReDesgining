package scanner

import (
	scannerctrl "ticpin-backend/controller/scanner"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func ScannerRoutes(app *fiber.App) {
	// Rate-limited login endpoints: 5 send-otp + 10 verify attempts per IP per minute
	app.Post("/api/scanner/login/send-otp", middleware.RateLimit("otp"), scannerctrl.SendScannerOTP)
	app.Post("/api/scanner/login/verify-otp", middleware.RateLimit("otp"), scannerctrl.VerifyScannerOTP)
	// Dedicated verifier login endpoint used by the Flutter scanner app
	app.Post("/api/scanner/login/verify-password-key", middleware.RateLimit("otp"), scannerctrl.VerifyVerifierPasswordKey)
	app.Post("/api/scanner/change-password", scannerctrl.ChangeVerifierPassword)
	app.Post("/api/scanner/logout", scannerctrl.LogoutScanner)

	app.Post("/api/scanner/verifiers", scannerctrl.CreateVerifier)
	app.Get("/api/scanner/verifiers", scannerctrl.ListVerifiers)
	app.Delete("/api/scanner/verifiers/:phone", scannerctrl.DeleteVerifier)
	app.Put("/api/scanner/verifiers/:phone", scannerctrl.UpdateVerifier)

	app.Post("/api/scanner/gates", scannerctrl.CreateGate)
	app.Get("/api/scanner/gates", scannerctrl.ListGates)
	app.Delete("/api/scanner/gates/:id", scannerctrl.DeleteGate)

	app.Get("/api/scanner/active-event", scannerctrl.GetActiveEventAPI)
	app.Get("/api/scanner/events", scannerctrl.GetScannerEvents)
	app.Get("/api/scanner/analytics", scannerctrl.GetScannerAnalytics)
	app.Get("/api/scanner/attendees", scannerctrl.GetScannerAttendees)

	app.Post("/api/bookings/public/:id/checkin", scannerctrl.PublicCheckIn)
	app.Post("/api/bookings/public/:id/checkout", scannerctrl.PublicCheckOut)
}
