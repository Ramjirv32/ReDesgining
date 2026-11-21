-- Enforce one reusable event QR token per booking.
-- The service refetches the canonical token when concurrent inserts conflict.

BEGIN;

LOCK TABLE public.ticket_qr_tokens IN SHARE ROW EXCLUSIVE MODE;

DO $preflight$
DECLARE
    duplicate_report text;
BEGIN
    SELECT string_agg(format('%s occurs %s times', booking_id, occurrence_count), E'\n')
    INTO duplicate_report
    FROM (
        SELECT booking_id, count(*) AS occurrence_count
        FROM public.ticket_qr_tokens
        GROUP BY booking_id
        HAVING count(*) > 1
        ORDER BY booking_id
        LIMIT 20
    ) AS duplicates;

    IF duplicate_report IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot enforce one QR token per booking: duplicate booking IDs already exist.'
            USING DETAIL = duplicate_report,
                  HINT = 'Resolve each listed booking_id explicitly, then rerun this migration. No tokens were deleted.';
    END IF;
END;
$preflight$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_ticket_qr_tokens_booking_id
    ON public.ticket_qr_tokens (booking_id);

COMMIT;
