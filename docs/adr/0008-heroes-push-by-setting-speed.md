# Heroes push pushables by setting their speed

A hero piece that walks into a pushable sets the pushable's sideways speed to
walking speed times `0.01 / (0.01 + area)`, with its ink area in page long
edges squared, and follows it. We turned off the character controller's own
impulses (`setApplyImpulsesToDynamicBodies`), which
[ADR 0007](0007-kinematic-hero-controller.md) expected to use.

Measured first (PR #37): with Rapier's impulses, every box moved at about
half walking speed whatever its size, for any character mass we tried,
because the controller stops at the box each tick and only the impulse moves
it on. Kids should feel weight: a small box goes nearly at walking speed, one
a tenth of the page across at half, a big one barely moves.

## Considered Options

- **The controller's impulses with a tuned character mass.** Rejected: light
  boxes topped out at about 48% of walking speed, and the gap between small
  and big boxes was small.
- **Our own force or impulse on contact.** More physical, but the speed then
  depends on friction and tick timing; setting the speed is simple to tune
  and deterministic.

## Consequences

- Pushables can't rotate, so a hero never rides up over a box that tips.
- A pushed box is lifted onto a step up of at most 1% of the page's long
  edge, since hand-drawn floors wobble by a cell or two and a box made of
  rectangles would stop dead at each wobble.
- Hero capsules have a contact skin, so a box that lands on a hero rests a
  hair above it instead of freezing it in place.
