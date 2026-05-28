package bookingctrl

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
)

func GetBookingDetails(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	bookingID := c.Params("id")
	fmt.Printf("DEBUG: GetBookingDetails called - ID: %s\n", bookingID)

	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	var booking interface{}
	var bookingType string

	fmt.Printf("DEBUG: Checking bookings table for booking_id: %s\n", bookingID)
	var eventBooking models.Booking
	err := config.DB.Where("booking_id = ?", bookingID).First(&eventBooking).Error
	if err == nil {
		fmt.Printf("DEBUG: Found in bookings table\n")
		booking = &eventBooking
		bookingType = "event"
	}

	if booking == nil {
		var playBooking models.PlayBooking
		err = config.DB.Where("booking_id = ?", bookingID).First(&playBooking).Error
		if err == nil {
			booking = &playBooking
			bookingType = "play"
		}
	}

	if booking == nil {
		var diningBooking models.DiningBooking
		err = config.DB.Where("booking_id = ?", bookingID).First(&diningBooking).Error
		if err == nil {
			booking = &diningBooking
			bookingType = "dining"
		}
	}

	if booking == nil {
		fmt.Printf("DEBUG: Booking not found with ID: %s\n", bookingID)
		return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
	}

	authUserID, _ := c.Locals("userId").(string)
	authPhone, _ := c.Locals("phone").(string)

	isOwner := false
	switch b := booking.(type) {
	case *models.Booking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
	case *models.PlayBooking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
	case *models.DiningBooking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
	}

	if !isOwner {
		fmt.Printf("SECURITY ALERT: Unauthorized access attempt to booking %s by user %s/%s\n", bookingID, authUserID, authPhone)
		return c.Status(403).JSON(fiber.Map{"error": "access denied: you do not own this booking"})
	}

	response := buildBookingResponse(booking, bookingType)
	fmt.Printf("DEBUG: Returning booking details response\n")
	return c.JSON(response)
}

func GetPublicBookingDetails(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	bookingID := c.Params("id")
	fmt.Printf("DEBUG: GetPublicBookingDetails called - ID: %s\n", bookingID)

	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	var booking interface{}
	var bookingType string

	var eventBooking models.Booking
	err := config.DB.Where("booking_id = ?", bookingID).First(&eventBooking).Error
	if err == nil {
		booking = &eventBooking
		bookingType = "event"
	}

	if booking == nil {
		var playBooking models.PlayBooking
		err = config.DB.Where("booking_id = ?", bookingID).First(&playBooking).Error
		if err == nil {
			booking = &playBooking
			bookingType = "play"
		}
	}

	if booking == nil {
		var diningBooking models.DiningBooking
		err = config.DB.Where("booking_id = ?", bookingID).First(&diningBooking).Error
		if err == nil {
			booking = &diningBooking
			bookingType = "dining"
		}
	}

	if booking == nil {
		return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
	}

	response := buildBookingResponse(booking, bookingType)
	fmt.Printf("DEBUG: Returning public booking details response\n")
	return c.JSON(response)
}

func buildBookingResponse(booking interface{}, bookingType string) fiber.Map {
	response := fiber.Map{
		"id":        "",
		"type":      bookingType,
		"status":    "booked",
		"booked_at": time.Now(),
	}

	switch bookingType {
	case "event":
		b := booking.(*models.Booking)
		var event models.Event
		config.DB.Where("id = ?", b.EventID).First(&event)

		formattedDate := ""
		if !event.Date.IsZero() {
			formattedDate = event.Date.Format("2006-01-02")
		}

		response["id"] = b.BookingID
		response["event_name"] = event.Name
		if event.LandscapeImageURL != "" {
			response["event_image_url"] = event.LandscapeImageURL
		} else {
			response["event_image_url"] = event.PortraitImageURL
		}
		response["venue_name"] = event.VenueName
		response["venue_address"] = event.VenueAddress
		response["date"] = formattedDate
		response["time"] = event.Time
		response["user_name"] = "User"
		response["user_email"] = b.UserEmail
		response["user_phone"] = b.UserPhone
		response["tickets"] = b.Tickets
		response["order_amount"] = b.OrderAmount
		response["booking_fee"] = b.BookingFee
		response["discount_amount"] = b.DiscountAmount
		response["grand_total"] = b.GrandTotal
		response["payment_method"] = b.PaymentGateway
		response["booked_at"] = b.BookedAt
		response["status"] = b.Status
		response["coupon_code"] = b.CouponCode
		response["offer_id"] = b.OfferID
		response["ticpass_applied"] = b.TicpassApplied

	case "play":
		b := booking.(*models.PlayBooking)
		var play models.Play
		config.DB.Where("id = ?", b.PlayID).First(&play)

		playImage := ""
		if play.LandscapeImageURL != "" {
			playImage = play.LandscapeImageURL
		} else {
			playImage = play.PortraitImageURL
		}

		response["id"] = b.BookingID
		response["event_name"] = play.Name
		response["event_image_url"] = play.PortraitImageURL
		response["play_image"] = playImage
		response["venue_name"] = b.VenueName
		if play.VenueAddress != "" {
			response["venue_address"] = play.VenueAddress
		} else {
			response["venue_address"] = b.VenueName
		}
		response["date"] = b.Date
		response["time"] = b.Slot
		response["duration"] = b.Duration
		response["user_name"] = "User"
		response["user_email"] = b.UserEmail
		response["user_phone"] = b.UserPhone
		response["tickets"] = b.Tickets
		response["order_amount"] = b.OrderAmount
		response["booking_fee"] = b.BookingFee
		response["discount_amount"] = b.DiscountAmount
		response["grand_total"] = b.GrandTotal
		response["payment_method"] = b.PaymentGateway
		response["booked_at"] = b.BookedAt
		response["status"] = b.Status
		response["coupon_code"] = b.CouponCode
		response["offer_id"] = b.OfferID
		response["ticpass_applied"] = b.TicpassApplied

	case "dining":
		b := booking.(*models.DiningBooking)
		var dining models.Dining
		config.DB.Where("id = ?", b.DiningID).First(&dining)

		response["id"] = b.BookingID
		response["event_name"] = dining.Name
		response["event_image_url"] = dining.PortraitImageURL
		response["venue_name"] = dining.VenueName
		response["venue_address"] = dining.VenueAddress
		response["date"] = b.Date
		response["time"] = b.TimeSlot
		response["user_name"] = "User"
		response["user_email"] = b.UserEmail
		response["user_phone"] = b.UserPhone
		response["tickets"] = []map[string]interface{}{
			{"category": "Table", "quantity": b.Guests, "price": b.OrderAmount},
		}
		response["order_amount"] = b.OrderAmount
		response["booking_fee"] = b.BookingFee
		response["discount_amount"] = b.DiscountAmount
		response["grand_total"] = b.GrandTotal
		response["payment_method"] = b.PaymentGateway
		response["booked_at"] = b.BookedAt
		response["status"] = b.Status
		response["coupon_code"] = b.CouponCode
		response["offer_id"] = b.OfferID
		response["ticpass_applied"] = b.TicpassApplied
	}

	return response
}
