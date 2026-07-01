package newadmin

import (
	admincoupon "ticpin-backend/controller/admin/coupon"
	adminnotification "ticpin-backend/controller/admin/notification"
	adminoffer "ticpin-backend/controller/admin/offer"
	newadminctrl "ticpin-backend/controller/newadmin"
	orgmedia "ticpin-backend/controller/organizer/media"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func NewAdminRoutes(app *fiber.App) {
	auth := app.Group("/api/admin/newadmin/auth")
	auth.Post("/send-otp", newadminctrl.SendAdminOTP)
	auth.Post("/verify-otp", newadminctrl.VerifyAdminOTP)
	auth.Post("/logout", newadminctrl.LogoutAdmin)

	admin := app.Group("/api/admin/newadmin", middleware.RequireAdminPanelAuth, middleware.RequireAdmin)

	admin.Get("/events", newadminctrl.ListEvents)
	admin.Get("/events/:id", newadminctrl.GetEvent)
	admin.Post("/events", newadminctrl.CreateEvent)
	admin.Put("/events/:id", newadminctrl.UpdateEvent)
	admin.Delete("/events/:id", newadminctrl.DeleteEvent)
	admin.Get("/events/:id/operations", newadminctrl.GetEventOperations)
	admin.Get("/events/:id/bookings", newadminctrl.ListEventBookings)
	admin.Get("/events/:id/financials", newadminctrl.GetEventFinancials)
	admin.Get("/events/:id/inventory", newadminctrl.GetEventInventory)
	admin.Put("/events/:id/status", newadminctrl.UpdateEventStatusNew)
	admin.Put("/events/:id/sales", newadminctrl.UpdateEventSales)
	admin.Put("/events/:id/ticket-categories", newadminctrl.ReplaceEventTicketCategories)
	admin.Get("/events/:id/gates", newadminctrl.ListEventGates)
	admin.Post("/events/:id/gates", newadminctrl.CreateEventGate)
	admin.Delete("/events/:id/gates/:gateId", newadminctrl.DeleteEventGate)
	admin.Get("/events/:id/verifiers", newadminctrl.ListEventVerifiers)
	admin.Post("/events/:id/verifiers", newadminctrl.CreateEventVerifier)
	admin.Delete("/events/:id/verifiers/:phone", newadminctrl.DeleteEventVerifier)

	admin.Get("/play", newadminctrl.ListPlays)
	admin.Get("/play/:id", newadminctrl.GetPlay)
	admin.Post("/play", newadminctrl.CreatePlay)
	admin.Put("/play/:id", newadminctrl.UpdatePlay)
	admin.Delete("/play/:id", newadminctrl.DeletePlay)

	admin.Get("/dining", newadminctrl.ListDinings)
	admin.Get("/dining/:id", newadminctrl.GetDining)
	admin.Post("/dining", newadminctrl.CreateDining)
	admin.Put("/dining/:id", newadminctrl.UpdateDining)
	admin.Delete("/dining/:id", newadminctrl.DeleteDining)

	admin.Get("/users", newadminctrl.ListUsers)
	admin.Get("/users/:id", newadminctrl.GetUser)
	admin.Post("/users", newadminctrl.CreateUser)
	admin.Put("/users/:id", newadminctrl.UpdateUser)
	admin.Delete("/users/:id", newadminctrl.DeleteUser)
	admin.Get("/organizers", newadminctrl.ListOrganizers)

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

	// Chat support sessions endpoints
	admin.Get("/chat/sessions", newadminctrl.ListChatSessions)
	admin.Get("/chat/sessions/:sessionId/messages", newadminctrl.GetChatMessages)
	admin.Post("/chat/sessions/:sessionId/messages", newadminctrl.SendChatMessage)
	admin.Post("/chat/sessions/:sessionId/accept", newadminctrl.AcceptChatSession)
	admin.Post("/chat/sessions/:sessionId/end", newadminctrl.EndChatSession)
	admin.Put("/chat/sessions/:sessionId/read", newadminctrl.MarkChatAsRead)

	admin.Post("/upload-media", orgmedia.UploadMedia)
}
