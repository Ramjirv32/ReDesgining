package event

import (
	"testing"
	"time"
)

func TestValidateEventDatesAllowsTicketSalesWithin24HoursOfEvent(t *testing.T) {
	eventStart := time.Date(2026, time.September, 24, 18, 0, 0, 0, time.UTC)
	ticketOpen := eventStart.Add(-time.Hour)
	ticketClose := eventStart.Add(-30 * time.Minute)
	eventEnd := eventStart.Add(3 * time.Hour)

	if err := ValidateEventDates(&ticketOpen, &ticketClose, &eventStart, &eventEnd); err != nil {
		t.Fatalf("expected dates to be valid, got %v", err)
	}
}

func TestValidateEventDatesRejectsInvalidOrdering(t *testing.T) {
	eventStart := time.Date(2026, time.September, 24, 18, 0, 0, 0, time.UTC)
	ticketOpen := eventStart.Add(-time.Hour)
	ticketClose := ticketOpen.Add(-time.Minute)
	eventEnd := eventStart.Add(3 * time.Hour)

	if err := ValidateEventDates(&ticketOpen, &ticketClose, &eventStart, &eventEnd); err == nil {
		t.Fatal("expected ticket open/close ordering to be rejected")
	}
}
