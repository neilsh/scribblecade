# Vision pipeline split into three swappable phases, only at user checkpoints

The photo-to-level pipeline has exactly three public phases, each ending where
the user checks the result: find the page (user adjusts corners); flatten and
read colors (user confirms or teaches colors); build the level (user edits).
Each phase is a pure function over typed arrays, so it runs in a Web Worker
and in Vitest under Node, and any implementation (hand-written TypeScript,
OpenCV.js, Rust/wasm) can stand behind it. Steps inside a phase are plain
functions, not interfaces.

## Considered Options

- **An interface per internal step.** More swap points, but many interfaces
  that nobody swaps. Rejected.
- **OpenCV.js as the main implementation.** Large download for a phone.
  Kept only as a fallback.
