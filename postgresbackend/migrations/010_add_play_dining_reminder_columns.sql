-- Add reminder delivery state used by PlayBooking and DiningBooking.
-- Additive and safe to rerun; existing booking rows and tables are retained.

BEGIN;

ALTER TABLE public.play_bookings
    ADD COLUMN IF NOT EXISTS reminder_email_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reminder_whatsapp_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reminder_attempt_count BIGINT DEFAULT 0,
    ADD COLUMN IF NOT EXISTS reminder_next_retry_at TIMESTAMPTZ;

ALTER TABLE public.dining_bookings
    ADD COLUMN IF NOT EXISTS reminder_email_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reminder_whatsapp_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reminder_attempt_count BIGINT DEFAULT 0,
    ADD COLUMN IF NOT EXISTS reminder_next_retry_at TIMESTAMPTZ;

COMMIT;
