import { normalizeIndianPhone } from './phone';

export interface AuthSessionIdentity {
  id: string;
  name: string;
  phone: string;
  email?: string;
}

export interface ProfileSnapshot {
  id?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

/**
 * Merges only a profile response that still represents the active account.
 * Empty or mismatched identity fields never replace the current session.
 */
export function mergeValidProfile(
  current: AuthSessionIdentity,
  profile: ProfileSnapshot,
): AuthSessionIdentity | null {
  const currentId = current.id.trim();
  const currentPhone = normalizeIndianPhone(current.phone);
  const profileId = profile.id?.trim() ?? '';
  const profilePhone = normalizeIndianPhone(profile.phone ?? '');

  if (!currentId || !currentPhone || !profileId || !profilePhone) return null;
  if (profileId !== currentId || profilePhone !== currentPhone) return null;

  const merged: AuthSessionIdentity = {
    ...current,
    id: currentId,
    phone: profilePhone,
  };
  const name = profile.name?.trim();
  const email = profile.email?.trim();
  if (name) merged.name = name;
  if (email) merged.email = email;
  return merged;
}

export function profileIdentityMismatch(
  current: AuthSessionIdentity,
  profile: ProfileSnapshot,
): boolean {
  const currentPhone = normalizeIndianPhone(current.phone);
  const profileId = profile.id?.trim() ?? '';
  const profilePhone = normalizeIndianPhone(profile.phone ?? '');
  return (
    (Boolean(profileId) && profileId !== current.id) ||
    (Boolean(profilePhone) && Boolean(currentPhone) && profilePhone !== currentPhone)
  );
}
