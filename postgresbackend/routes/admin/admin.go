package admin

import (
	admincoupon "ticpin-backend/controller/admin/coupon"
	adminlistings "ticpin-backend/controller/admin/listings"
	adminnotification "ticpin-backend/controller/admin/notification"
	adminoffer "ticpin-backend/controller/admin/offer"
	adminorgs "ticpin-backend/controller/admin/organizers"
	panctrl "ticpin-backend/controller/admin/pan"
	adminpass "ticpin-backend/controller/admin/pass"
	adminpayouts "ticpin-backend/controller/admin/payouts"
	adminstats "ticpin-backend/controller/admin/stats"
	adminusers "ticpin-backend/controller/admin/users"
	orgauth "ticpin-backend/controller/organizer/auth"
	orgmedia "ticpin-backend/controller/organizer/media"
	receiptverification "ticpin-backend/controller/admin/receiptverification"
	newadmin "ticpin-backend/controller/newadmin"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func AdminRoutes(app *fiber.App) {
	app.Post("/api/admin/login", orgauth.Login)
	app.Post("/api/admin/verify-otp", orgauth.VerifyOTP)

	admin := app.Group("/api/admin", middleware.RequireAuth, middleware.RequireAdmin)

	admin.Get("/stats", adminstats.GetStats)

	admin.Get("/organizers", adminorgs.ListOrganizers)
	admin.Get("/organizers/:id", adminorgs.GetOrganizerDetail)
	admin.Get("/organizers/:id/agreement/:category", adminorgs.GetOrganizerAgreementPDF)
	admin.Post("/organizers/:id/agreement/:category/secure", adminorgs.SecureLegacyAgreementPDF)
	admin.Put("/organizers/:id/status", adminorgs.UpdateCategoryStatus)
	admin.Put("/organizers/:id", adminorgs.UpdateOrganizer)
	admin.Delete("/organizers/:id", adminorgs.DeleteOrganizer)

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

	// Modular New Admin Dashboard Super CRUD
	newadminCtrl := app.Group("/api/admin/newadmin", middleware.RequireAuth, middleware.RequireAdmin)
	
	newadminCtrl.Get("/events", newadmin.ListEvents)
	newadminCtrl.Get("/events/:id", newadmin.GetEvent)
	newadminCtrl.Post("/events", newadmin.CreateEvent)
	newadminCtrl.Put("/events/:id", newadmin.UpdateEvent)
	newadminCtrl.Delete("/events/:id", newadmin.DeleteEvent)

	newadminCtrl.Get("/play", newadmin.ListPlays)
	newadminCtrl.Get("/play/:id", newadmin.GetPlay)
	newadminCtrl.Post("/play", newadmin.CreatePlay)
	newadminCtrl.Put("/play/:id", newadmin.UpdatePlay)
	newadminCtrl.Delete("/play/:id", newadmin.DeletePlay)

	newadminCtrl.Get("/dining", newadmin.ListDinings)
	newadminCtrl.Get("/dining/:id", newadmin.GetDining)
	newadminCtrl.Post("/dining", newadmin.CreateDining)
	newadminCtrl.Put("/dining/:id", newadmin.UpdateDining)
	newadminCtrl.Delete("/dining/:id", newadmin.DeleteDining)

	newadminCtrl.Get("/users", newadmin.ListUsers)
	newadminCtrl.Get("/users/:id", newadmin.GetUser)
	newadminCtrl.Post("/users", newadmin.CreateUser)
	newadminCtrl.Put("/users/:id", newadmin.UpdateUser)
	newadminCtrl.Delete("/users/:id", newadmin.DeleteUser)
}
