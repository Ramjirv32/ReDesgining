package admin

import (
	bookingreminder "ticpin-backend/controller/admin/bookingreminder"
	admincoupon "ticpin-backend/controller/admin/coupon"
	adminlistings "ticpin-backend/controller/admin/listings"
	adminnotification "ticpin-backend/controller/admin/notification"
	adminoffer "ticpin-backend/controller/admin/offer"
	adminorgs "ticpin-backend/controller/admin/organizers"
	panctrl "ticpin-backend/controller/admin/pan"
	adminpass "ticpin-backend/controller/admin/pass"
	adminpayouts "ticpin-backend/controller/admin/payouts"
	receiptverification "ticpin-backend/controller/admin/receiptverification"
	adminstats "ticpin-backend/controller/admin/stats"
	adminusers "ticpin-backend/controller/admin/users"
	orgauth "ticpin-backend/controller/organizer/auth"
	orgmedia "ticpin-backend/controller/organizer/media"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func AdminRoutes(app *fiber.App) {
	app.Post("/api/admin/login", orgauth.Login)
	app.Post("/api/admin/verify-otp", orgauth.VerifyOTP)

	admin := app.Group("/api/admin", middleware.RequireLegacyOrAdminPanelAuth, middleware.RequireAdmin)

	admin.Get("/stats", adminstats.GetStats)

	// Organizers - Redirect to newadmin routes (legacy routes being deprecated)
	admin.Get("/organizers", func(c *fiber.Ctx) error {
		return c.Redirect("/api/admin/newadmin/organizers?"+c.Request().URI().QueryArgs().String(), 307)
	})
	admin.Get("/organizers/:id", func(c *fiber.Ctx) error {
		return c.Redirect("/api/admin/newadmin/organizers/"+c.Params("id"), 307)
	})
	admin.Put("/organizers/:id/status", func(c *fiber.Ctx) error {
		return c.Redirect("/api/admin/newadmin/organizers/"+c.Params("id")+"/status", 307)
	})
	admin.Put("/organizers/:id", func(c *fiber.Ctx) error {
		return c.Redirect("/api/admin/newadmin/organizers/"+c.Params("id"), 307)
	})
	admin.Delete("/organizers/:id", func(c *fiber.Ctx) error {
		return c.Redirect("/api/admin/newadmin/organizers/"+c.Params("id"), 307)
	})

	// Keep PAN and Agreement routes at legacy for backward compatibility (special token handling)
	admin.Get("/organizers/:id/agreement/:category", adminorgs.GetOrganizerAgreementPDF)
	admin.Get("/organizers/:id/pan-doc", adminorgs.GetOrganizerPANDoc)
	admin.Post("/organizers/:id/agreement/:category/secure", adminorgs.SecureLegacyAgreementPDF)

	admin.Get("/events", adminlistings.ListAllEvents)
	admin.Put("/events/:id/status", adminlistings.UpdateEventStatus)
	admin.Put("/events/:id", adminlistings.UpdateEvent)
	admin.Delete("/events/:id", adminlistings.DeleteEvent)

	admin.Get("/dining", adminlistings.ListAllDining)
	admin.Put("/dining/:id/status", adminlistings.UpdateDiningStatus)
	admin.Put("/dining/:id", adminlistings.UpdateDining)
	admin.Delete("/dining/:id", adminlistings.DeleteDining)

	admin.Get("/play", adminlistings.ListAllPlay)
	admin.Get("/play/:id", adminlistings.GetPlayByID)
	admin.Put("/play/:id/status", adminlistings.UpdatePlayStatus)
	admin.Put("/play/:id", adminlistings.UpdatePlay)
	admin.Delete("/play/:id", adminlistings.DeletePlay)

	admin.Post("/coupons", admincoupon.CreateCoupon)
	admin.Get("/coupons", admincoupon.ListCoupons)
	admin.Put("/coupons/:id", admincoupon.UpdateCoupon)
	admin.Delete("/coupons/:id", admincoupon.DeleteCoupon)
	admin.Get("/users", admincoupon.ListUsers)
	admin.Get("/users/preferences", adminusers.GetUserPreferences)
	admin.Get("/users/:id", adminusers.GetUser)
	admin.Get("/users/:id/details", adminusers.GetUserDetails)
	admin.Get("/users/:id/stats", adminusers.GetUserStats)
	admin.Get("/users/:id/bookings", adminusers.GetUserBookings)
	admin.Put("/users/:id", adminusers.UpdateUser)
	admin.Delete("/users/:id", adminusers.DeleteUser)

	admin.Post("/offers", adminoffer.CreateOffer)
	admin.Get("/offers", adminoffer.ListOffers)
	admin.Put("/offers/:id", adminoffer.UpdateOffer)
	admin.Delete("/offers/:id", adminoffer.DeleteOffer)

	admin.Post("/notifications", adminnotification.SendNotification)
	admin.Get("/notifications", adminnotification.ListNotifications)

	// Booking Reminder routes
	admin.Post("/booking-reminders/send", bookingreminder.SendReminder)
	admin.Get("/booking-reminders/pending", bookingreminder.ListPendingReminders)
	admin.Post("/booking-reminders/bulk-send", bookingreminder.BulkSendReminder)

	// Ticpin Pass Management
	admin.Get("/passes", adminpass.ListAllPasses)
	admin.Post("/passes", adminpass.CreateAdminPass)
	admin.Put("/passes/:id", adminpass.UpdateAdminPass)
	admin.Delete("/passes/:id", adminpass.DeleteAdminPass)
	admin.Post("/passes/:id/renew", adminpass.RenewAdminPass)
	admin.Get("/passes/eligible-users", adminpass.ListUsersForPass)
	admin.Get("/passes/search-users", adminpass.GetUserBySearch)

	// PAN Card routes (admin only)
	admin.Get("/organizers/:id/pan-card", panctrl.GetPANCard)
	admin.Post("/organizers/:id/pan-card", panctrl.UploadPANCard)
	admin.Delete("/organizers/:id/pan-card", panctrl.DeletePANCard)
	admin.Post("/organizers/:id/pan-card/secure", panctrl.SecureLegacyPANCard)

	admin.Post("/upload-media", orgmedia.UploadMedia)

	// Payout requests (admin approval)
	admin.Get("/payouts", adminpayouts.GetPayoutRequests)
	admin.Post("/payouts/process", adminpayouts.ProcessPayoutRequest)
	admin.Get("/payouts/breakdown", adminpayouts.GetPayoutBreakdown)
	admin.Get("/payouts/organizers", adminpayouts.GetOrganizersList)
	admin.Get("/payouts/items", adminpayouts.GetOrganizerItems)

	// Receipt & Invoice Verification
	admin.Get("/receipt-verification/items", receiptverification.GetItems)
	admin.Get("/receipt-verification/bookings", receiptverification.GetBookings)
	admin.Get("/receipt-verification/receipt/:category/:bookingId", receiptverification.ViewReceipt)
	admin.Get("/receipt-verification/invoice/:category/:bookingId", receiptverification.ViewInvoice)
	admin.Post("/receipt-verification/approve", receiptverification.Approve)

	// Tax PDF Downloads
	admin.Get("/tax-pdf/categories", adminpayouts.GetTaxPDFCategories)
	admin.Get("/tax-pdf/organizers", adminpayouts.GetTaxPDFOrganizers)
	admin.Get("/tax-pdf/items", adminpayouts.GetTaxPDFItems)
	admin.Post("/tax-pdf/generate", adminpayouts.GenerateTaxPDF)

}
