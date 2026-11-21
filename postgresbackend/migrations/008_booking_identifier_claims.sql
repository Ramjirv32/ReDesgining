-- Enforce cross-table uniqueness for non-empty order_id and payment_id values.
-- Identifier kinds are independent: an order_id may equal a payment_id.
--
-- The initial preflight is intentionally before claims are created or seeded. If
-- duplicates already exist, the transaction fails with the affected rows listed;
-- this migration never chooses, deletes, or rewrites a booking to resolve them.
-- Apply manually in a PostgreSQL session that supports transactional DDL.

BEGIN;

-- Prevent booking writes between the duplicate preflight, claim seed, and trigger
-- installation. Reads remain available while these locks are held.
LOCK TABLE public.bookings, public.play_bookings, public.dining_bookings
    IN SHARE ROW EXCLUSIVE MODE;

DO $preflight$
DECLARE
    duplicate_report text;
BEGIN
    WITH identifiers AS (
        SELECT 'order_id'::text AS identifier_kind,
               btrim(order_id) AS identifier_value,
               'bookings'::text AS source_table,
               id::text AS booking_row_id
        FROM public.bookings
        WHERE NULLIF(btrim(order_id), '') IS NOT NULL
        UNION ALL
        SELECT 'payment_id', btrim(payment_id), 'bookings', id::text
        FROM public.bookings
        WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
        UNION ALL
        SELECT 'order_id', btrim(order_id), 'play_bookings', id::text
        FROM public.play_bookings
        WHERE NULLIF(btrim(order_id), '') IS NOT NULL
        UNION ALL
        SELECT 'payment_id', btrim(payment_id), 'play_bookings', id::text
        FROM public.play_bookings
        WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
        UNION ALL
        SELECT 'order_id', btrim(order_id), 'dining_bookings', id::text
        FROM public.dining_bookings
        WHERE NULLIF(btrim(order_id), '') IS NOT NULL
        UNION ALL
        SELECT 'payment_id', btrim(payment_id), 'dining_bookings', id::text
        FROM public.dining_bookings
        WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
    ), duplicates AS (
        SELECT
            identifier_kind,
            identifier_value,
            count(*) AS occurrence_count,
            string_agg(source_table || ':' || booking_row_id, ', ' ORDER BY source_table, booking_row_id) AS owners
        FROM identifiers
        GROUP BY identifier_kind, identifier_value
        HAVING count(*) > 1
    )
    SELECT string_agg(
               format('%s %L occurs %s times (%s)', identifier_kind, identifier_value, occurrence_count, owners),
               E'\n'
           )
    INTO duplicate_report
    FROM (SELECT * FROM duplicates ORDER BY identifier_kind, identifier_value LIMIT 20) AS listed;

    IF duplicate_report IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot install booking identifier claims: duplicate typed identifiers already exist.'
            USING DETAIL = duplicate_report,
                  HINT = 'Resolve each listed order_id/payment_id collision explicitly, then rerun this migration. No booking rows were changed.';
    END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.booking_identifier_claims (
    identifier_kind text NOT NULL
        CHECK (identifier_kind IN ('order_id', 'payment_id')),
    identifier_value varchar(100) NOT NULL
        CHECK (identifier_value <> ''),
    source_table text NOT NULL
        CHECK (source_table IN ('bookings', 'play_bookings', 'dining_bookings')),
    booking_row_id varchar(36) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT booking_identifier_claims_pkey
        PRIMARY KEY (identifier_kind, identifier_value),
    CONSTRAINT booking_identifier_claims_owner_kind_key
        UNIQUE (source_table, booking_row_id, identifier_kind)
);

CREATE INDEX IF NOT EXISTS booking_identifier_claims_owner_idx
    ON public.booking_identifier_claims (source_table, booking_row_id);

-- Seed only after the preflight succeeds. ON CONFLICT makes a rerun safe; the
-- validation below fails if an existing claim belongs to a different booking.
WITH current_identifiers AS (
    SELECT 'order_id'::text AS identifier_kind, btrim(order_id) AS identifier_value,
           'bookings'::text AS source_table, id::text AS booking_row_id
    FROM public.bookings WHERE NULLIF(btrim(order_id), '') IS NOT NULL
    UNION ALL
    SELECT 'payment_id', btrim(payment_id), 'bookings', id::text
    FROM public.bookings WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
    UNION ALL
    SELECT 'order_id', btrim(order_id), 'play_bookings', id::text
    FROM public.play_bookings WHERE NULLIF(btrim(order_id), '') IS NOT NULL
    UNION ALL
    SELECT 'payment_id', btrim(payment_id), 'play_bookings', id::text
    FROM public.play_bookings WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
    UNION ALL
    SELECT 'order_id', btrim(order_id), 'dining_bookings', id::text
    FROM public.dining_bookings WHERE NULLIF(btrim(order_id), '') IS NOT NULL
    UNION ALL
    SELECT 'payment_id', btrim(payment_id), 'dining_bookings', id::text
    FROM public.dining_bookings WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
)
INSERT INTO public.booking_identifier_claims
    (identifier_kind, identifier_value, source_table, booking_row_id)
SELECT identifier_kind, identifier_value, source_table, booking_row_id
FROM current_identifiers
ON CONFLICT (identifier_kind, identifier_value) DO NOTHING;

DO $claim_validation$
DECLARE
    inconsistent_claims boolean;
BEGIN
    WITH current_identifiers AS (
        SELECT 'order_id'::text AS identifier_kind, btrim(order_id) AS identifier_value,
               'bookings'::text AS source_table, id::text AS booking_row_id
        FROM public.bookings WHERE NULLIF(btrim(order_id), '') IS NOT NULL
        UNION ALL
        SELECT 'payment_id', btrim(payment_id), 'bookings', id::text
        FROM public.bookings WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
        UNION ALL
        SELECT 'order_id', btrim(order_id), 'play_bookings', id::text
        FROM public.play_bookings WHERE NULLIF(btrim(order_id), '') IS NOT NULL
        UNION ALL
        SELECT 'payment_id', btrim(payment_id), 'play_bookings', id::text
        FROM public.play_bookings WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
        UNION ALL
        SELECT 'order_id', btrim(order_id), 'dining_bookings', id::text
        FROM public.dining_bookings WHERE NULLIF(btrim(order_id), '') IS NOT NULL
        UNION ALL
        SELECT 'payment_id', btrim(payment_id), 'dining_bookings', id::text
        FROM public.dining_bookings WHERE NULLIF(btrim(payment_id), '') IS NOT NULL
    )
    SELECT EXISTS (
        SELECT 1
        FROM current_identifiers AS expected
        FULL JOIN public.booking_identifier_claims AS claim
          USING (identifier_kind, identifier_value)
        WHERE expected.identifier_kind IS NULL
           OR claim.identifier_kind IS NULL
           OR expected.source_table IS DISTINCT FROM claim.source_table
           OR expected.booking_row_id IS DISTINCT FROM claim.booking_row_id
    )
    INTO inconsistent_claims;

    IF inconsistent_claims THEN
        RAISE EXCEPTION 'Booking identifier claim seed does not match the existing booking rows.'
            USING HINT = 'Inspect public.booking_identifier_claims and booking identifiers; no booking rows were changed.';
    END IF;
END;
$claim_validation$;

CREATE OR REPLACE FUNCTION public.maintain_booking_identifier_claims()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    row_id text;
    row_order_id text;
    row_payment_id text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM public.booking_identifier_claims
        WHERE source_table = TG_TABLE_NAME
          AND booking_row_id = OLD.id::text;
        RETURN OLD;
    END IF;

    row_id := NEW.id::text;

    IF TG_OP = 'UPDATE' THEN
        DELETE FROM public.booking_identifier_claims
        WHERE source_table = TG_TABLE_NAME
          AND booking_row_id = OLD.id::text;
    END IF;

    row_order_id := NULLIF(btrim(NEW.order_id), '');
    row_payment_id := NULLIF(btrim(NEW.payment_id), '');

    IF row_order_id IS NOT NULL THEN
        INSERT INTO public.booking_identifier_claims
            (identifier_kind, identifier_value, source_table, booking_row_id)
        VALUES ('order_id', row_order_id, TG_TABLE_NAME, row_id);
    END IF;

    IF row_payment_id IS NOT NULL THEN
        INSERT INTO public.booking_identifier_claims
            (identifier_kind, identifier_value, source_table, booking_row_id)
        VALUES ('payment_id', row_payment_id, TG_TABLE_NAME, row_id);
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS bookings_identifier_claims_trigger ON public.bookings;
CREATE TRIGGER bookings_identifier_claims_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.maintain_booking_identifier_claims();

DROP TRIGGER IF EXISTS play_bookings_identifier_claims_trigger ON public.play_bookings;
CREATE TRIGGER play_bookings_identifier_claims_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.play_bookings
FOR EACH ROW EXECUTE FUNCTION public.maintain_booking_identifier_claims();

DROP TRIGGER IF EXISTS dining_bookings_identifier_claims_trigger ON public.dining_bookings;
CREATE TRIGGER dining_bookings_identifier_claims_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.dining_bookings
FOR EACH ROW EXECUTE FUNCTION public.maintain_booking_identifier_claims();

COMMIT;
