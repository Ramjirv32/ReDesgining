package booking

import (
	"context"
	"testing"

	"ticpin-backend/config"
	"ticpin-backend/models"
)

// withNilDB runs fn with `config.DB` forced to nil and restores it afterwards.
// Every helper in this file is expected to fail closed (return an error) rather
// than panic when PostgreSQL is unavailable.
func withNilDB(t *testing.T, fn func()) {
	t.Helper()
	original := config.DB
	config.DB = nil
	t.Cleanup(func() { config.DB = original })
	fn()
}

// (h) The janitor must report a missing database, not dereference a nil *gorm.DB.
func TestCleanupExpiredSlotLocksRequiresDatabase(t *testing.T) {
	withNilDB(t, func() {
		removed, err := CleanupExpiredSlotLocks(context.Background())

		if err == nil {
			t.Fatal("expected an error when config.DB is nil, got nil")
		}
		if removed != 0 {
			t.Fatalf("expected 0 rows removed when the database is unavailable, got %d", removed)
		}
		if err.Error() != "database unavailable" {
			t.Fatalf("unexpected error text: %q", err.Error())
		}
	})
}

// A cancelled context must not change the fail-closed behaviour: the guard runs
// before any query is attempted.
func TestCleanupExpiredSlotLocksRequiresDatabaseEvenWithACancelledContext(t *testing.T) {
	withNilDB(t, func() {
		ctx, cancel := context.WithCancel(context.Background())
		cancel()

		if _, err := CleanupExpiredSlotLocks(ctx); err == nil {
			t.Fatal("expected an error when config.DB is nil")
		}
	})
}

func TestCreateSlotLockRequiresDatabase(t *testing.T) {
	withNilDB(t, func() {
		lock, err := CreateSlotLock(context.Background(), models.LockRequest{
			LockKey:     "user-1",
			Type:        "play",
			ReferenceID: "play-1",
			Date:        "2026-11-10",
			Slot:        "06:00 PM - 06:30 PM",
			CourtName:   "Court 1",
		})

		if err == nil {
			t.Fatal("expected an error when config.DB is nil")
		}
		if lock != nil {
			t.Fatalf("expected no lock to be returned, got %+v", lock)
		}
		if err.Error() != "database unavailable" {
			t.Fatalf("unexpected error text: %q", err.Error())
		}
	})
}

func TestHasConvertiblePlayLocksRequiresDatabase(t *testing.T) {
	withNilDB(t, func() {
		ok, err := HasConvertiblePlayLocks("user-1", "play-1", "2026-11-10", "06:00 PM - 06:30 PM", []string{"Court 1"})

		if err == nil {
			t.Fatal("expected an error when config.DB is nil")
		}
		if ok {
			t.Fatal("expected no convertible locks to be reported")
		}
	})
}

// HasConvertiblePlayLocks short-circuits empty inputs cleanly and returns (false, nil)
// without attempting database queries.
func TestHasConvertiblePlayLocksShortCircuitsEmptyInputs(t *testing.T) {
	withNilDB(t, func() {
		cases := [][4]string{
			{"", "play-1", "2026-11-10", "06:00 PM - 06:30 PM"},
			{"user-1", "", "2026-11-10", "06:00 PM - 06:30 PM"},
			{"user-1", "play-1", "", "06:00 PM - 06:30 PM"},
			{"user-1", "play-1", "2026-11-10", ""},
		}

		for _, tc := range cases {
			ok, err := HasConvertiblePlayLocks(tc[0], tc[1], tc[2], tc[3], nil)
			if err != nil {
				t.Fatalf("HasConvertiblePlayLocks(%v) returned unexpected error: %v", tc, err)
			}
			if ok {
				t.Fatalf("HasConvertiblePlayLocks(%v) reported a convertible lock on empty input", tc)
			}
		}
	})
}

func TestGetUserActiveLocksRequiresDatabase(t *testing.T) {
	withNilDB(t, func() {
		locks, err := GetUserActiveLocks(context.Background(), "user-1", "play")

		if err == nil {
			t.Fatal("expected an error when config.DB is nil")
		}
		if locks != nil {
			t.Fatalf("expected no locks to be returned, got %v", locks)
		}
	})
}

// FAIL-OPEN BY DESIGN, PINNED HERE: with no database and no Redis, releasing a
// hold still reports success. That is intentional (a failed release must never
// block checkout) but it means a release is never proof that the hold is gone.
func TestUnlockSlotFailsOpenWhenEveryBackendIsUnavailable(t *testing.T) {
	withNilDB(t, func() {
		err := UnlockSlot(context.Background(), models.UnlockRequest{
			LockKey:     "user-1",
			Type:        "play",
			ReferenceID: "play-1",
			Date:        "2026-11-10",
			Slot:        "06:00 PM - 06:30 PM",
			CourtName:   "Court 1",
		})
		if err != nil {
			t.Fatalf("expected UnlockSlot to swallow backend outages, got %v", err)
		}

		if err := UnlockAllSlots(context.Background(), "user-1", "play"); err != nil {
			t.Fatalf("expected UnlockAllSlots to swallow backend outages, got %v", err)
		}
	})
}

/*
Integration-only helpers, deliberately NOT unit-tested here because they cannot
run without a live PostgreSQL:

  - CreatePlayTx / ConfirmPlayBookingTx  (advisory locks, FOR UPDATE, grid check)
  - buildOccupiedGrid / buildOccupiedGridExcludingBooking
  - IsAvailable / FindNextAvailable / GetPlayBookedSlots
  - CleanupExpiredSlotLocks with a real database (row selection + RowsAffected)
  - DeletePlayLocks, UnlockSlot's DB branch, GetUserActiveLocks' Redis branch

Those need `DATABASE_URL` plus the `slot_locks` / `play_bookings` tables, so they
belong in an integration suite rather than `go test ./services/booking/...`.
*/
