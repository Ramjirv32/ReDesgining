/** Returns the canonical E.164 representation used by mobile authentication. */
export function normalizeIndianPhone(input: string): string | null {
  const value = input.trim();
  if (!value) return null;

  if (!/^[+\d\s().-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

/** Extracts the clean 10-digit Indian local phone number without +91 prefix. */
export function localIndianPhone(input?: string | null): string {
  if (!input) return '';
  const digits = input.replace(/\D/g, '');
  if (digits.length <= 10) return digits;
  return digits.slice(-10);
}

export function validateVerifiedIdentity(
  userId: string,
  phone: string,
  expectedPhone?: string,
): { userId: string; phone: string } | null {
  const normalizedUserId = userId.trim();
  const normalizedPhone = normalizeIndianPhone(phone);
  const expected = expectedPhone === undefined ? null : normalizeIndianPhone(expectedPhone);

  if (!normalizedUserId || !normalizedPhone) return null;
  if (expectedPhone !== undefined && !expected) return null;
  if (expected && expected !== normalizedPhone) return null;
  return { userId: normalizedUserId, phone: normalizedPhone };
}
