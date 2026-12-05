import type { Cue } from "./cues";

/** One note: a frequency glide over a time, in seconds from the cue's start. */
interface Note {
  readonly start: number;
  readonly length: number;
  readonly from: number;
  readonly to: number;
  readonly wave: OscillatorType;
}

/** Each cue as a few synthesized notes, so there are no sound files to load. */
const NOTES: Readonly<Record<Cue, readonly Note[]>> = {
  collect: [
    { start: 0, length: 0.08, from: 880, to: 880, wave: "triangle" },
    { start: 0.07, length: 0.12, from: 1320, to: 1320, wave: "triangle" },
  ],
  destroyed: [{ start: 0, length: 0.35, from: 420, to: 90, wave: "sawtooth" }],
  // A fanfare: a quick run up, a held chord, then a sparkle on top.
  win: [
    ...[523, 659, 784, 1047].map((frequency, i) => ({
      start: i * 0.1,
      length: 0.12,
      from: frequency,
      to: frequency,
      wave: "square" as const,
    })),
    ...[523, 659, 784, 1047].map((frequency) => ({
      start: 0.45,
      length: 0.9,
      from: frequency,
      to: frequency,
      wave: "triangle" as const,
    })),
    ...[1568, 2093, 1568, 2093, 2637].map((frequency, i) => ({
      start: 0.55 + i * 0.09,
      length: 0.1,
      from: frequency,
      to: frequency,
      wave: "sine" as const,
    })),
  ],
};

const VOLUME = 0.15;
/** Seconds for a note to fade in, so it starts without a click. */
const FADE_IN = 0.005;
/**
 * The same cue again within this many seconds is skipped, so a burst of
 * events makes one sound, not a loud buzz.
 */
const REPEAT_GAP = 0.15;
/**
 * Events that count as a tap or key press for starting audio. On iPhone and
 * iPad a touch's pointerdown doesn't count; its pointerup and touchend do.
 */
const UNLOCK_EVENTS = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;

interface Sounds {
  play(cue: Cue): void;
  dispose(): void;
}

/**
 * Plays the game's sounds with the Web Audio API. Browsers only allow sound
 * after a tap or key press, so the audio starts on the first one. If audio
 * isn't available, playing does nothing.
 */
export function createSounds(
  target: Pick<EventTarget, "addEventListener" | "removeEventListener">,
) {
  let context: AudioContext | undefined;
  const lastPlayed = new Map<Cue, number>();
  const unlock = (): void => {
    try {
      context ??= new AudioContext();
      if (context.state === "suspended") {
        context.resume().catch((error: unknown) => {
          console.warn("No sound yet:", error);
        });
      }
    } catch (error) {
      console.warn("No sound:", error);
    }
  };
  for (const type of UNLOCK_EVENTS) target.addEventListener(type, unlock);

  const sounds: Sounds = {
    play(cue) {
      if (context?.state !== "running") return;
      const now = context.currentTime;
      const last = lastPlayed.get(cue);
      if (last !== undefined && now - last < REPEAT_GAP) return;
      lastPlayed.set(cue, now);
      for (const note of NOTES[cue]) {
        const oscillator = new OscillatorNode(context, { type: note.wave, frequency: note.from });
        const gain = new GainNode(context, { gain: 0 });
        const start = now + note.start;
        const end = start + note.length;
        oscillator.frequency.setValueAtTime(note.from, start);
        oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(VOLUME, start + FADE_IN);
        gain.gain.exponentialRampToValueAtTime(0.001, end);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(end);
      }
    },
    dispose() {
      for (const type of UNLOCK_EVENTS) target.removeEventListener(type, unlock);
      void context?.close();
    },
  };
  return sounds;
}
