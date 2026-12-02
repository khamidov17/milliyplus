/**
 * Tiny Web Audio API chime — no external audio asset (nothing to fetch,
 * nothing that could 404 or add bundle weight). Used only on a correct
 * Question Bank answer (Khan Academy-style: a pleasant sound for right,
 * silence for wrong — never a negative buzzer).
 */
let sharedContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedContext) sharedContext = new Ctor();
  return sharedContext;
}

function playTone(ctx: AudioContext, frequency: number, startOffset: number, duration: number, gainPeak: number) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  oscillator.connect(gain);
  gain.connect(ctx.destination);

  const startTime = ctx.currentTime + startOffset;
  gain.gain.setValueAtTime(0, startTime);
  gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.02);
}

/** Short ascending two-note chime (C6 -> E6) for a correct answer. */
export function playCorrectChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  playTone(ctx, 1046.5, 0, 0.18, 0.12);
  playTone(ctx, 1318.5, 0.09, 0.22, 0.12);
}
