import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type SoundName = 'success' | 'warning' | 'error';

const SOURCES: Record<SoundName, number> = {
  success: require('../../assets/sounds/success.wav'),
  warning: require('../../assets/sounds/warning.wav'),
  error: require('../../assets/sounds/error.wav'),
};

const players: Partial<Record<SoundName, AudioPlayer>> = {};
let audioModeReady = false;

async function ensureAudioMode() {
  if (audioModeReady) return;
  audioModeReady = true;
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false });
  } catch {
    /* not fatal — feedback is best-effort */
  }
}

function playerFor(name: SoundName): AudioPlayer | null {
  if (Platform.OS === 'web') return null;
  try {
    if (!players[name]) players[name] = createAudioPlayer(SOURCES[name]);
    return players[name] ?? null;
  } catch {
    return null;
  }
}

export function playSound(name: SoundName) {
  void ensureAudioMode();
  const player = playerFor(name);
  if (!player) return;
  try {
    void player.seekTo(0).then(() => player.play());
  } catch {
    /* ignore playback failures */
  }
}

export function feedbackValid() {
  playSound('success');
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  setTimeout(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, 120);
}

export function feedbackDuplicate() {
  playSound('warning');
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  setTimeout(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, 120);
}

export function feedbackError() {
  playSound('error');
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}

export function tapFeedback() {
  void Haptics.selectionAsync().catch(() => {});
}
