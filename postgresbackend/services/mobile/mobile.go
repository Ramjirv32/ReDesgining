package mobile

import (
	"errors"
	"strings"
	"time"
	bookingservice "ticpin-backend/services/booking"
	diningservice "ticpin-backend/services/dining"
	eventservice "ticpin-backend/services/event"
	offerservice "ticpin-backend/services/offer"
	playservice "ticpin-backend/services/play"
	otpservice "ticpin-backend/services/otp"
	userservice "ticpin-backend/services/user"
	"ticpin-backend/models"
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
	events, _, err := eventservice.GetAll("", "", 10, "")
	if err != nil {
		events = nil
	}

	dinings, _, err := diningservice.GetAll("", 10, "")
	if err != nil {
		dinings = nil
	}

	plays, _, err := playservice.GetAll("", "approved", 10, "")
	if err != nil {
		plays = nil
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
func GetEvents(category, city string, limit int, after string) (interface{}, string, error) {
	return eventservice.GetAll(category, city, limit, after)
}

// GetDinings retrieves dining venues with filters and pagination
func GetDinings(category string, limit int, after string) (interface{}, string, error) {
	return diningservice.GetAll(category, limit, after)
}

// GetPlays retrieves plays with filters and pagination
func GetPlays(category string, limit int, after string) (interface{}, string, error) {
	return playservice.GetAll(category, "approved", limit, after)
}

// SendOTP sends an OTP to a mobile phone number
func SendOTP(phone string) (bool, int, error) {
	if phone == "" {
		return false, 0, errors.New("phone number cannot be empty")
	}
	return otpservice.SendOTP(phone, "play")
}

// VerifyOTP verifies the OTP token (phone:code) and logs in/creates the user
func VerifyOTP(token string) (*models.User, error) {
	identifier, err := otpservice.VerifyOTP(token)
	if err != nil {
		return nil, err
	}

	phone := identifier
	if strings.HasPrefix(phone, "+91") {
		phone = phone[3:]
	}

	return userservice.Login(phone)
}
