package event

import (
	eventctrl "ticpin-backend/controller/newadmin/event"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/events", eventctrl.ListEvents)
	router.Get("/events/:id", eventctrl.GetEvent)
	router.Post("/events", eventctrl.CreateEvent)
	router.Put("/events/:id", eventctrl.UpdateEvent)
	router.Delete("/events/:id", eventctrl.DeleteEvent)
	router.Get("/events/:id/operations", eventctrl.GetEventOperations)
	router.Get("/events/:id/bookings", eventctrl.ListEventBookings)
	router.Get("/events/:id/financials", eventctrl.GetEventFinancials)
	router.Get("/events/:id/inventory", eventctrl.GetEventInventory)
	router.Put("/events/:id/status", eventctrl.UpdateEventStatusNew)
	router.Put("/events/:id/sales", eventctrl.UpdateEventSales)
	router.Put("/events/:id/ticket-categories", eventctrl.ReplaceEventTicketCategories)
	router.Get("/events/:id/gates", eventctrl.ListEventGates)
	router.Post("/events/:id/gates", eventctrl.CreateEventGate)
	router.Delete("/events/:id/gates/:gateId", eventctrl.DeleteEventGate)
	router.Get("/events/:id/verifiers", eventctrl.ListEventVerifiers)
	router.Post("/events/:id/verifiers", eventctrl.CreateEventVerifier)
	router.Delete("/events/:id/verifiers/:phone", eventctrl.DeleteEventVerifier)
}
