import React from 'react';

import QRCode from 'react-native-qrcode-svg';

/**
 * Real, scannable QR code. The value is the booking's `qr_payload` (the short
 * token the gate scanner resolves to a booking id), so keep it under ~200 chars.
 */
export function QrCode({ value, size = 130 }: { value: string; size?: number }) {
  const payload = (value ?? '').trim();
  if (!payload) {
    return null;
  }
  return <QRCode value={payload} size={size} backgroundColor="#FFFFFF" color="#000000" ecl="M" />;
}
