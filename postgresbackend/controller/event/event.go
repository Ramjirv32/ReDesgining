package event

import (
	"net/url"
	"ticpin-backend/cache"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	eventservice "ticpin-backend/services/event"
	offersvc "ticpin-backend/services/offer"
	shortlinksvc "ticpin-backend/services/shortlink"
	"time"

	"github.com/gofiber/fiber/v2"
)

func GetAllEvents(c *fiber.Ctx) error {
	category := c.Query("category")
	artist := c.Query("artist")
	limit, _ := c.ParamsInt("limit", 20)
	if l := c.QueryInt("limit"); l > 0 {
		limit = l
	}
	after := c.Query("after")

	events, nextCursor, err := eventservice.GetAll(category, artist, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	for i := range events {
		redactPrivateEventFields(&events[i])
		compactPublicEventListFields(&events[i])
	}

	return c.Status(fiber.StatusOK).JSON(fiber.Map{"data": events, "next_cursor": nextCursor})
}

func GetEventByID(c *fiber.Ctx) error {
	id := c.Params("id")

	for {
		decoded, err := url.PathUnescape(id)
		if err != nil || decoded == id {
			break
		}
		id = decoded
	}
	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("event", id); ok {
		if e, ok := cached.(*models.Event); ok {
			if !eventservice.IsViewable(e, time.Now()) {
				return c.Status(404).JSON(fiber.Map{"error": "Event not found"})
			}
			eventservice.UpdateDynamicPriceStartsFrom(e)
			eventservice.UpdateLayoutAvailability(e)
			if e.ShortURL == "" {
				if link, err := shortlinksvc.GetOrCreateForEvent(e.Slug); err == nil && link != nil {
					e.ShortURL = link.ShortURL
					e.ShortCode = link.ShortCode
				}
			}
			publicEvent := *e
			redactPrivateEventFields(&publicEvent)
			return c.JSON(publicEvent)
		}
		// Unknown cache values are treated as a miss. Never serialize an
		// unredacted cached payload to a public caller.
	}
	event, err := eventservice.GetByID(id, false)
	if err != nil || !eventservice.IsViewable(event, time.Now()) {
		return c.Status(404).JSON(fiber.Map{"error": "Event not found"})
	}
	eventservice.UpdateDynamicPriceStartsFrom(event)
	eventservice.UpdateLayoutAvailability(event)
	if link, err := shortlinksvc.GetOrCreateForEvent(event.Slug); err == nil && link != nil {
		event.ShortURL = link.ShortURL
		event.ShortCode = link.ShortCode
	}
	cm.SetEntity("event", id, event, cache.TTLMedium)
	if event.ID != "" && event.ID != id {
		cm.SetEntity("event", event.ID, event, cache.TTLMedium)
	}
	if event.Slug != "" && event.Slug != id {
		cm.SetEntity("event", event.Slug, event, cache.TTLMedium)
	}
	publicEvent := *event
	redactPrivateEventFields(&publicEvent)
	return c.Status(fiber.StatusOK).JSON(publicEvent)
}

func redactPrivateEventFields(event *models.Event) {
	event.OrganizerID = ""
	event.Payment = models.PaymentDetails{}
	event.PointsOfContact = nil
	event.SalesNotifications = nil
}

func compactPublicEventListFields(event *models.Event) {
	// Card/list responses do not need detail-page content or the seat-map JSON.
	event.GalleryURLs = nil
	event.Guide = models.EventGuide{}
	event.EventInstructions = ""
	event.ProhibitedItems = nil
	event.FAQs = nil
	event.LayoutJSON = ""
	event.Terms = ""
}

func GetEventAvailability(c *fiber.Ctx) error {
	eventId := c.Params("id")

	for {
		decoded, err := url.PathUnescape(eventId)
		if err != nil || decoded == eventId {
			break
		}
		eventId = decoded
	}

	event, err := eventservice.GetByID(eventId, false)
	if err != nil || !eventservice.IsViewable(event, time.Now()) {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}

	availability, err := bookingsvc.GetAvailability(event.ID)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	return c.Status(fiber.StatusOK).JSON(fiber.Map{"booked": availability})
}

func GetEventOffers(c *fiber.Ctx) error {
	eventId := c.Params("id")

	for {
		decoded, err := url.PathUnescape(eventId)
		if err != nil || decoded == eventId {
			break
		}
		eventId = decoded
	}

	event, err := eventservice.GetByID(eventId, false)
	if err != nil || !eventservice.IsViewable(event, time.Now()) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "event not found"})
	}
	offers, err := offersvc.GetForEntity("event", event.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to load event offers"})
	}

	return c.Status(fiber.StatusOK).JSON(offers)
}
