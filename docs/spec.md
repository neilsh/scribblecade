# Scribblecade spec

This is the living spec. When a decision changes, update this file in the same
pull request. Hard-to-reverse decisions also get a record in
[`docs/adr/`](adr/). Domain words are defined in [`GLOSSARY.md`](../GLOSSARY.md).

## Goal

Kids draw a game level on paper with colored markers, photograph it in a
phone, tablet, or desktop browser, check and fix what the camera read, and
play it.

- **Who:** an 8-year-old using it alone, with an optional grown-up nearby.
  The kid can read short words, drag corners, paint fixes, and tap to teach a
  color. Settings, the color key, and deleting sit behind a **Detailed mode**
  switch.
- **Where:** fully in the browser on phones, tablets, and desktops. No
  accounts, uploads, analytics, or servers. Hosted on GitHub Pages at
  <https://neilsh.github.io/scribblecade/>: the latest push to `main`
  deploys there once CI passes, so asset paths must stay relative.
- **Paper:** plain white paper and printed sheets with a thin black frame
  both work. Use the frame when present, else the paper edge. Corners are
  always draggable.
- **Colors:** five marker colors, compatible with Pixicade-style sheets:
  black, green, blue, red, purple. The color key is customizable.
- **First game mode:** platformer. Later: maze, slingshot (physics
  launcher), pinball.
- **License:** MIT, public repo.

## Color rules

A **level map** stores the **key color** of each cell, never a role. Each
**game mode** decides what each color means.

### Platformer

| Color  | Role                                                                                 |
| ------ | ------------------------------------------------------------------------------------ |
| Black  | **Terrain**: static walls and floors.                                                |
| Green  | **Hero pieces**: every separate green figure is one, all moved by the same controls. |
| Blue   | **Goals**: collect them all to win; an on-screen counter shows progress.             |
| Red    | **Hazards**: a hero piece that touches red ink is destroyed.                         |
| Purple | **Pushables**: dynamic bodies the hero can push.                                     |

Rules:

- Same-color pieces close together merge into one entity (stick figures,
  faces, the word "end"). Small gaps in scribbled fills close.
- Blue and red entities never ride on purple objects.
- Purple objects fall at level start by default. The editor can switch one to
  "stay put until touched".
- Hero pieces do not push each other.
- When every hero piece is destroyed, the whole level restarts: hero pieces,
  goals and pushables go back to their start. There is no game over. _Open:
  whether there are lives._

### Later modes

Each mode maps the same five colors to its own roles. Write half-page sanity
notes for maze and slingshot before building them (step 1b).

## World rules

- Left, right and top page edges are walls. A hero piece that falls off the
  bottom respawns at its start.
- Red outlines: only the ink is deadly, not the area inside.
- Black marks inside or touching a colored object are decoration on that
  object. Free-standing black text stays terrain unless erased.
- Blue and red stay where drawn: they don't fall or move (for now).
- Physics scales to the page: jump height and speed are constant relative to
  the page's long edge, whatever the cell count. The hero's collision box is
  clamped to a sensible range; its sprite keeps the drawn look.

## Level format

Versioned JSON. Marked **unstable, no migrations** until step 3.

A saved level holds:

- the original photo, downscaled (textures capped near 2048 px);
- the four page **corners**;
- the **teach taps** that tuned color reading;
- the derived **level map**: key color per cell, 512 cells on the long edge;
- the **entity list**: typed, with bounding boxes;
- **edits** as sparse cell overrides in flattened-page coordinates, and
  per-entity properties (such as a purple object's start behavior) anchored to
  a cell.

No automatic reprocessing. Changing a saved level's corners restarts its check
step and warns that paint edits will be lost.

Storage: IndexedDB with persistent storage requested, plus file export and
import. Sharing is deferred; see
[ADR 0005](adr/0005-levels-stay-on-the-device.md).

## Architecture

TypeScript everywhere. Vite, Vitest, Rapier (physics in every mode), PixiJS
(rendering), Preact (screens).

Layers, each testable on its own:

1. **Vision pipeline** (Web Worker). Three swappable phases, split only where
   the user checks the result:
   1. find the page, then the user adjusts corners;
   2. flatten, normalize light, read colors, then the user confirms or
      teaches colors;
   3. clean up and build the level, then the editor.

   Each phase is a pure function over typed arrays, so it runs in a Worker and
   in Vitest under Node. Implementations (hand-written TypeScript, OpenCV.js,
   Rust/wasm) can be swapped behind the phase interface. Color reading uses
   five anchored key colors; tap-to-teach moves an anchor. v1 uses fixed
   anchors; adapting them to each photo comes later.
   Frame removal must not cut drawings that cross the frame.

2. **Mode compiler.** Turns a level into a game mode's world.
3. **Simulation.** Headless fixed-step Rapier plus mode rules, driven by
   actions. Testable with scripted inputs. Game modes never draw; they emit
   events.
4. **Presentation.** Renderer, input-to-actions, audio. The renderer gets a
   plain scene description: a per-level setup call (textures, outlines,
   sprites with stable ids), a reused per-frame numeric transform array
   (id, x, y, angle), and an event list. The event list isn't wired yet: the
   simulation emits events, but nothing plays them until sounds arrive.
   Avoid per-frame allocations. **No PixiJS types leak out of the
   renderer**, so a 2.5D renderer can replace it later.
5. **App shell.** Preact screens: snap, corners, check, edit, play, gallery.

### v1 simplifications

- Each merged green figure is one simple capsule hero.
  Until the step 1b spike picks a controller, heroes use Rapier's kinematic
  character controller with a capsule collider sized to the clamped box and
  drawn as that box. A box collider got stuck on the small steps between
  cell rectangles. The rounded bottom lets a hero sink a little at ledge
  edges.
- Colliders are merged cell rectangles, for terrain and purple objects alike.
  Upgrade to traced outlines only if play feels bad.
- Corners: auto-guess plus drag. Colors: fixed anchors plus tap-to-teach plus
  a paint brush. Clever detection comes later, measured on holdout photos.
- Build only the platformer. Extract a game-mode interface when the second
  mode arrives.

## Fixtures and tests

- Test photos live in `fixtures/`: downscaled to 2048 px wide, EXIF and GPS
  stripped, printed sheet text painted out. Full-resolution originals stay in
  the gitignored `fixtures/originals/`.
- Golden tests on fixtures use editor-corrected levels as ground truth.
- A **holdout** set is never tuned on: another phone, daylight, a hand
  shadow, plain paper.
- Game tests use small synthetic levels and scripted inputs.

## Roadmap

### Step 1a. Playable slice on the kids' tablet

- Repo with CI, deployed to GitHub Pages from `main`.
- Capture: file input with camera capture, EXIF orientation, downscale before
  processing.
- Tap four corners, simple color thresholds, crude eraser and paint brush.
- Platformer in Rapier with grid colliders and a rectangle hero; collect all
  blue to win; red destroys the green piece it touches; one sound each.
- Touch controls (left, right, jump) and keyboard. The page fits the screen
  in landscape.
- Real test on the kids' device.

**Done when:** both platformer drawings are winnable on the kids' tablet from
a fresh photo.

### Step 1b. Spike and fixture hygiene

- Spike both hero controllers (kinematic character controller vs dynamic
  rotation-locked capsule) and pick one; record it as an ADR.
- Platformer rules table, hand-walked on both platformer fixtures.
- Half-page sanity notes for maze and slingshot.

**Done when (proposed, not in the original plan):** the controller is chosen, and the rules table and mode notes
are in this spec.

### Step 2. Real vision pipeline and real platformer, interleaved

- The three-phase vision pipeline described above, with proximity merge and
  gap closing.
- Editor: paint, entity tool, undo, per-object toggles.
- Platformer: purple dynamic bodies, several green hero pieces, juice and a
  win celebration, friendly fallbacks.
- Golden tests on fixtures and a holdout set.

**Done when:** every fixture and holdout photo reaches an editable, winnable
level with a few manual fixes at most.

### Step 3. Kid flow and saving

- Screens: snap, corners, check, edit, play, gallery, and Detailed mode.
- Saving as described under Level format; IndexedDB, export and import.
- Kid-visible jump and speed tweak.

**Done when:** a kid goes from paper to a win without help.

### Step 4. Next

Auto-fix, maze and slingshot modes, offline install, local two-player, a 2.5D
renderer.
