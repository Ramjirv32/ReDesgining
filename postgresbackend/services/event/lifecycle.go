package event

import (
	"strings"
	"time"

	"ticpin-backend/models"
)

// Event lifecycle states for booking
type BookingLifecycle string

const (
	BookingLifecyclePending  BookingLifecycle = "pending"  // not approved
	BookingLifecycleApproved BookingLifecycle = "approved" // approved but not yet open
	BookingLifecycleOpen     BookingLifecycle = "open"     // approved and within booking window
	BookingLifecycleClosed   BookingLifecycle = "closed"   // booking window closed, paused, cancelled, or sold out
	BookingLifecycleExpired  BookingLifecycle = "expired"  // event has ended
)

// EventLifecycleResponse contains the derived lifecycle state for an event
type EventLifecycleResponse struct {
	Status          BookingLifecycle `json:"status"`
	CanBook         bool             `json:"can_book"`
	BookingReason   string           `json:"booking_reason,omitempty"`
	TicketOpenDate  *time.Time       `json:"ticket_open_date,omitempty"`
	TicketCloseDate *time.Time       `json:"ticket_close_date,omitempty"`
	EventEndDate    *time.Time       `json:"event_end_date,omitempty"`
	CurrentTime     time.Time        `json:"current_time"`
}

// BookingLifecycleFor returns the booking lifecycle state for an event
func BookingLifecycleFor(e *models.Event, now time.Time) BookingLifecycle {
	if e == nil {
		return BookingLifecycleClosed
	}

	// Check if event is cancelled
	if e.IsCanceled || strings.EqualFold(e.Status, "cancelled") {
		return BookingLifecycleClosed
	}

	// Check if sales are paused
	if e.IsSalesPaused {
		return BookingLifecycleClosed
	}

	// Check if event is not approved
	if !strings.EqualFold(e.Status, "approved") {
		return BookingLifecyclePending
	}

	// Get timezone-aware times
	location, err := time.LoadLocation(e.Timezone)
	if err != nil || e.Timezone == "" {
		location, _ = time.LoadLocation("Asia/Kolkata")
	}
	if location == nil {
		location = time.UTC
	}

	current := now.In(location)
	eventStart := e.Date.In(location)

	// Determine event end time
	eventEnd := eventStart
	if e.EventEndDate != nil {
		eventEnd = e.EventEndDate.In(location)
	} else {
		eventEnd = time.Date(eventStart.Year(), eventStart.Month(), eventStart.Day(), 23, 59, 59, 999999999, location)
	}

	// Check if event has expired (event end time has passed)
	if current.After(eventEnd) || current.Equal(eventEnd) {
		return BookingLifecycleExpired
	}

	// Check ticket open date
	if e.TicketOpenDate != nil {
		ticketOpen := e.TicketOpenDate.In(location)
		if current.Before(ticketOpen) {
			return BookingLifecycleApproved // approved but not yet open
		}
	}

	// Check ticket close date
	if e.TicketCloseDate != nil {
		ticketClose := e.TicketCloseDate.In(location)
		if current.After(ticketClose) || current.Equal(ticketClose) {
			return BookingLifecycleClosed // booking window closed
		}
	}

	// If we get here, the event is approved and within the booking window
	return BookingLifecycleOpen
}

// GetEventLifecycle returns a detailed lifecycle response for an event
func GetEventLifecycle(e *models.Event, now time.Time) EventLifecycleResponse {
	lifecycle := BookingLifecycleFor(e, now)

	response := EventLifecycleResponse{
		Status:          lifecycle,
		CanBook:         lifecycle == BookingLifecycleOpen,
		CurrentTime:     now,
		TicketOpenDate:  e.TicketOpenDate,
		TicketCloseDate: e.TicketCloseDate,
		EventEndDate:    e.EventEndDate,
	}

	// Set booking reason based on lifecycle state
	switch lifecycle {
	case BookingLifecyclePending:
		response.BookingReason = "Event is not yet approved"
	case BookingLifecycleApproved:
		response.BookingReason = "Ticket sales have not opened yet"
	case BookingLifecycleClosed:
		if e.IsSalesPaused {
			response.BookingReason = "Ticket sales are paused"
		} else if e.IsCanceled || strings.EqualFold(e.Status, "cancelled") {
			response.BookingReason = "Event has been cancelled"
		} else if e.TicketCloseDate != nil {
			response.BookingReason = "Ticket sales have closed"
		} else {
			response.BookingReason = "Booking is not available"
		}
	case BookingLifecycleExpired:
		response.BookingReason = "Event has ended"
	case BookingLifecycleOpen:
		response.BookingReason = ""
	}

	return response
}

// IsViewable checks if an event should be accessible on public read/detail endpoints.
// Pre-sales and closed-ticket events ARE viewable on detail pages, but expired/cancelled/unapproved events are NOT.
func IsViewable(e *models.Event, now time.Time) bool {
	if e == nil || !strings.EqualFold(e.Status, "approved") || e.IsCanceled {
		return false
	}
	lifecycle := BookingLifecycleFor(e, now)
	return lifecycle != BookingLifecycleExpired
}

// IsBookable checks if an event is currently bookable
func IsBookable(e *models.Event, now time.Time) bool {
	lifecycle := BookingLifecycleFor(e, now)
	return lifecycle == BookingLifecycleOpen
}

// ApplyLifecycleToDTO applies lifecycle state to a PublicEventDTO
func ApplyLifecycleToDTO(dto *models.PublicEventDTO, now time.Time) {
	lifecycle := GetEventLifecycle(&models.Event{
		Status:          dto.Status,
		TicketOpenDate:  dto.TicketOpenDate,
		TicketCloseDate: dto.TicketCloseDate,
		EventEndDate:    dto.EventEndDate,
		Timezone:        dto.Timezone,
		IsSalesPaused:   dto.IsSalesPaused,
		IsCanceled:      dto.IsCanceled,
		Date:            dto.Date,
	}, now)

	dto.LifecycleState = string(lifecycle.Status)
	dto.CanBook = lifecycle.CanBook
	dto.BookingReason = lifecycle.BookingReason
}

// Legacy lifecycle status for backward compatibility
type LifecycleStatus string

const (
	LifecycleUpcoming  LifecycleStatus = "upcoming"
	LifecycleLive      LifecycleStatus = "live"
	LifecycleCompleted LifecycleStatus = "completed"
	LifecycleCancelled LifecycleStatus = "cancelled"
)

// LifecycleStatusFor returns the event's time-based lifecycle without changing
// the approval status stored in Event.Status (legacy function for backward compatibility)
func LifecycleStatusFor(e *models.Event, now time.Time) LifecycleStatus {
	if e == nil {
		return LifecycleCompleted
	}
	if e.IsCanceled || strings.EqualFold(e.Status, "cancelled") {
		return LifecycleCancelled
	}

	location, err := time.LoadLocation(e.Timezone)
	if err != nil || e.Timezone == "" {
		location, _ = time.LoadLocation("Asia/Kolkata")
	}
	if location == nil {
		location = time.UTC
	}

	current := now.In(location)
	startDate := e.Date.In(location)
	start := time.Date(startDate.Year(), startDate.Month(), startDate.Day(), 0, 0, 0, 0, location)
	for _, layout := range []string{"15:04", "15:04:05", "3:04 PM", "3:04PM", "3 PM", "3PM"} {
		if parsed, errParse := time.ParseInLocation(layout, strings.TrimSpace(e.Time), location); errParse == nil {
			start = time.Date(startDate.Year(), startDate.Month(), startDate.Day(), parsed.Hour(), parsed.Minute(), parsed.Second(), 0, location)
			break
		}
	}
	end := start
	if e.EventEndDate != nil && !e.EventEndDate.IsZero() {
		end = e.EventEndDate.In(location)
	} else {
		end = time.Date(startDate.Year(), startDate.Month(), startDate.Day(), 23, 59, 59, 999999999, location)
	}

	switch {
	case current.Before(start):
		return LifecycleUpcoming
	case current.After(end):
		return LifecycleCompleted
	default:
		return LifecycleLive
	}
}
