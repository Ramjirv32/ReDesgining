package organizer

import (
	"time"

	organalytics "ticpin-backend/controller/organizer/analytics"
	orgauth "ticpin-backend/controller/organizer/auth"
	orgmedia "ticpin-backend/controller/organizer/media"
	morgpayouts "ticpin-backend/controller/organizer/payouts"
	orgprofile "ticpin-backend/controller/organizer/profile"
	orgver "ticpin-backend/controller/organizer/verification"
	"ticpin-backend/middleware"
	orgmanualbooking "ticpin-backend/routes/organizer/manualbooking"

	"github.com/gofiber/fiber/v2"
)

func OrganizerRoutes(app *fiber.App) {
	app.Post("/api/organizer/login", orgauth.Login)
	app.Post("/api/organizer/verify-otp", orgauth.VerifyOTP)
	app.Post("/api/organizer/resend-otp", orgauth.ResendOTP)
	app.Post("/api/organizer/logout", orgauth.Logout)

	app.Get("/api/organizer/check-email", middleware.RateLimit("auth"), orgauth.CheckEmailExists)
	app.Get("/api/organizer/me", middleware.RequireAuth, orgmedia.GetOrganizerMe)

	app.Get("/api/organizer/me/existing-setup", middleware.RequireAuth, orgver.GetMyExistingSetup)
	app.Get("/api/organizer/me/status", middleware.RequireAuth, orgver.GetMyStatus)

	app.Get("/api/organizer/:id/status", middleware.RequireAuth, middleware.RequireSelfOrAdmin, orgver.GetCategoryStatus)
	app.Get("/api/organizer/:id/existing-setup", middleware.RequireAuth, middleware.RequireSelfOrAdmin, orgver.GetExistingSetupHandler)

	profileGrp := app.Group("/api/organizer/profile", middleware.RequireAuth)
	profileGrp.Get("", orgprofile.GetProfile)
	profileGrp.Post("", orgprofile.CreateProfile)
	profileGrp.Put("", orgprofile.UpdateProfile)
	profileGrp.Get("/:id", middleware.RequireSelfOrAdmin, orgprofile.GetProfile)
	profileGrp.Put("/:id", middleware.RequireSelfOrAdmin, orgprofile.UpdateProfile)
	profileGrp.Post("/change-email/request", orgprofile.RequestEmailChange)
	profileGrp.Post("/change-email/verify", orgprofile.VerifyEmailChange)
	profileGrp.Post("/change-mobile/request", orgprofile.RequestMobileChange)
	profileGrp.Post("/change-mobile/verify", orgprofile.VerifyMobileChange)

	verGrp := app.Group("/api/organizer/verification", middleware.RequireAuth)
	verGrp.Get("/fetch-gst", orgver.FetchGSTHandler)
	verGrp.Post("/verify-pan", orgver.VerifyPANHandler)
	verGrp.Get("/:id", middleware.RequireSelfOrAdmin, orgver.GetVerificationStatus)

	app.Post("/api/organizer/upload-pan", middleware.RequireAuth, orgmedia.UploadPANCard)
	app.Post("/api/organizer/upload-media", middleware.RequireAuth, orgmedia.UploadMedia)
	app.Post("/api/organizer/upload-profile-photo", middleware.RequireAuth, orgmedia.UploadProfilePhoto)

	app.Post("/api/organizer/send-backup-otp", middleware.RequireAuth, orgver.SendBackupOTPHandler)
	app.Post("/api/organizer/verify-backup-otp", middleware.RequireAuth, orgver.VerifyBackupOTPHandler)

	// Analytics
	app.Get("/api/organizer/analytics", middleware.RequireAuth, middleware.CacheResponse(2*time.Minute, "org_analytics"), organalytics.GetOrganizerAnalytics)
	app.Get("/api/organizer/tickets/overview", middleware.RequireAuth, middleware.CacheResponse(2*time.Minute, "org_tickets_ov"), organalytics.GetOrganizerTicketsOverview)

	// Payouts
	app.Get("/api/organizer/payouts", middleware.RequireAuth, middleware.CacheResponse(2*time.Minute, "org_payouts"), morgpayouts.GetPayoutsList)
	app.Post("/api/organizer/payouts/trigger", middleware.RequireAuth, morgpayouts.TriggerPayout)

	// Manual Booking
	orgmanualbooking.ManualBookingRoutes(app)
}
