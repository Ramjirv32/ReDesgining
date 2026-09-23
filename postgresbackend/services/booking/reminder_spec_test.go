package booking

import (
	"testing"
	"time"

	"ticpin-backend/models"
)

func TestParseReminderDateTimeHandlesDateOnlyAndTimeStrings(t *testing.T) {
	loc := time.FixedZone("IST", 5*60*60+30*60)

	cases := []struct {
		name      string
		date      string
		timeValue string
		want      time.Time
	}{
		{name: "date only", date: "2026-09-20", timeValue: "", want: time.Date(2026, 9, 20, 9, 0, 0, 0, loc)},
		{name: "iso datetime", date: "2026-09-20", timeValue: "2026-09-20T18:30:00+05:30", want: time.Date(2026, 9, 20, 18, 30, 0, 0, loc)},
		{name: "time only 24h", date: "2026-09-20", timeValue: "19:30", want: time.Date(2026, 9, 20, 19, 30, 0, 0, loc)},
		{name: "time only 12h", date: "2026-09-20", timeValue: "7:30 PM", want: time.Date(2026, 9, 20, 19, 30, 0, 0, loc)},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := parseReminderDateTime(tc.date, tc.timeValue, loc)
			if !got.Equal(tc.want) {
				t.Fatalf("parseReminderDateTime(%q, %q) = %v, want %v", tc.date, tc.timeValue, got, tc.want)
			}
		})
	}
}

func TestCalculateEventSchedule(t *testing.T) {
	loc := time.FixedZone("IST", 5*60*60+30*60)
	baseDate := time.Date(2026, 9, 25, 0, 0, 0, 0, loc)

	event := &models.Event{
		Date: baseDate,
		Time: "07:00 PM",
		Guide: models.EventGuide{
			GatesOpenBefore:      true,
			GatesOpenBeforeValue: 90,
			GatesOpenBeforeUnit:  "minutes",
		},
		Duration: "3 hours",
	}

	startAt, gateAt, endAt, gateStr := calculateEventSchedule(event, loc)

	wantStart := time.Date(2026, 9, 25, 19, 0, 0, 0, loc)
	wantGate := time.Date(2026, 9, 25, 17, 30, 0, 0, loc)
	wantEnd := time.Date(2026, 9, 25, 22, 0, 0, 0, loc)

	if !startAt.Equal(wantStart) {
		t.Errorf("startAt = %v, want %v", startAt, wantStart)
	}
	if !gateAt.Equal(wantGate) {
		t.Errorf("gateAt = %v, want %v", gateAt, wantGate)
	}
	if !endAt.Equal(wantEnd) {
		t.Errorf("endAt = %v, want %v", endAt, wantEnd)
	}
	if gateStr != "05:30 PM" {
		t.Errorf("gateStr = %q, want '05:30 PM'", gateStr)
	}
}

func TestReminderEligibilityHonorsWindow(t *testing.T) {
	loc := time.FixedZone("IST", 5*60*60+30*60)
	now := time.Now().In(loc)
	within := now.Add(3 * time.Hour)
	past := now.Add(-2 * time.Hour)
	farFuture := now.Add(30 * time.Hour)

	if !isReminderEligibleForDate(within, nil, loc) {
		t.Fatal("expected future event within 24h window to be eligible")
	}
	if isReminderEligibleForDate(past, nil, loc) {
		t.Fatal("expected past event to be ineligible")
	}
	if isReminderEligibleForDate(farFuture, nil, loc) {
		t.Fatal("expected event far in future to be ineligible for immediate reminder")
	}
}
