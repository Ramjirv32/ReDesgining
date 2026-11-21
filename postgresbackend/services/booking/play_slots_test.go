package booking

import (
	"slices"
	"testing"
	"time"

	"ticpin-backend/models"
)

// The fixtures below assume these weekdays. Assert it so a wrong fixture fails
// with a clear message instead of a confusing slot-count mismatch.
func TestPlaySlotFixtureWeekdays(t *testing.T) {
	for date, want := range map[string]string{
		"2026-11-07": "Saturday",
		"2026-11-08": "Sunday",
		"2026-11-09": "Monday",
		"2026-11-10": "Tuesday",
	} {
		parsed, err := time.Parse("2006-01-02", date)
		if err != nil {
			t.Fatalf("fixture date %q does not parse: %v", date, err)
		}
		if got := parsed.Weekday().String(); got != want {
			t.Fatalf("fixture date %q is a %s, expected a %s", date, got, want)
		}
	}
}

func testPlan(start, end string) models.PlayPricingPlan {
	return models.PlayPricingPlan{StartTime: start, EndTime: end, Price: 800, WeekendPrice: 1200}
}

func testWindow(day, date, open, close string) models.PlayCustomAvailability {
	return models.PlayCustomAvailability{Day: day, Date: date, OpeningTime: open, ClosingTime: close, Price: 900}
}

const (
	fallbackOpen  = 6 * 60
	fallbackClose = 22 * 60
)

// (f) venueHoursForDate precedence: custom day/date match -> fixed plans[0] ->
// venueHours (plans union, then the legacy `time` column, then 06:00-22:00).
func TestVenueHoursForDatePrecedence(t *testing.T) {
	const saturday = "2026-11-07"
	const monday = "2026-11-09"

	cases := []struct {
		name      string
		play      models.Play
		date      string
		wantOpen  int
		wantClose int
	}{
		{
			name: "custom: day match",
			play: models.Play{
				PricingFormat: "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{
					testWindow("Monday", "", "17:00", "21:00"),
					testWindow("Saturday", "", "09:00", "13:00"),
				},
			},
			date: saturday, wantOpen: 540, wantClose: 780,
		},
		{
			name: "custom: day match ignores case and surrounding whitespace",
			play: models.Play{
				PricingFormat:        "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{testWindow("  sAtUrDaY ", "", "10:00", "12:00")},
			},
			date: saturday, wantOpen: 600, wantClose: 720,
		},
		{
			name: "custom: date match with an empty day",
			play: models.Play{
				PricingFormat:        "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{testWindow("", "2026-11-08", "10:00", "14:00")},
			},
			date: "2026-11-08", wantOpen: 600, wantClose: 840,
		},
		{
			name: "custom: date match does not fire on another date",
			play: models.Play{
				PricingFormat:        "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{testWindow("", "2026-11-08", "10:00", "14:00")},
			},
			date: saturday, wantOpen: fallbackOpen, wantClose: fallbackClose,
		},
		{
			name: "custom: first matching window wins, so array order decides",
			play: models.Play{
				PricingFormat: "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{
					testWindow("Saturday", "", "06:00", "08:00"),
					testWindow("", saturday, "20:00", "23:00"),
				},
			},
			date: saturday, wantOpen: 360, wantClose: 480,
		},
		{
			name: "custom: a window whose close is not after open is skipped",
			play: models.Play{
				PricingFormat: "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{
					testWindow("Saturday", "", "18:00", "10:00"),
					testWindow("Saturday", "", "07:00", "09:00"),
				},
			},
			date: saturday, wantOpen: 420, wantClose: 540,
		},
		{
			name: "custom: opening/closing periods are appended when set",
			play: models.Play{
				PricingFormat: "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{{
					Day: "Saturday", OpeningTime: "06:00", OpeningPeriod: "PM",
					ClosingTime: "10:00", ClosingPeriod: "PM",
				}},
			},
			date: saturday, wantOpen: 1080, wantClose: 1320,
		},
		{
			name: "custom: no matching window falls through to the plans union",
			play: models.Play{
				PricingFormat:        "custom",
				CustomAvailabilities: []models.PlayCustomAvailability{testWindow("Monday", "", "17:00", "21:00")},
				PricingPlans:         []models.PlayPricingPlan{testPlan("06:00", "10:00"), testPlan("16:00", "22:00")},
			},
			date: saturday, wantOpen: 360, wantClose: 1320,
		},
		{
			name: "fixed: only pricing_plans[0] is consulted",
			play: models.Play{
				PricingFormat: "fixed",
				PricingPlans:  []models.PlayPricingPlan{testPlan("17:00", "23:00"), testPlan("06:00", "12:00")},
			},
			date: monday, wantOpen: 1020, wantClose: 1380,
		},
		{
			name: "fixed: an unusable plans[0] falls through to the plans union",
			play: models.Play{
				PricingFormat: "fixed",
				PricingPlans: []models.PlayPricingPlan{
					testPlan("18:00", "09:00"),
					testPlan("06:00", "10:00"),
					testPlan("16:00", "22:00"),
				},
			},
			date: monday, wantOpen: 360, wantClose: 1320,
		},
		{
			name: "venueHours: earliest start and latest end across every plan",
			play: models.Play{
				PricingFormat: "hourly",
				PricingPlans:  []models.PlayPricingPlan{testPlan("06:00", "10:00"), testPlan("16:00", "22:00")},
			},
			date: monday, wantOpen: 360, wantClose: 1320,
		},
		{
			name: "venueHours: legacy `time` column when no plan parses",
			play: models.Play{Time: "07:00 AM - 09:00 PM"},
			date: monday, wantOpen: 420, wantClose: 1260,
		},
		{
			name: "venueHours: a reversed legacy `time` column is ignored",
			play: models.Play{Time: "10:00 PM - 06:00 AM"},
			date: monday, wantOpen: fallbackOpen, wantClose: fallbackClose,
		},
		{
			name: "venueHours: 06:00-22:00 fallback",
			play: models.Play{},
			date: monday, wantOpen: fallbackOpen, wantClose: fallbackClose,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			play := tc.play
			gotOpen, gotClose := venueHoursForDate(&play, tc.date)
			if gotOpen != tc.wantOpen || gotClose != tc.wantClose {
				t.Fatalf("venueHoursForDate(%s) = (%d, %d), want (%d, %d)",
					tc.date, gotOpen, gotClose, tc.wantOpen, tc.wantClose)
			}
		})
	}
}

// A non-canonical date (such as a full ISO timestamp) is parsed flexibly
// so custom windows still match accurately instead of falling back.
func TestVenueHoursForDateHandlesFlexibleDateFormat(t *testing.T) {
	play := models.Play{
		PricingFormat:        "custom",
		CustomAvailabilities: []models.PlayCustomAvailability{testWindow("Tuesday", "", "09:00", "13:00")},
	}

	open, close := venueHoursForDate(&play, "2026-11-10T00:00:00Z")
	if open != 540 || close != 780 {
		t.Fatalf("expected the custom Tuesday window for ISO timestamp date, got (%d, %d)", open, close)
	}

	open, close = venueHoursForDate(&play, "2026-11-10")
	if open != 540 || close != 780 {
		t.Fatalf("expected the custom Tuesday window for standard date, got (%d, %d)", open, close)
	}
}

func TestSlotCountAndGenerateSlots(t *testing.T) {
	slots := generateSlots(360, 1320)
	if len(slots) != slotCount(360, 1320) {
		t.Fatalf("generateSlots produced %d labels, slotCount says %d", len(slots), slotCount(360, 1320))
	}
	if len(slots) != 32 {
		t.Fatalf("expected 32 half-hour slots for 06:00-22:00, got %d", len(slots))
	}
	if slots[0] != "06:00 AM - 06:30 AM" {
		t.Fatalf("first label = %q", slots[0])
	}
	if last := slots[len(slots)-1]; last != "09:30 PM - 10:00 PM" {
		t.Fatalf("last label = %q", last)
	}

	// Contiguous: each label starts where the previous one ended.
	for i := 1; i < len(slots); i++ {
		if slotLabelStartMin(slots[i])-slotLabelStartMin(slots[i-1]) != slotMin {
			t.Fatalf("labels are not contiguous at index %d: %q then %q", i, slots[i-1], slots[i])
		}
	}

	// A window shorter than one slot yields nothing.
	if got := generateSlots(360, 375); len(got) != 0 {
		t.Fatalf("expected no labels for a 15-minute window, got %v", got)
	}
	if got := generateSlots(360, 390); len(got) != 1 {
		t.Fatalf("expected one label for a 30-minute window, got %v", got)
	}
}

func TestSlotIndex(t *testing.T) {
	cases := []struct {
		name     string
		open     int
		startMin int
		want     int
	}{
		{name: "on grid at open", open: 360, startMin: 360, want: 0},
		{name: "one slot in", open: 360, startMin: 390, want: 1},
		{name: "noon", open: 360, startMin: 720, want: 12},
		{name: "non-zero open", open: 1020, startMin: 1080, want: 2},
		{name: "before open", open: 360, startMin: 330, want: -1},
		{name: "one minute before open", open: 360, startMin: 359, want: -1},
		{name: "off grid by 15 minutes", open: 360, startMin: 375, want: -1},
		{name: "off grid by one minute", open: 360, startMin: 361, want: -1},
		// Not -1: slotIndex only checks grid alignment, not bounds. Callers must
		// guard with `si+duration > n` (services/booking/play.go:523).
		{name: "exactly at close returns an out-of-range index", open: 360, startMin: 1320, want: 32},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := slotIndex(tc.open, tc.startMin); got != tc.want {
				t.Fatalf("slotIndex(%d, %d) = %d, want %d", tc.open, tc.startMin, got, tc.want)
			}
		})
	}
}

// Every generated label must resolve back to its own index, otherwise the
// `labelToIdx` fast path and the `slotIndex` fallback in
// buildOccupiedGridExcludingBooking disagree.
func TestGeneratedLabelsRoundTripThroughSlotIndex(t *testing.T) {
	const open = 360
	slots := generateSlots(open, 1320)

	for i, label := range slots {
		startMin := slotLabelStartMin(label)
		if startMin < 0 {
			t.Fatalf("generated label %q does not parse", label)
		}
		if got := slotIndex(open, startMin); got != i {
			t.Fatalf("label %q (%d min) mapped to index %d, want %d", label, startMin, got, i)
		}
	}
}

// (g) slotLabelStartMin parsing and rejection.
func TestSlotLabelStartMin(t *testing.T) {
	valid := []struct {
		label string
		want  int
	}{
		{label: "06:00 PM - 06:30 PM", want: 18 * 60},
		{label: "6:00 PM - 7:00 PM", want: 18 * 60},
		{label: "06:00 AM - 06:30 AM", want: 6 * 60},
		{label: "12:00 AM - 12:30 AM", want: 0},
		{label: "12:00 PM - 12:30 PM", want: 12 * 60},
		{label: "18:00 - 18:30", want: 18 * 60},
		{label: "09:30 PM - 10:00 PM", want: 21*60 + 30},
	}

	for _, tc := range valid {
		t.Run("valid "+tc.label, func(t *testing.T) {
			if got := slotLabelStartMin(tc.label); got != tc.want {
				t.Fatalf("slotLabelStartMin(%q) = %d, want %d", tc.label, got, tc.want)
			}
		})
	}

	rejected := []string{
		"",
		"06:00 PM",
		"not a slot",
		"- 06:30 PM",
		"06:00PM - 06:30PM", // no space before the meridiem
		"24:00 - 24:30",
		"06:00 XM - 06:30 XM",
	}

	for _, label := range rejected {
		t.Run("rejected "+label, func(t *testing.T) {
			if got := slotLabelStartMin(label); got != -1 {
				t.Fatalf("slotLabelStartMin(%q) = %d, want -1", label, got)
			}
		})
	}
}

// slotLabelStartMin parses and validates BOTH start and end times.
// Malformed end times are strictly rejected.
func TestSlotLabelStartMinRejectsMalformedEndTime(t *testing.T) {
	for _, label := range []string{
		"06:00 PM - ",
		"06:00 PM - garbage",
		"06:00 PM - 07:00 PM extra",
		"06:00 PM - 05:00 PM", // end time before start time
	} {
		if got := slotLabelStartMin(label); got != -1 {
			t.Fatalf("slotLabelStartMin(%q) = %d, want -1 (should reject malformed end time)", label, got)
		}
	}
}

// `CreateSlotLock` locks ONE advisory key (services/booking/lock.go:72) while
// `CreatePlayTx` locks EVERY segment for every court (services/booking/play.go:533).
// The single-slot key must be a member of the multi-segment set, otherwise the
// two paths serialize on different locks and a lock/booking race is possible.
func TestPlaySlotLockKeysContainTheSingleSlotKey(t *testing.T) {
	const playID = "play-1"
	const date = "2026-11-10"

	slots := generateSlots(360, 1320)
	startIdx := slotIndex(360, slotLabelStartMin("06:00 PM - 06:30 PM"))
	if startIdx < 0 {
		t.Fatalf("fixture slot is not on the grid (index %d)", startIdx)
	}

	multi := playSlotLockKeys(playID, date, slots, startIdx, 2, []models.PlayBookingTicket{
		{Category: "Court 1", Quantity: 1},
		{Category: "Court 2", Quantity: 1},
	})

	single := playSlotAdvisoryKey(playID, date, "06:00 PM - 06:30 PM", "Court 1")
	if !slices.Contains(multi, single) {
		t.Fatalf("CreatePlayTx does not lock the key CreateSlotLock holds: %q not in %v", single, multi)
	}

	want := []string{
		"slot_lock:play:play-1:Court 1:2026-11-10:06:00 PM - 06:30 PM",
		"slot_lock:play:play-1:Court 1:2026-11-10:06:30 PM - 07:00 PM",
		"slot_lock:play:play-1:Court 2:2026-11-10:06:00 PM - 06:30 PM",
		"slot_lock:play:play-1:Court 2:2026-11-10:06:30 PM - 07:00 PM",
	}
	if !slices.Equal(multi, want) {
		t.Fatalf("playSlotLockKeys = %v, want %v", multi, want)
	}

	// Sorted and deduplicated, so concurrent transactions acquire in the same
	// order and cannot deadlock on each other's segment locks.
	if !slices.IsSorted(multi) {
		t.Fatalf("advisory keys are not sorted, lock ordering is not deterministic: %v", multi)
	}

	// Two tickets on the SAME court must not produce duplicate keys.
	duplicated := playSlotLockKeys(playID, date, slots, startIdx, 2, []models.PlayBookingTicket{
		{Category: "Court 1", Quantity: 2},
	})
	if len(duplicated) != 2 {
		t.Fatalf("expected 2 deduplicated keys, got %d: %v", len(duplicated), duplicated)
	}
}

// The advisory-lock key is built from the CANONICAL slot label.
// Unpadded and zero-padded spellings ("6:00 PM - 6:30 PM" vs "06:00 PM - 06:30 PM")
// resolve to the exact same advisory lock key so races are prevented.
func TestPlaySlotAdvisoryKeyIsCanonicalised(t *testing.T) {
	const playID = "play-1"
	const date = "2026-11-10"

	canonical := playSlotAdvisoryKey(playID, date, "06:00 PM - 06:30 PM", "Court 1")
	clientShaped := playSlotAdvisoryKey(playID, date, "6:00 PM - 6:30 PM", "Court 1")

	if canonical != clientShaped {
		t.Fatalf("expected both spellings to hash to the SAME canonical advisory lock, got %q vs %q", canonical, clientShaped)
	}

	canonicalMin := slotLabelStartMin("06:00 PM - 06:30 PM")
	clientMin := slotLabelStartMin("6:00 PM - 6:30 PM")
	if canonicalMin != clientMin {
		t.Fatalf("both labels should parse to the same start minute, got %d and %d", canonicalMin, clientMin)
	}
	if slotIndex(360, canonicalMin) != slotIndex(360, clientMin) {
		t.Fatal("both labels should resolve to the same grid index")
	}
}
