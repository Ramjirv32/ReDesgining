# Manual booking migrations

Core schema migrations are not applied automatically at backend startup. Apply
these SQL files to the production database before deploying the corresponding
backend changes, with a verified backup and the deployment's normal migration
window. Pause and drain legacy booking writes while running migration 007; if an old
backend writer remains active, stop it, rerun 007, and verify its residual-row report
before reopening booking writes:

1. `007_backfill_phone_owned_bookings.sql` maps supported phone-valued booking
   owners to a unique active user's ID. Its final report lists every remaining
   owner without a matching active account; map those rows explicitly before the
   affected users regain mobile booking history access.
2. `008_booking_identifier_claims.sql` installs cross-table order/payment ID
   claims. It stops without changing booking rows if duplicate IDs already
   exist; resolve each reported collision, then rerun it.
3. `009_unique_ticket_qr_booking.sql` enforces one QR token per event booking.
   It stops if duplicate booking tokens already exist; resolve those rows
   explicitly before retrying.

Run each file separately and stop on the first error. For example:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/007_backfill_phone_owned_bookings.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/008_booking_identifier_claims.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/009_unique_ticket_qr_booking.sql
```
