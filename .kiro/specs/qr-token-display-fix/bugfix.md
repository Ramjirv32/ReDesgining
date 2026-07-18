# Bugfix Requirements Document: QR Token Display Fix

## Introduction

The booking details page displays a dummy/placeholder QR code instead of the actual booking token. When users view their booking details, they expect to see a QR code that contains their unique ticket verification token (`qr_token`), enabling them to validate their ticket through QR scanning. Currently, the QR code generated does not properly reflect the actual booking token data, resulting in an invalid or dummy QR code being displayed.

This bugfix ensures that the QR code correctly encodes the actual booking token retrieved from the database, allowing proper ticket validation.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN user opens a booking details page for a valid booking with a stored `qr_token` THEN the system displays a QR code containing dummy/placeholder data instead of the actual token
1.2 WHEN the `qr_token` field is present in the booking response THEN the system still renders an incorrect QR code that does not decode to the token value

### Expected Behavior (Correct)

2.1 WHEN user opens a booking details page for a valid booking with a stored `qr_token` THEN the system SHALL display a QR code that encodes the actual `qr_token` value from the database
2.2 WHEN the `qr_token` field is present in the booking response THEN the system SHALL render a valid QR code that, when scanned, decodes to the exact token value

### Unchanged Behavior (Regression Prevention)

3.1 WHEN user opens a booking details page for a booking without a `qr_token` THEN the system SHALL CONTINUE TO fall back to alternative identifiers (booking_id or booking_id) for QR generation
3.2 WHEN the booking response does not include `qr_token` THEN the system SHALL CONTINUE TO provide a functional QR code using the fallback mechanism
3.3 WHEN the QR code is generated from valid data THEN the system SHALL CONTINUE TO use the external QR service (`api.qrserver.com`) with correct encoding
