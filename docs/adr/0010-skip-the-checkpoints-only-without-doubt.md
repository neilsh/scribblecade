# Skip the corners and colors checkpoints only when nothing doubts the read

A new photo no longer always stops at the corners step and the check step
(ADR 0004's checkpoints). The app finds the corners and reads the colors on
its own, and goes straight to **What I saw** (the page with the colors read
on it, a giant Play and a small Fix it) only when the page has no doubt, the
colors have no doubt, and the game's own check finds no problem (docs/spec.md,
How sure the reading is). Any doubt at all falls back: a page doubt to the
corners step, a color doubt or a level problem to the check step. The phases
themselves are unchanged; the checkpoints are still where a kid can step in.

What I saw is shown every time the steps are skipped, never bypassed
straight into the game. The doubt signal flagged 3 of the 10 fixtures but has
caught no real misread yet, so a wrong guess it misses must still be in
plain sight, one tap from Fix it, before the kid plays.

## Considered Options

- **Always ask, as before.** Safe, but every photo costs two steps a kid
  must understand, and Pixicade, which the kids know, asks for neither.
- **Skip straight into the game when sure.** Fastest, but a missed misread
  would show only as a strange game, with no picture of what went wrong.
- **Skip on a confidence score with a threshold.** No score has been
  measured against real misreads yet; a yes/no list of named doubts is
  easier to check and to tighten.
- **Skip the corners step on page doubts but keep the colors step.** A
  page doubt means the flattened page itself may be wrong, so its colors
  are not worth showing first.

## Consequences

- One photo with no doubt goes Take a photo, What I saw, Play: two taps.
- The game downloads while What I saw shows.
- `no-key-color` (a yellow sun) is often a false alarm, and still sends
  the kid to the check step. Loosen it only after holdout photos show it is
  safe.
