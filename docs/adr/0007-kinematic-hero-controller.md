# Heroes use Rapier's kinematic character controller

Each hero piece is a kinematic body that Rapier's character controller moves,
with a capsule collider. We picked it over a dynamic hero after running both
on the same synthetic levels (PR #24, spike commits 7e452d2 and 679c817). It
passes every simulation test as is, it keeps its exact gap to walls and
floors, and it stays on the ground walking down stairs, so a kid's jump there
always works. Both controllers were compared by measurement only; nobody has
played them side by side on a tablet yet.

## Considered Options

- **A dynamic, rotation-locked capsule, driven by setting its velocity each
  tick.** Rejected. After fixing three bugs in its first version (soft CCD,
  slope pushes kept as hops, no grip when standing still), it matched the
  kinematic hero on jumps, sinking into walls and standing on slopes, and it
  cost about the same. It lost where a kid would notice: walking down drawn
  45° stairs, a jump worked 7 times out of 11, against 11 out of 11, because
  nothing snaps it to the ground. It also slides a little when standing
  still on very steep slopes (0.3 units in 2 s at 63°), and it still needed
  its own rules for ground, grip and soft CCD. Its one clear win was
  pushing: boxes showed their weight (a box 8 times bigger moved at 63% of
  the speed, against 89%), and it never rode up a box that tipped.

## Consequences

- Pushables (step 2) were to be pushed by the controller's impulses
  (`setApplyImpulsesToDynamicBodies`); step 2 set their speed instead
  ([ADR 0008](0008-heroes-push-by-setting-speed.md)). In the spike, the hero rode up and
  over a small purple box that could tip while pushing it. With rotation
  locked, it didn't. Later (issue 47), purple things at least twice as
  tall as wide may topple and ones on hooks may swing; a hero stepping up
  onto a fallen domino is accepted. Squatter boxes stay locked. Heavy boxes barely slowed it, so step 2 needs to tune
  the character mass or the push. Not measured yet: standing on a box that
  moves, and a box shoving a hero.
- On drawn slopes a hero's sideways speed drops roughly with the square of
  the slope's cosine: about half speed at 45°.
- We keep the Rapier 0.21 workaround for falling while pushing into a wall
  (retry straight down).
