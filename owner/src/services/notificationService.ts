/**
 * Browser / mobile notification helper for expiry warnings and Quick Hire alerts.
 * Gracefully no-ops when unsupported or when permission is not granted.
 */
export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

let sharedAudioContext: AudioContext | null = null;
let lastChimeAtMs = 0;
const CHIME_COOLDOWN_MS = 1500;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioContext;
}

/**
 * Unlocks Web Audio on the first user gesture so incoming worker alerts can chime cleanly.
 */
export function unlockNotificationAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Browser autoplay restriction; will retry on next gesture.
    });
  }
}

/**
 * Plays a soft, calm two-note notification chime via Web Audio API.
 * Gracefully no-ops when audio is blocked, unsupported, or inside cooldown.
 */
export function playNotificationSound(force = false): boolean {
  const nowMs = Date.now();
  if (!force && nowMs - lastChimeAtMs < CHIME_COOLDOWN_MS) {
    return false;
  }

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Blocked until user interacts with page.
      });
      return false;
    }

    lastChimeAtMs = nowMs;
    const t0 = ctx.currentTime + 0.01;

    // Two gentle ascending sine tones (G5 -> C6)
    const notes: Array<{ freq: number; start: number; duration: number; peak: number }> = [
      { freq: 783.99, start: t0, duration: 0.16, peak: 0.16 },
      { freq: 1046.5, start: t0 + 0.13, duration: 0.28, peak: 0.14 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, note.start);

      gain.gain.setValueAtTime(0.0001, note.start);
      gain.gain.linearRampToValueAtTime(note.peak, note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(note.start);
      osc.stop(note.start + note.duration + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}

export function sendMobileBrowserNotification(title: string, body: string, tag?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title, {
      body,
      tag,
    });
    return true;
  } catch {
    return false;
  }
}
