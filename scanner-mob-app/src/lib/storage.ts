import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { ScanHistoryEntry, ScannerRole } from './api/models';

const TOKEN_KEY = 'ticpin.scanner.token';
const SESSION_KEY = 'ticpin.scanner.session.v1';
const HISTORY_KEY = 'ticpin.scanner.history.v1';
const PENDING_KEY = 'ticpin.scanner.pending.v1';
const PREFERENCES_KEY = 'ticpin.scanner.preferences.v1';

/**
 * Session tokens live in SecureStore on device (Keychain / Keystore).
 * Web has no SecureStore, so it falls back to AsyncStorage for dev previews.
 */
export async function saveToken(token: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
      else await AsyncStorage.removeItem(TOKEN_KEY);
      return;
    }
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    /* storage failures must not crash the app */
  }
}

export async function loadToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return await AsyncStorage.getItem(TOKEN_KEY);
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export interface ScannerSession {
  role: ScannerRole;
  identifier: string;
  name: string;
  gate: string;
  eventId: string | null;
}

export async function saveSession(session: ScannerSession | null): Promise<void> {
  try {
    if (session) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else await AsyncStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export async function loadSession(): Promise<ScannerSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScannerSession>;
    if (parsed.role !== 'admin' && parsed.role !== 'verifier') return null;
    return {
      role: parsed.role,
      identifier: String(parsed.identifier ?? ''),
      name: parsed.name ? String(parsed.name) : parsed.role === 'admin' ? 'Organizer' : 'Verifier',
      gate: parsed.gate ? String(parsed.gate) : 'Main Gate',
      eventId: parsed.eventId ? String(parsed.eventId) : null,
    };
  } catch {
    return null;
  }
}

export interface ScannerPreferences {
  autoCheckIn: boolean;
  rememberMe: boolean;
}

const DEFAULT_PREFERENCES: ScannerPreferences = { autoCheckIn: false, rememberMe: true };

export async function savePreferences(patch: Partial<ScannerPreferences>): Promise<void> {
  try {
    const current = await loadPreferences();
    await AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    /* ignore */
  }
}

export async function loadPreferences(): Promise<ScannerPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFERENCES_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<ScannerPreferences>) };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

const HISTORY_LIMIT = 250;

export async function loadHistory(): Promise<ScanHistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScanHistoryEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveHistory(entries: ScanHistoryEntry[]): Promise<void> {
  try {
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, HISTORY_LIMIT)));
  } catch {
    /* ignore */
  }
}

export interface PendingCheckIn {
  id: string;
  bookingId: string;
  eventId?: string;
  gate: string;
  createdAt: string;
  attempts: number;
}

export async function loadPending(): Promise<PendingCheckIn[]> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingCheckIn[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function savePending(entries: PendingCheckIn[]): Promise<void> {
  try {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(entries));
  } catch {
    /* ignore */
  }
}

export async function clearLocalState(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([SESSION_KEY, HISTORY_KEY, PENDING_KEY, PREFERENCES_KEY]);
  } catch {
    /* ignore */
  }
}
