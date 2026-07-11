// Package dbindex provides idempotent CREATE INDEX IF NOT EXISTS statements
// for all hot query paths in the newadmin panel. Call RunIndexes() once at
// application startup (after DB connection is established).
package dbindex

import (
	stdlog "log"

	"ticpin-backend/config"
)

// indexDefs lists every index as raw SQL so they are DB-agnostic and
// idempotent (IF NOT EXISTS). Duplicate calls are safe.
var indexDefs = []struct {
	name string
	sql  string
}{
	// ── organizers ──────────────────────────────────────────────────────────
	{"idx_organizers_email", "CREATE INDEX IF NOT EXISTS idx_organizers_email ON organizers(email)"},
	{"idx_organizers_phone", "CREATE INDEX IF NOT EXISTS idx_organizers_phone ON organizers(phone)"},
	{"idx_organizers_role", "CREATE INDEX IF NOT EXISTS idx_organizers_role ON organizers(role)"},
	{"idx_organizers_created_at", "CREATE INDEX IF NOT EXISTS idx_organizers_created_at ON organizers(created_at DESC)"},
	{"idx_organizers_is_verified", "CREATE INDEX IF NOT EXISTS idx_organizers_is_verified ON organizers(is_verified)"},

	// ── organizer_profiles ──────────────────────────────────────────────────
	{"idx_org_profiles_organizer_id", "CREATE INDEX IF NOT EXISTS idx_org_profiles_organizer_id ON organizer_profiles(organizer_id)"},

	// ── organizer_setups ────────────────────────────────────────────────────
	{"idx_org_setups_organizer_id", "CREATE INDEX IF NOT EXISTS idx_org_setups_organizer_id ON organizer_setups(organizer_id)"},
	{"idx_org_setups_category", "CREATE INDEX IF NOT EXISTS idx_org_setups_category ON organizer_setups(category)"},

	// ── events ──────────────────────────────────────────────────────────────
	{"idx_events_organizer_id", "CREATE INDEX IF NOT EXISTS idx_events_organizer_id ON events(organizer_id)"},
	{"idx_events_created_at", "CREATE INDEX IF NOT EXISTS idx_events_created_at ON events(created_at DESC)"},
	{"idx_events_status", "CREATE INDEX IF NOT EXISTS idx_events_status ON events(status)"},
	{"idx_events_name_trgm", "CREATE INDEX IF NOT EXISTS idx_events_name_trgm ON events USING gin(name gin_trgm_ops)"},

	// ── plays ────────────────────────────────────────────────────────────────
	{"idx_plays_organizer_id", "CREATE INDEX IF NOT EXISTS idx_plays_organizer_id ON plays(organizer_id)"},
	{"idx_plays_created_at", "CREATE INDEX IF NOT EXISTS idx_plays_created_at ON plays(created_at DESC)"},

	// ── dinings ──────────────────────────────────────────────────────────────
	{"idx_dinings_organizer_id", "CREATE INDEX IF NOT EXISTS idx_dinings_organizer_id ON dinings(organizer_id)"},
	{"idx_dinings_created_at", "CREATE INDEX IF NOT EXISTS idx_dinings_created_at ON dinings(created_at DESC)"},

	// ── users ────────────────────────────────────────────────────────────────
	{"idx_users_phone", "CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone)"},
	{"idx_users_created_at", "CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC)"},

	// ── profiles ─────────────────────────────────────────────────────────────
	{"idx_profiles_user_id", "CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON profiles(user_id)"},
	{"idx_profiles_email", "CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email)"},

	// ── bookings ─────────────────────────────────────────────────────────────
	{"idx_bookings_user_id", "CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id)"},
	{"idx_bookings_event_id", "CREATE INDEX IF NOT EXISTS idx_bookings_event_id ON bookings(event_id)"},
	{"idx_bookings_created_at", "CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at DESC)"},
	{"idx_bookings_status", "CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status)"},

	// ── chat_sessions ────────────────────────────────────────────────────────
	{"idx_chat_sessions_status", "CREATE INDEX IF NOT EXISTS idx_chat_sessions_status ON chat_sessions(status)"},
	{"idx_chat_sessions_updated_at", "CREATE INDEX IF NOT EXISTS idx_chat_sessions_updated_at ON chat_sessions(updated_at DESC)"},
	{"idx_chat_sessions_category", "CREATE INDEX IF NOT EXISTS idx_chat_sessions_category ON chat_sessions(category)"},

	// ── chat_messages ────────────────────────────────────────────────────────
	{"idx_chat_messages_session_id", "CREATE INDEX IF NOT EXISTS idx_chat_messages_session_id ON chat_messages(session_id)"},
	{"idx_chat_messages_unread", "CREATE INDEX IF NOT EXISTS idx_chat_messages_unread ON chat_messages(session_id, sender, is_read) WHERE is_read = false"},
}

// RunIndexes creates all performance indexes idempotently.
// Safe to call multiple times; existing indexes are never re-created.
func RunIndexes() {
	db, err := config.DB.DB()
	if err != nil {
		stdlog.Printf("[DBIndex] failed to get sql.DB: %v", err)
		return
	}

	// Attempt to enable pg_trgm extension (needed for gin trigram indexes).
	// Fails silently if already enabled or if user lacks permission.
	if _, err := db.Exec("CREATE EXTENSION IF NOT EXISTS pg_trgm"); err != nil {
		stdlog.Printf("[DBIndex] pg_trgm extension warning (non-fatal): %v", err)
	}

	ok, fail := 0, 0
	for _, idx := range indexDefs {
		if _, err := db.Exec(idx.sql); err != nil {
			stdlog.Printf("[DBIndex] WARN %s: %v", idx.name, err)
			fail++
		} else {
			ok++
		}
	}
	stdlog.Printf("[DBIndex] Indexes applied: %d ok, %d failed", ok, fail)
}
