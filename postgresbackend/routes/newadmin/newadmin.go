package newadmin

import (
	admincoupon "ticpin-backend/controller/admin/coupon"
	adminnotification "ticpin-backend/controller/admin/notification"
	adminoffer "ticpin-backend/controller/admin/offer"
	adminorgs "ticpin-backend/controller/admin/organizers"
	panctrl "ticpin-backend/controller/admin/pan"
	newadminctrl "ticpin-backend/controller/newadmin"
	statsctrl "ticpin-backend/controller/newadmin/stats"
	orgmedia "ticpin-backend/controller/organizer/media"
	"ticpin-backend/middleware"
	newadminauth "ticpin-backend/routes/newadmin/auth"
	newadminbookings "ticpin-backend/routes/newadmin/bookings"
	newadminchat "ticpin-backend/routes/newadmin/chat"
	newadmindining "ticpin-backend/routes/newadmin/dining"
	newadminevent "ticpin-backend/routes/newadmin/event"
	newadminmanualbooking "ticpin-backend/routes/newadmin/manualbooking"
	newadminorgfetch "ticpin-backend/routes/newadmin/organizer/fetch_all"
	newadminplay "ticpin-backend/routes/newadmin/play"
	newadminuser "ticpin-backend/routes/newadmin/user"

	"github.com/gofiber/fiber/v2"
)

func NewAdminRoutes(app *fiber.App) {
	auth := app.Group("/api/admin/newadmin/auth")
	newadminauth.RegisterRoutes(auth)

	admin := app.Group("/api/admin/newadmin", middleware.RequireAdminPanelAuth, middleware.RequireAdmin)

	// Register modular sub-routers
	newadminevent.RegisterRoutes(admin)
	newadminplay.RegisterRoutes(admin)
	newadmindining.RegisterRoutes(admin)
	newadminmanualbooking.RegisterRoutes(admin)
	newadminuser.RegisterRoutes(admin)
	newadminchat.RegisterRoutes(admin)
	newadminorgfetch.RegisterRoutes(admin)
	newadminbookings.RegisterRoutes(admin)

	admin.Get("/organizers", adminorgs.ListOrganizers)
	admin.Post("/organizers", adminorgs.CreateOrganizer)
	admin.Get("/agreements", adminorgs.ListAgreements)
	admin.Get("/organizers/:id", adminorgs.GetOrganizerDetail)
	admin.Put("/organizers/:id/status", adminorgs.UpdateCategoryStatus)
	admin.Put("/organizers/:id", adminorgs.UpdateOrganizer)
	admin.Get("/organizers/:id/pan-card", panctrl.GetPANCard)
	admin.Post("/organizers/:id/pan-card", panctrl.UploadPANCard)
	admin.Delete("/organizers/:id/pan-card", panctrl.DeletePANCard)
	admin.Get("/organizers/:id/agreement/:category", adminorgs.GetOrganizerAgreementPDF)
	admin.Delete("/organizers/:id", adminorgs.DeleteOrganizer)

	admin.Post("/coupons", admincoupon.CreateCoupon)
	admin.Get("/coupons", admincoupon.ListCoupons)
	admin.Put("/coupons/:id", admincoupon.UpdateCoupon)
	admin.Delete("/coupons/:id", admincoupon.DeleteCoupon)

	admin.Post("/offers", adminoffer.CreateOffer)
	admin.Get("/offers", adminoffer.ListOffers)
	admin.Put("/offers/:id", adminoffer.UpdateOffer)
	admin.Delete("/offers/:id", adminoffer.DeleteOffer)

	admin.Post("/notifications/preview", adminnotification.PreviewNotificationAudience)
	admin.Post("/notifications", adminnotification.SendNotification)
	admin.Get("/notifications", adminnotification.ListNotifications)

	// Booking Reminders Nudges
	admin.Get("/booking-reminders/organizers", newadminctrl.GetVerifiedOrganizersForReminders)
	admin.Get("/booking-reminders/items", newadminctrl.GetOrganizerItemsForReminders)
	admin.Get("/booking-reminders/bookings", newadminctrl.GetItemBookingsForReminders)
	admin.Post("/booking-reminders/send", newadminctrl.SendBookingReminderPush)

	admin.Post("/upload-media", orgmedia.UploadMedia)

	// Stats, security audit logs, and donations
	admin.Get("/stats", statsctrl.GetPlatformStats)
	admin.Get("/security-logs", statsctrl.GetSecurityLogs)
	admin.Get("/donations", statsctrl.GetDonations)
}
