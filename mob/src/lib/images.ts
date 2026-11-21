import type { ImageSourcePropType } from 'react-native';

import { API_BASE_URL } from './api/client';

/** Backend images are remote URLs; local bundles are only used as placeholders. */
export function imgSource(url?: string | null): ImageSourcePropType | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return { uri: trimmed };
  }
  if (trimmed.startsWith('/')) {
    return { uri: `${API_BASE_URL}${trimmed}` };
  }
  return { uri: trimmed };
}
