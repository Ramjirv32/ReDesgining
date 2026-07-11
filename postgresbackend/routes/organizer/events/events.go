package events

import (
	ctrl "ticpin-backend/controller/organizer/events"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func EventsRoutes(app *fiber.App) {
	events := app.Group("/api/organizer/events")

	events.Post("/login", ctrl.EventsLogin)
	events.Post("/signin", ctrl.EventsSignin)
	events.Post("/verify", ctrl.VerifyOTP)
	events.Post("/resend-otp", ctrl.ResendOTP)
	events.Post("/google-auth", ctrl.GoogleAuth)

	events.Post("/setup", middleware.RequireAuth, ctrl.EventsSetup)
	events.Post("/submit-verification", middleware.RequireAuth, ctrl.SubmitVerification)
	events.Post("/create", middleware.RequireAuth, middleware.RequireCategoryApproval("events"), ctrl.CreateOrganizerEvent)
	events.Get("/list", middleware.RequireAuth, ctrl.GetOrganizerEvents)
	events.Get("/:id", middleware.RequireAuth, ctrl.GetOrganizerEventByID) // FIX #6: Add single event fetch
	events.Put("/:id", middleware.RequireAuth, ctrl.UpdateOrganizerEvent)
	events.Delete("/:id", middleware.RequireAuth, ctrl.DeleteOrganizerEvent)
	
	// PHASE 2 FIX #8: Image upload endpoints
	events.Post("/:id/upload-image", middleware.RequireAuth, ctrl.UploadEventImage)
	events.Post("/:id/upload-gallery", middleware.RequireAuth, ctrl.UploadEventGalleryImages)
	
	// PHASE 2 FIX #5: Event publish workflow
	events.Post("/:id/publish", middleware.RequireAuth, ctrl.PublishEvent)
	events.Post("/:id/unpublish", middleware.RequireAuth, ctrl.UnpublishEvent)
	events.Get("/:id/status", middleware.RequireAuth, ctrl.GetEventStatus)
}
