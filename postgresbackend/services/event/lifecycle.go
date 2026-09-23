package event

import (
	"strings"
	"time"

	"ticpin-backend/models"
)

type LifecycleStatus string

const (
	LifecycleUpcoming  LifecycleStatus = "upcoming"
	LifecycleLive      LifecycleStatus = "live"
	LifecycleCompleted LifecycleStatus = "completed"
	LifecycleCancelled LifecycleStatus = "cancelled"
)

// LifecycleStatusFor returns the event's time-based lifecycle without changing
// the approval status stored in Event.Status.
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
	start := e.Date.In(location)
	end := start
	if e.EventEndDate != nil {
		end = e.EventEndDate.In(location)
	} else {
		end = time.Date(start.Year(), start.Month(), start.Day(), 23, 59, 59, 999999999, location)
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

func IsBookable(e *models.Event, now time.Time) bool {
	if e == nil || !strings.EqualFold(e.Status, "approved") {
		return false
	}
	status := LifecycleStatusFor(e, now)
	return status == LifecycleUpcoming || status == LifecycleLive
}
