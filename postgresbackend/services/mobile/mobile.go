package mobile

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"ticpin-backend/models"
	bookingservice "ticpin-backend/services/booking"
	diningservice "ticpin-backend/services/dining"
	eventservice "ticpin-backend/services/event"
	offerservice "ticpin-backend/services/offer"
	otpservice "ticpin-backend/services/otp"
	playservice "ticpin-backend/services/play"
	userservice "ticpin-backend/services/user"
	"time"
)

// GetEventChooseTickets returns details, availability, and offers for a specific event
func GetEventChooseTickets(id string) (*models.Event, map[string]int, []models.EventOffer, error) {
	event, err := eventservice.GetByID(id, false)
	if err != nil || event == nil || !eventservice.IsViewable(event, time.Now()) {
		return nil, nil, nil, errors.New("event not found")
	}
	booked, _ := bookingservice.GetAvailability(event.ID)
	offers, _ := offerservice.GetForEntity("event", event.ID)
	return event, booked, offers, nil
}

// GetHomeData retrieves events, dinings, and plays for the mobile home page
func GetHomeData() (interface{}, interface{}, interface{}, error) {
	var events []models.Event
	var dinings []models.Dining
	var plays []models.Play
	var eventErr, diningErr, playErr error

	var wg sync.WaitGroup
	wg.Add(3)

	go func() {
		defer wg.Done()
		events, _, eventErr = eventservice.GetAll("", "", 10, "")
	}()
	go func() {
		defer wg.Done()
		dinings, _, diningErr = diningservice.GetAll("", 10, "")
	}()
	go func() {
		defer wg.Done()
		plays, _, playErr = playservice.GetAllForMobile("", 10, "")
	}()
	wg.Wait()

	if eventErr != nil || diningErr != nil || playErr != nil {
		return nil, nil, nil, fmt.Errorf(
			"mobile home data fetch failed (events: %v, dining: %v, plays: %v)",
			eventErr, diningErr, playErr,
		)
	}

	return events, dinings, plays, nil
}

// GetEventDetails returns a specific event and its active offers
func GetEventDetails(id string) (*models.Event, []models.EventOffer, error) {
	event, err := eventservice.GetByID(id, false)
	if err != nil || event == nil || !eventservice.IsViewable(event, time.Now()) {
		return nil, nil, errors.New("event not found")
	}
	eventservice.UpdateDynamicPriceStartsFrom(event)
	eventservice.UpdateLayoutAvailability(event)
	offers, _ := offerservice.GetForEntity("event", event.ID)
	return event, offers, nil
}

// GetDiningDetails returns a specific dining venue and its active offers
func GetDiningDetails(id string) (interface{}, []models.EventOffer, error) {
	dining, err := diningservice.GetByID(id, false)
	if err != nil || dining == nil || dining.Status != "approved" {
		return nil, nil, errors.New("dining not found")
	}
	offers, _ := offerservice.GetForEntity("dining", dining.ID)
	return dining, offers, nil
}

// GetPlayDetails returns a specific play and its active offers
func GetPlayDetails(id string) (interface{}, []models.EventOffer, error) {
	play, err := playservice.GetByID(id, false)
	if err != nil || play == nil || play.Status != "approved" {
		return nil, nil, errors.New("play not found")
	}
	offers, _ := offerservice.GetForEntity("play", play.ID)
	return play, offers, nil
}

// GetEvents retrieves events with filters and pagination
func GetEvents(category, city, date, artist string, limit int, after string) (interface{}, string, error) {
	return eventservice.GetAllForMobile(category, city, date, artist, limit, after)
}

// GetDinings retrieves dining venues with filters and pagination
func GetDinings(category string, limit int, after string) (interface{}, string, error) {
	return diningservice.GetAll(category, limit, after)
}

// GetPlays retrieves plays with filters and pagination
func GetPlays(category string, limit int, after string) (interface{}, string, error) {
	return playservice.GetAllForMobile(category, limit, after)
}

// SendOTP sends an OTP to a mobile phone number.
// Mobile clients ask for a resend freely, so an in-window resend reports the
// existing code as already sent instead of minting (and charging for) a new SMS.
// The web keeps the original behaviour via otpservice.SendOTP.
func SendOTP(phone string) (bool, int, error) {
	if phone == "" {
		return false, 0, errors.New("phone number cannot be empty")
	}

	normalized := otpservice.NormalizeIndianPhone(phone)
	if normalized == "" {
		return false, 0, errors.New("invalid Indian mobile number")
	}
	if active, remaining := otpservice.CheckCooldown(normalized); active {
		return true, remaining, nil
	}
	return otpservice.SendOTP(normalized, "play")
}

// VerifyOTP verifies the OTP token (phone:code) and logs in/creates the user
func VerifyOTP(token string) (*models.User, error) {
	parts := strings.SplitN(strings.TrimSpace(token), ":", 2)
	if len(parts) != 2 || strings.TrimSpace(parts[1]) == "" {
		return nil, errors.New("invalid token format")
	}

	normalized := otpservice.NormalizeIndianPhone(parts[0])
	if normalized == "" {
		return nil, errors.New("invalid Indian mobile number")
	}

	identifier, err := otpservice.VerifyOTP(normalized + ":" + strings.TrimSpace(parts[1]))
	if err != nil {
		return nil, err
	}

	return userservice.Login(identifier)
}
