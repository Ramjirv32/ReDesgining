# TODO — Event QR token-based check-in (ticpin)

- [ ] Locate existing event-ticket QR / booking mapping endpoints and their request/response shapes
- [ ] Locate backend models/tables used for check-in logging (“second customers”, verified logs)
- [ ] Add DB model + migration-ready struct for `ticket_qr_tokens` (uuid -> booking_id, used_at)
- [ ] Add new endpoint `POST /api/scanner/checkin` accepting `{ token }`
- [ ] Implement token validation + atomic “mark used” + idempotent responses:
  - valid + first check-in => mark checked_in + insert audit row
  - already used => already_checked_in
  - invalid token => invalid_token
- [ ] Update event ticket QR generation:
  - `ticpin/src/components/ticket/PublicTicketClient.tsx`
  - `ticpin/src/app/ticket/[id]/page.tsx`
  - QR value becomes `TICPIN:<tokenUuid>` (no `/ticket/:id` URL)
- [ ] Remove reliance on `/api/bookings/public/:id/checkin` for event scanning (scanner flow only)
- [ ] Verify builds/tests (TypeScript + Go compile) and ensure routes still work
- [ ] Document changes (old vs new QR payload & endpoint)
