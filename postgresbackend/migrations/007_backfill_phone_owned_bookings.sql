-- Backfill legacy booking ownership from an Indian phone number to users.id.
--
-- Supported phone forms match NormalizeIndianPhone: ten digits, 91 plus ten
-- digits, or +91 plus ten digits. Common formatting characters are ignored.
-- A phone is changed only when it maps to exactly one non-deleted user. Invalid,
-- unmatched, and ambiguous values are deliberately left untouched.
-- Safe to rerun: rows already changed to a user ID no longer match a phone form.

BEGIN;

CREATE TEMPORARY TABLE migration_unique_user_phone_map ON COMMIT DROP AS
WITH compact_users AS (
    SELECT
        id,
        regexp_replace(btrim(phone), '[[:space:]().-]', '', 'g') AS compact_phone
    FROM public.users
    WHERE deleted_at IS NULL
      AND phone IS NOT NULL
      AND btrim(phone) <> ''
), normalized_users AS (
    SELECT
        id,
        right(regexp_replace(compact_phone, '[^0-9]', '', 'g'), 10) AS phone10
    FROM compact_users
    WHERE compact_phone !~ '[^0-9+]'
      AND compact_phone ~ '^([6-9][0-9]{9}|[+]?[9][1][6-9][0-9]{9})$'
)
SELECT phone10, min(id) AS user_id
FROM normalized_users
GROUP BY phone10
HAVING count(DISTINCT id) = 1;

WITH compact_bookings AS (
    SELECT
        id,
        regexp_replace(btrim(user_id), '[[:space:]().-]', '', 'g') AS compact_phone
    FROM public.bookings
), normalized_bookings AS (
    SELECT
        id,
        CASE
            WHEN compact_phone !~ '[^0-9+]'
             AND compact_phone ~ '^([6-9][0-9]{9}|[+]?[9][1][6-9][0-9]{9})$'
            THEN right(regexp_replace(compact_phone, '[^0-9]', '', 'g'), 10)
        END AS phone10
    FROM compact_bookings
)
UPDATE public.bookings AS b
SET user_id = phone_map.user_id
FROM normalized_bookings AS normalized
JOIN pg_temp.migration_unique_user_phone_map AS phone_map USING (phone10)
WHERE b.id = normalized.id
  AND normalized.phone10 IS NOT NULL
  AND b.user_id <> phone_map.user_id;

WITH compact_bookings AS (
    SELECT
        id,
        regexp_replace(btrim(user_id), '[[:space:]().-]', '', 'g') AS compact_phone
    FROM public.play_bookings
), normalized_bookings AS (
    SELECT
        id,
        CASE
            WHEN compact_phone !~ '[^0-9+]'
             AND compact_phone ~ '^([6-9][0-9]{9}|[+]?[9][1][6-9][0-9]{9})$'
            THEN right(regexp_replace(compact_phone, '[^0-9]', '', 'g'), 10)
        END AS phone10
    FROM compact_bookings
)
UPDATE public.play_bookings AS b
SET user_id = phone_map.user_id
FROM normalized_bookings AS normalized
JOIN pg_temp.migration_unique_user_phone_map AS phone_map USING (phone10)
WHERE b.id = normalized.id
  AND normalized.phone10 IS NOT NULL
  AND b.user_id <> phone_map.user_id;

WITH compact_bookings AS (
    SELECT
        id,
        regexp_replace(btrim(user_id), '[[:space:]().-]', '', 'g') AS compact_phone
    FROM public.dining_bookings
), normalized_bookings AS (
    SELECT
        id,
        CASE
            WHEN compact_phone !~ '[^0-9+]'
             AND compact_phone ~ '^([6-9][0-9]{9}|[+]?[9][1][6-9][0-9]{9})$'
            THEN right(regexp_replace(compact_phone, '[^0-9]', '', 'g'), 10)
        END AS phone10
    FROM compact_bookings
)
UPDATE public.dining_bookings AS b
SET user_id = phone_map.user_id
FROM normalized_bookings AS normalized
JOIN pg_temp.migration_unique_user_phone_map AS phone_map USING (phone10)
WHERE b.id = normalized.id
  AND normalized.phone10 IS NOT NULL
  AND b.user_id <> phone_map.user_id;

COMMIT;

-- Report every booking owner that does not match an active account. This
-- includes ambiguous/unmatched phone values and malformed or deleted-user IDs.
SELECT table_name, booking_row_id, legacy_user_id
FROM (
    SELECT 'bookings'::text AS table_name, id::text AS booking_row_id, user_id AS legacy_user_id
    FROM public.bookings
    UNION ALL
    SELECT 'play_bookings', id::text, user_id
    FROM public.play_bookings
    UNION ALL
    SELECT 'dining_bookings', id::text, user_id
    FROM public.dining_bookings
) AS remaining
WHERE NOT EXISTS (
    SELECT 1
    FROM public.users AS active_user
    WHERE active_user.deleted_at IS NULL
      AND active_user.id::text = btrim(remaining.legacy_user_id)
)
ORDER BY table_name, booking_row_id;
