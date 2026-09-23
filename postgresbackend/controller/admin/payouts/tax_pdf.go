package payouts

import (
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	"ticpin-backend/services/tax"
	"time"

	"github.com/gofiber/fiber/v2"
)

type TaxPDFRequest struct {
	Category    string `json:"category"` // "event", "play", "dining"
	OrganizerID string `json:"organizer_id"`
	ItemID      string `json:"item_id"`
}

type CategoryResponse struct {
	Categories []map[string]interface{} `json:"categories"`
}

type OrganizerItem struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

type ItemDetail struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Date         time.Time `json:"date"`
	Time         string    `json:"time"`
	BookingCount int       `json:"booking_count"`
	GrossAmount  float64   `json:"gross_amount"`
	NetAmount    float64   `json:"net_amount"`
}

// GetTaxPDFCategories returns available categories
func GetTaxPDFCategories(c *fiber.Ctx) error {
	categories := []map[string]interface{}{
		{
			"id":          "event",
			"title":       "Event Verticals",
			"description": "Concerts, festivals, live standup show tax reports",
			"color":       "bg-indigo-50 text-indigo-750 border-indigo-100",
			"icon":        "Music",
		},
		{
			"id":          "play",
			"title":       "Play Verticals",
			"description": "Turfs, sports complexes & court hire tax reports",
			"color":       "bg-emerald-50 text-[#0bb35f] border-emerald-100",
			"icon":        "Gamepad2",
		},
		{
			"id":          "dining",
			"title":       "Dining Verticals",
			"description": "Buffet tickets, club passes, dining tables tax reports",
			"color":       "bg-amber-50 text-amber-600 border-amber-100",
			"icon":        "Utensils",
		},
	}

	return c.JSON(fiber.Map{
		"categories": categories,
	})
}

// GetTaxPDFOrganizers returns organizers for a category with at least one booking
func GetTaxPDFOrganizers(c *fiber.Ctx) error {
	category := c.Query("category", "event")
	if category == "" {
		return c.Status(400).JSON(fiber.Map{"error": "category is required"})
	}

	organizerMap := make(map[string]*OrganizerItem)

	// Event Organizers
	if category == "event" || category == "" {
		var eventBookings []struct {
			OrganizerID string
		}
		config.DB.
			Distinct("organizer_id").
			Where("status IN ? AND organizer_id IS NOT NULL AND organizer_id != ''", bookingstatus.PayoutEligibleStatuses()).
			Table("bookings").
			Scan(&eventBookings)

		for _, eb := range eventBookings {
			if _, exists := organizerMap[eb.OrganizerID]; !exists {
				var org models.Organizer
				if err := config.DB.Where("id = ?", eb.OrganizerID).First(&org).Error; err == nil {
					organizerMap[eb.OrganizerID] = &OrganizerItem{
						ID:    org.ID,
						Name:  org.Name,
						Email: org.Email,
					}
				}
			}
		}
	}

	// Play Organizers
	if category == "play" || category == "" {
		var playBookings []struct {
			OrganizerID string
		}
		config.DB.
			Distinct("organizer_id").
			Where("status IN ? AND organizer_id IS NOT NULL AND organizer_id != ''", bookingstatus.PayoutEligibleStatuses()).
			Table("play_bookings").
			Scan(&playBookings)

		for _, pb := range playBookings {
			if _, exists := organizerMap[pb.OrganizerID]; !exists {
				var org models.Organizer
				if err := config.DB.Where("id = ?", pb.OrganizerID).First(&org).Error; err == nil {
					organizerMap[pb.OrganizerID] = &OrganizerItem{
						ID:    org.ID,
						Name:  org.Name,
						Email: org.Email,
					}
				}
			}
		}
	}

	// Dining Organizers
	if category == "dining" || category == "" {
		var diningBookings []struct {
			OrganizerID string
		}
		config.DB.
			Distinct("organizer_id").
			Where("status IN ? AND organizer_id IS NOT NULL AND organizer_id != ''", bookingstatus.PayoutEligibleStatuses()).
			Table("dining_bookings").
			Scan(&diningBookings)

		for _, db := range diningBookings {
			if _, exists := organizerMap[db.OrganizerID]; !exists {
				var org models.Organizer
				if err := config.DB.Where("id = ?", db.OrganizerID).First(&org).Error; err == nil {
					organizerMap[db.OrganizerID] = &OrganizerItem{
						ID:    org.ID,
						Name:  org.Name,
						Email: org.Email,
					}
				}
			}
		}
	}

	organizers := make([]*OrganizerItem, 0, len(organizerMap))
	for _, org := range organizerMap {
		organizers = append(organizers, org)
	}

	return c.JSON(fiber.Map{
		"organizers": organizers,
	})
}

// GetTaxPDFItems returns items (Events/Plays/Dining) for an organizer with booking count
func GetTaxPDFItems(c *fiber.Ctx) error {
	category := c.Query("category", "event")
	organizerID := c.Query("organizer_id", "")

	if category == "" || organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "category and organizer_id are required"})
	}

	var items []*ItemDetail

	if category == "event" {
		var events []models.Event
		config.DB.Where("organizer_id = ?", organizerID).Find(&events)

		for _, evt := range events {
			var bookings []models.Booking
			config.DB.
				Where("event_id = ? AND status IN ?", evt.ID, bookingstatus.PayoutEligibleStatuses()).
				Find(&bookings)

			if len(bookings) > 0 {
				grossTotal := 0.0
				netTotal := 0.0
				for _, b := range bookings {
					grossTotal += b.GrandTotal
					netTotal += b.GrandTotal * 0.94
				}

				items = append(items, &ItemDetail{
					ID:           evt.ID,
					Name:         evt.Name,
					Date:         evt.Date,
					Time:         evt.Time,
					BookingCount: len(bookings),
					GrossAmount:  grossTotal,
					NetAmount:    netTotal,
				})
			}
		}
	} else if category == "play" {
		var plays []models.Play
		config.DB.Where("organizer_id = ?", organizerID).Find(&plays)

		for _, play := range plays {
			var bookings []models.PlayBooking
			config.DB.
				Where("play_id = ? AND status IN ?", play.ID, bookingstatus.PayoutEligibleStatuses()).
				Find(&bookings)

			if len(bookings) > 0 {
				grossTotal := 0.0
				netTotal := 0.0
				for _, b := range bookings {
					grossTotal += b.GrandTotal
					netTotal += b.GrandTotal * 0.94
				}

				items = append(items, &ItemDetail{
					ID:           play.ID,
					Name:         play.Name,
					Date:         play.Date,
					Time:         play.Time,
					BookingCount: len(bookings),
					GrossAmount:  grossTotal,
					NetAmount:    netTotal,
				})
			}
		}
	} else if category == "dining" {
		var dinings []models.Dining
		config.DB.Where("organizer_id = ?", organizerID).Find(&dinings)

		for _, dining := range dinings {
			var bookings []models.DiningBooking
			config.DB.
				Where("dining_id = ? AND status IN ?", dining.ID, bookingstatus.PayoutEligibleStatuses()).
				Find(&bookings)

			if len(bookings) > 0 {
				grossTotal := 0.0
				netTotal := 0.0
				for _, b := range bookings {
					grossTotal += b.GrandTotal
					netTotal += b.GrandTotal * 0.94
				}

				items = append(items, &ItemDetail{
					ID:           dining.ID,
					Name:         dining.Name,
					Date:         dining.Date,
					Time:         dining.Time,
					BookingCount: len(bookings),
					GrossAmount:  grossTotal,
					NetAmount:    netTotal,
				})
			}
		}
	}

	return c.JSON(fiber.Map{
		"items": items,
	})
}

// GenerateTaxPDF generates and returns the tax PDF for download
func GenerateTaxPDF(c *fiber.Ctx) error {
	var req TaxPDFRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if req.Category == "" || req.OrganizerID == "" || req.ItemID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "category, organizer_id, and item_id are required"})
	}

	// Get organizer info
	var org models.Organizer
	if err := config.DB.Where("id = ?", req.OrganizerID).First(&org).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "organizer not found"})
	}

	// Fetch bookings and item details based on category
	var itemName string
	var itemDate time.Time
	var itemTime string
	var bookings []interface{}

	if req.Category == "event" {
		var evt models.Event
		if err := config.DB.Where("id = ?", req.ItemID).First(&evt).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "event not found"})
		}
		itemName = evt.Name
		itemDate = evt.Date
		itemTime = evt.Time

		var eventBookings []models.Booking
		config.DB.
			Where("event_id = ? AND status IN ?", req.ItemID, bookingstatus.PayoutEligibleStatuses()).
			Find(&eventBookings)

		for _, b := range eventBookings {
			bookings = append(bookings, b)
		}
	} else if req.Category == "play" {
		var play models.Play
		if err := config.DB.Where("id = ?", req.ItemID).First(&play).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "play not found"})
		}
		itemName = play.Name
		itemDate = play.Date
		itemTime = play.Time

		var playBookings []models.PlayBooking
		config.DB.
			Where("play_id = ? AND status IN ?", req.ItemID, bookingstatus.PayoutEligibleStatuses()).
			Find(&playBookings)

		for _, b := range playBookings {
			bookings = append(bookings, b)
		}
	} else if req.Category == "dining" {
		var dining models.Dining
		if err := config.DB.Where("id = ?", req.ItemID).First(&dining).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "dining not found"})
		}
		itemName = dining.Name
		itemDate = dining.Date
		itemTime = dining.Time

		var diningBookings []models.DiningBooking
		config.DB.
			Where("dining_id = ? AND status IN ?", req.ItemID, bookingstatus.PayoutEligibleStatuses()).
			Find(&diningBookings)

		for _, b := range diningBookings {
			bookings = append(bookings, b)
		}
	}

	if len(bookings) == 0 {
		return c.Status(404).JSON(fiber.Map{"error": "no bookings found for this item"})
	}

	// Generate PDF
	pdfBytes, err := tax.GenerateTaxPDF(itemName, itemDate, itemTime, org.Name, org.Email, org.Phone, bookings, req.Category)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": fmt.Sprintf("failed to generate PDF: %v", err)})
	}

	// Format filename: {ItemName}_{Date}.pdf
	dateStr := itemDate.Format("2006_01_02")
	filename := strings.ReplaceAll(strings.ToLower(itemName), " ", "_") + "_" + dateStr + ".pdf"

	c.Set("Content-Type", "application/pdf")
	c.Set("Content-Disposition", fmt.Sprintf("attachment; filename=\"%s\"", filename))
	c.Set("Content-Length", fmt.Sprintf("%d", len(pdfBytes)))

	return c.Send(pdfBytes)
}
