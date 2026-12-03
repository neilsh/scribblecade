# Heroes use Rapier's kinematic character controller

Each hero piece is a kinematic body moved by Rapier's character controller
with a capsule collider, not a dynamic, rotation-locked capsule driven by
setting its velocity. We ran both on the same synthetic levels (the whole
simulation suite plus a comparison script, in the spike commit of the pull
request that added this record) and the kinematic one held up better where
a kid would notice:

| On the same levels                                 | Kinematic                  | Dynamic                                        |
| -------------------------------------------------- | -------------------------- | ---------------------------------------------- |
| Jump rise (both use the same jump code)            | 2.45 units                 | 2.45 units                                     |
| Sinks into a wall or ceiling it runs or jumps into | never                      | up to 0.08 units                               |
| Standing still on a drawn slope, 2 s (45°)         | stays put                  | slides 0.86 units                              |
| Walking up a drawn 45° slope, 2 s (512 cells)      | 6.3 units                  | 10.9 units                                     |
| Pushing a hero-sized purple box, 2 s               | box 4.7, hero slows to 60% | box 9.8, hero barely slows                     |
| Pushing a box 8 times bigger, 2 s                  | box 3.9                    | box 5.8                                        |
| Simulation suite (60 tests)                        | all pass                   | 4 fail: walls, page edges, start beside a post |
| Cost per step                                      | ~0.04 ms                   | ~0.04 ms                                       |

- **Feel.** Jumps match because the jump code is shared. The dynamic hero
  sinks up to 0.08 units (about 3 cells at 512) into what it hits before the
  solver pushes it back, since its velocity is set every tick; a stiffer
  solver (8 iterations, higher contact frequency) changed nothing. It also
  slides down slopes when the kid lets go, unless it gets extra friction
  rules.
- **Steps and slopes.** Both walk over the one-cell steps of a wobbly line.
  On steep drawn slopes the kinematic hero keeps its speed along the slope,
  so it climbs more slowly, which reads as walking uphill; the dynamic one
  keeps nearly its full sideways speed.
- **Pushing.** With `setApplyImpulsesToDynamicBodies`, the kinematic hero
  pushes purple boxes and slows down against heavy ones, so weight shows.
  The dynamic hero shoves any box at almost full speed, because a velocity
  set every tick acts like an unlimited force; limiting it means trading
  that for a slower response to the buttons.

Consequences: we keep the workarounds the controller needs in Rapier 0.21
(a retry straight down when falling against a wall, and an empty step
before the first move), and pushables in step 2 use the controller's
impulses, with the hero's mass to tune. Only the simulation module knows
which controller is used, so swapping later stays local.
