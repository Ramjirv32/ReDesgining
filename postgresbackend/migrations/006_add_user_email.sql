-- Adds a stored email for app users.
--
-- `public.users` never had an email column, so `services/profile.GetByEmail`
-- and the organizer Google sign-up guard both queried a column that did not
-- exist. The mobile app now lets a user save their billing email once.
--
-- Idempotent: safe to run more than once.

ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS email character varying(255);

-- One account per email, case-insensitive, ignoring blank values.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key
    ON public.users (LOWER(email))
    WHERE email IS NOT NULL AND email <> '';

COMMENT ON COLUMN public.users.email IS 'Optional contact email, set by the user in the mobile app or profile settings.';
