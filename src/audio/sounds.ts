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
  win: [523, 659, 784, 1047].map((frequency, i) => ({
    start: i * 0.12,
    length: i === 3 ? 0.4 : 0.14,
    from: frequency,
    to: frequency,
    wave: "square" as const,
  })),
};

const VOLUME = 0.15;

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
  const unlock = (): void => {
    try {
      context ??= new AudioContext();
      void context.resume();
    } catch (error) {
      console.warn("No sound:", error);
    }
  };
  target.addEventListener("pointerdown", unlock);
  target.addEventListener("keydown", unlock);

  const sounds: Sounds = {
    play(cue) {
      if (context?.state !== "running") return;
      const now = context.currentTime;
      for (const note of NOTES[cue]) {
        const oscillator = new OscillatorNode(context, { type: note.wave, frequency: note.from });
        const gain = new GainNode(context, { gain: 0 });
        const start = now + note.start;
        const end = start + note.length;
        oscillator.frequency.setValueAtTime(note.from, start);
        oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
        gain.gain.setValueAtTime(VOLUME, start);
        gain.gain.exponentialRampToValueAtTime(0.001, end);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(end);
      }
    },
    dispose() {
      target.removeEventListener("pointerdown", unlock);
      target.removeEventListener("keydown", unlock);
      void context?.close();
    },
  };
  return sounds;
}
