import type { NotificationChimeKey } from '../types';

export function playNotificationChime(chime: NotificationChimeKey): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const triggerTone = (freq: number, start: number, duration: number, gainPeak = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    if (chime === 'match_alert') {
      triggerTone(587.33, now, 0.16, 0.09);
      triggerTone(880, now + 0.11, 0.24, 0.1);
    } else if (chime === 'deal_chord') {
      triggerTone(523.25, now, 0.35, 0.07);
      triggerTone(659.25, now + 0.04, 0.35, 0.07);
      triggerTone(783.99, now + 0.08, 0.4, 0.07);
    } else {
      triggerTone(740, now, 0.22, 0.06);
    }

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Browser autoplay policy may suppress audio until gesture
  }
}
