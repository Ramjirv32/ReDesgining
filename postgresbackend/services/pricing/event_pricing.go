package pricing

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	couponsvc "ticpin-backend/services/coupon"
	eventsvc "ticpin-backend/services/event"
	offersvc "ticpin-backend/services/offer"
	passsvc "ticpin-backend/services/pass"

	"gorm.io/gorm"
)

type PricingOfferSnapshot struct {
	ID             string  `json:"id"`
	Title          string  `json:"title"`
	DiscountType   string  `json:"discount_type"`
	DiscountValue  float64 `json:"discount_value"`
	DiscountAmount float64 `json:"discount_amount"`
}

type PricingCouponSnapshot struct {
	Code           string  `json:"code"`
	DiscountAmount float64 `json:"discount_amount"`
}

type EventPricingParams struct {
	UserID         string                 `json:"user_id"`
	UserEmail      string                 `json:"user_email"`
	EventID        string                 `json:"event_id"`
	ReservationID  string                 `json:"reservation_id"`
	Tickets        []models.BookingTicket `json:"tickets,omitempty"`
	CouponCode     string                 `json:"coupon_code"`
	OfferID        string                 `json:"offer_id"`
	UseTicpass     bool                   `json:"use_ticpass"`
	DonationAmount float64                `json:"donation_amount"`
	BillingState   string                 `json:"billing_state"`
	// PreferTickets lets a caller quote an unsaved cart even when a stale active
	// reservation exists. Defaults to false so existing clients are unaffected.
	PreferTickets bool `json:"prefer_tickets"`
}

type EventPricingResult struct {
	TicketSubtotal           float64                  `json:"ticket_subtotal"`
	DiscountedTicketSubtotal float64                  `json:"discounted_ticket_subtotal"`
	BookingFee               float64                  `json:"booking_fee"`
	PlatformFeeBeforeGST     float64                  `json:"platform_fee_before_gst"`
	TotalGST                 float64                  `json:"total_gst"`
	CGST                     float64                  `json:"cgst"`
	SGST                     float64                  `json:"sgst"`
	IGST                     float64                  `json:"igst"`
	AutomaticOffer           *PricingOfferSnapshot    `json:"automatic_offer"`
	Coupon                   *PricingCouponSnapshot   `json:"coupon"`
	TicpassApplied           bool                     `json:"ticpass_applied"`
	TicpassDiscountAmount    float64                  `json:"ticpass_discount_amount"`
	TotalDiscount            float64                  `json:"total_discount"`
	DonationAmount           float64                  `json:"donation_amount"`
	GrandTotal               float64                  `json:"grand_total"`
	OrganizerID              string                   `json:"organizer_id,omitempty"`
	OrganizerState           string                   `json:"organizer_state,omitempty"`
	Tickets                  []models.BookingTicket   `json:"tickets,omitempty"`
	Reservation              *models.EventReservation `json:"-"`
	Event                    *models.Event            `json:"-"`
}

func CalculateEventPricing(params EventPricingParams) (*EventPricingResult, error) {
	return CalculateEventPricingTx(config.DB, params, false)
}

func CalculateEventPricingTx(tx *gorm.DB, params EventPricingParams, allowExpiredReservation bool) (*EventPricingResult, error) {
	if params.EventID == "" {
		return nil, errors.New("event_id is required")
	}

	if params.DonationAmount < 0 {
		return nil, errors.New("donation amount cannot be negative")
	}

	// 1. Fetch Event and ticket categories
	var event models.Event
	if err := tx.Preload("TicketCategories").Where("id = ?", params.EventID).First(&event).Error; err != nil {
		return nil, errors.New("event not found")
	}
	if event.Status != "approved" {
		return nil, errors.New("event is not approved for booking")
	}
	if event.IsCanceled {
		return nil, errors.New("event has been cancelled")
	}
	if event.IsSalesPaused {
		return nil, errors.New("event ticket sales are currently paused")
	}
	if !allowExpiredReservation {
		lifecycle := eventsvc.GetEventLifecycle(&event, time.Now())
		if !lifecycle.CanBook {
			if lifecycle.BookingReason != "" {
				return nil, errors.New(lifecycle.BookingReason)
			}
			return nil, errors.New("event is not open for booking")
		}
	}

	ticketCategories := event.TicketCategories
	if event.IsLayoutBased && event.LayoutJSON != "" {
		var layout struct {
			Elements []struct {
				Type        string  `json:"type"`
				SectionType string  `json:"sectionType"`
				Name        string  `json:"name"`
				Price       float64 `json:"price"`
				Capacity    int     `json:"capacity"`
			} `json:"elements"`
		}
		if err := json.Unmarshal([]byte(event.LayoutJSON), &layout); err == nil {
			var extracted []models.TicketCategory
			for _, el := range layout.Elements {
				if el.Type == "section" && el.SectionType == "class" {
					name := el.Name
					if name == "" {
						name = "Unnamed Section"
					}
					extracted = append(extracted, models.TicketCategory{
						Name:     name,
						Price:    el.Price,
						Capacity: el.Capacity,
					})
				}
			}
			if len(extracted) > 0 {
				ticketCategories = extracted
			}
		}
	}

	// 2. Fetch and Validate Reservation (or fallback to provided tickets)
	var reservation models.EventReservation
	var rawTickets []models.BookingTicket

	hasReservation := false
	if params.ReservationID != "" {
		resQuery := tx.Preload("Tickets")
		if allowExpiredReservation {
			resQuery = resQuery.Where("id = ? AND event_id = ? AND (booking_id IS NULL OR booking_id = '')", params.ReservationID, event.ID)
		} else {
			resQuery = resQuery.Where(
				"id = ? AND event_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
				params.ReservationID, event.ID, time.Now(), time.Now(),
			)
		}
		if params.UserID != "" {
			resQuery = resQuery.Where("user_id = ?", params.UserID)
		}
		if err := resQuery.First(&reservation).Error; err == nil && len(reservation.Tickets) > 0 {
			hasReservation = true
			for _, rt := range reservation.Tickets {
				rawTickets = append(rawTickets, models.BookingTicket{
					Category: rt.Category,
					Quantity: rt.Quantity,
				})
			}
		}
	}

	// Explicitly provided tickets win over a leftover active reservation only when
	// the caller opts in (the mobile app quotes before it holds a reservation).
	if !hasReservation && params.PreferTickets && len(params.Tickets) > 0 {
		rawTickets = params.Tickets
	}

	// Fallback to the user's active reservation.
	if !hasReservation && len(rawTickets) == 0 && params.UserID != "" {
		var userRes models.EventReservation
		if err := tx.Preload("Tickets").Where(
			"event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
			event.ID, params.UserID, time.Now(), time.Now(),
		).Order("created_at desc").First(&userRes).Error; err == nil && len(userRes.Tickets) > 0 {
			hasReservation = true
			reservation = userRes
			for _, rt := range userRes.Tickets {
				rawTickets = append(rawTickets, models.BookingTicket{
					Category: rt.Category,
					Quantity: rt.Quantity,
				})
			}
		}
	}

	// Fallback to directly provided tickets if no valid reservation found.
	if !hasReservation && len(rawTickets) == 0 && len(params.Tickets) > 0 {
		rawTickets = params.Tickets
	}

	if len(rawTickets) == 0 {
		return nil, errors.New("active reservation or tickets required")
	}

	// 3. Compute ticket subtotal from authoritative ticket prices
	var ticketSubtotal float64
	var bookingTickets []models.BookingTicket

	for _, rt := range rawTickets {
		if rt.Quantity <= 0 {
			continue
		}
		var categoryPrice float64
		found := false
		for _, tc := range ticketCategories {
			if strings.EqualFold(strings.TrimSpace(tc.Name), strings.TrimSpace(rt.Category)) {
				categoryPrice = tc.Price
				found = true
				break
			}
		}
		if !found {
			if rt.Price > 0 {
				categoryPrice = rt.Price
				found = true
			} else {
				return nil, fmt.Errorf("ticket category %s not found on event", rt.Category)
			}
		}

		linePrice := categoryPrice * float64(rt.Quantity)
		ticketSubtotal += linePrice
		bookingTickets = append(bookingTickets, models.BookingTicket{
			Category: rt.Category,
			Price:    categoryPrice,
			Quantity: rt.Quantity,
		})
	}

	if ticketSubtotal <= 0 {
		return nil, errors.New("invalid ticket subtotal")
	}

	// 4. Validate Requested Offer or Find Best Automatic Event Offer
	var offerSnapshot *PricingOfferSnapshot
	var offerDiscount float64
	if params.OfferID != "" {
		offerRes, err := offersvc.ValidateOfferTx(tx, params.OfferID, "event", params.EventID, ticketSubtotal)
		if err != nil {
			return nil, fmt.Errorf("offer_invalid: %w", err)
		}
		if offerRes != nil && offerRes.DiscountAmount > 0 {
			offerDiscount = offerRes.DiscountAmount
			offerSnapshot = &PricingOfferSnapshot{
				ID:             offerRes.Offer.ID,
				Title:          offerRes.Offer.Title,
				DiscountType:   offerRes.Offer.DiscountType,
				DiscountValue:  offerRes.Offer.DiscountValue,
				DiscountAmount: offerDiscount,
			}
		}
	} else {
		bestOfferResult, err := offersvc.GetBestOfferForEntityTx(tx, "event", params.EventID, ticketSubtotal)
		if err == nil && bestOfferResult != nil && bestOfferResult.DiscountAmount > 0 {
			offerDiscount = bestOfferResult.DiscountAmount
			offerSnapshot = &PricingOfferSnapshot{
				ID:             bestOfferResult.Offer.ID,
				Title:          bestOfferResult.Offer.Title,
				DiscountType:   bestOfferResult.Offer.DiscountType,
				DiscountValue:  bestOfferResult.Offer.DiscountValue,
				DiscountAmount: offerDiscount,
			}
		}
	}

	// 5. Validate Coupon if supplied
	var couponSnapshot *PricingCouponSnapshot
	var couponDiscount float64
	if params.CouponCode != "" {
		couponRes, err := couponsvc.ValidateTx(tx, params.CouponCode, "event", ticketSubtotal, params.UserID, params.UserEmail, params.EventID)
		if err == nil && couponRes != nil && couponRes.DiscountAmount > 0 {
			couponDiscount = couponRes.DiscountAmount
			couponSnapshot = &PricingCouponSnapshot{
				Code:           couponRes.Coupon.Code,
				DiscountAmount: couponDiscount,
			}
		}
	}

	// 6. Ticpin Pass Discount
	var ticpassApplied bool
	var ticpassDiscount float64
	if params.UseTicpass && params.UserID != "" {
		pass, err := passsvc.GetActiveByUserIDTx(tx, params.UserID)
		if err == nil && pass != nil && pass.Benefits.EventsDiscountActive {
			ticpassDiscount = ticketSubtotal * 0.10
			ticpassApplied = true
		}
	}

	// 7. Cap total discounts at ticket subtotal
	rawTotalDiscount := offerDiscount + couponDiscount + ticpassDiscount
	totalDiscount := rawTotalDiscount
	if totalDiscount >= ticketSubtotal {
		totalDiscount = ticketSubtotal
	} else if (ticketSubtotal-totalDiscount) > 0 && (ticketSubtotal-totalDiscount) < 1.0 {
		// If discount would leave a fractional amount under ₹1.00, keep minimum payable at ₹1.00
		totalDiscount = math.Max(0, ticketSubtotal-1.0)
	}

	discountedTicketSubtotal := ticketSubtotal - totalDiscount
	if discountedTicketSubtotal < 0 {
		discountedTicketSubtotal = 0
	}

	// 8. Calculate Booking Fee (6% standard rule, with 2 decimal precision)
	bookingFeeGross := math.Round((ticketSubtotal*0.06)*100) / 100

	// 9. GST extraction (18% inclusive inside booking fee)
	platformFeeBeforeGST := math.Round((bookingFeeGross/1.18)*100) / 100
	totalGST := math.Round((bookingFeeGross-platformFeeBeforeGST)*100) / 100

	// Resolve organizer/supplier state for GST calculation
	organizerState := ""
	if event.OrganizerID != "" {
		var orgProfile models.OrganizerProfile
		if err := tx.Where("organizer_id = ?", event.OrganizerID).First(&orgProfile).Error; err == nil {
			organizerState = orgProfile.State
		}
	}
	if organizerState == "" {
		organizerState = "Tamil Nadu"
	}

	cleanStr := func(s string) string {
		return strings.ReplaceAll(strings.ToLower(strings.TrimSpace(s)), " ", "")
	}

	supplierStateClean := cleanStr(organizerState)
	var isIntraState bool

	if params.BillingState != "" {
		customerStateClean := cleanStr(params.BillingState)
		isIntraState = (customerStateClean == supplierStateClean)
	} else {
		// Default to intra-state if organizer/supplier state is Tamil Nadu
		isIntraState = (supplierStateClean == "tamilnadu" || supplierStateClean == "tn")
	}

	var cgst, sgst, igst float64
	if isIntraState {
		cgst = math.Round((totalGST/2)*100) / 100
		sgst = totalGST - cgst
		igst = 0
	} else {
		cgst = 0
		sgst = 0
		igst = totalGST
	}

	// 10. Grand total calculation
	grandTotal := math.Round((discountedTicketSubtotal+bookingFeeGross+params.DonationAmount)*100) / 100
	if grandTotal < 0 {
		grandTotal = 0
	} else if grandTotal > 0 && grandTotal < 1.0 {
		grandTotal = 1.0
	}

	return &EventPricingResult{
		TicketSubtotal:           ticketSubtotal,
		DiscountedTicketSubtotal: discountedTicketSubtotal,
		BookingFee:               bookingFeeGross,
		PlatformFeeBeforeGST:     platformFeeBeforeGST,
		TotalGST:                 totalGST,
		CGST:                     cgst,
		SGST:                     sgst,
		IGST:                     igst,
		AutomaticOffer:           offerSnapshot,
		Coupon:                   couponSnapshot,
		TicpassApplied:           ticpassApplied,
		TicpassDiscountAmount:    ticpassDiscount,
		TotalDiscount:            totalDiscount,
		DonationAmount:           params.DonationAmount,
		GrandTotal:               grandTotal,
		OrganizerID:              event.OrganizerID,
		OrganizerState:           organizerState,
		Tickets:                  bookingTickets,
		Reservation:              &reservation,
		Event:                    &event,
	}, nil
}
