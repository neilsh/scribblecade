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
  It installs to the home screen (web app manifest and icons in `public/`)
  and works offline after one visit: the build writes a service worker,
  `sw.js` (`src/offline/`), that caches every built file under a name for
  that build and answers from the cache first; a new build's cache replaces
  the old one once every tab of the old build is closed. The dev server never registers it. `e2e/offline.spec.ts`
  checks the built site opens and plays with the network off.
  Home and the game page load without the physics engine and PixiJS: each game
  screen is a dynamic `import()`, so Rapier (about 1.3 MB gzipped, its
  wasm inlined) and the renderer download on first play. Keep Home, the
  game page and edit screens free of static imports from simulations and the
  renderer; shared values like `DEFAULT_FEEL` live in small modules.
- **Paper:** plain white paper and printed sheets with a thin black frame
  both work. Use the frame when present, else the paper edge. Corners are
  always draggable.
- **Colors:** five marker colors, compatible with Pixicade-style sheets:
  black, green, blue, red, purple. The color key is customizable.
- **First game mode:** platformer. Later: maze, slingshot (physics
  launcher), pinball.
- **License:** code is MIT OR Apache-2.0 (dual); photos in `fixtures/` and
  screenshots in `docs/images/` are CC BY 4.0. Public repo.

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
  "stay put until touched"; the choice is stored in the edits as a property
  of that entity.
- Hero pieces do not push each other.
- A hero piece collects a goal by touching any of its ink; the goal
  vanishes and the counter goes down. Collecting the last one wins: a
  big celebration (confetti raining down and popping up from the bottom
  corners, a fanfare, and a bouncing "You win!" with Play again), and
  nothing moves meanwhile. A level with
  no blue can't be won.
- Red is not solid. A hero piece that overlaps red ink vanishes on the spot
  ("destroyed"); the others play on. One sound each plays for collecting a
  goal, a destroyed hero piece and a win.
- When every hero piece is destroyed, the whole level restarts: hero pieces,
  goals and pushables go back to their start. There is no game over. _Open:
  whether there are lives._

### Later modes

Each mode maps the same five colors to its own roles. These are sanity notes
from the fixtures, not settled rules; each mode gets its own rules table when
it is built.

#### Maze (`maze` fixture)

Maze is not a mode of its own: it is the platformer played with the **Maze**
preset of its rule toggles (see Rule toggles; Neil, 2026-12-04, issue 88).
The notes below are what the preset was built from.

- **View.** Top-down, no gravity. All four page edges are walls, so the
  platformer's "falls off the bottom" rule does not apply.
- **Green** is the ball the kid steers: a single green dot here. Steering by
  drag or on-screen arrows; tilt is a nice extra but needs a permission tap
  on iPad and iPhone.
- **Blue** is the finish. Here it is the word "end", so the word must merge
  into one entity.
- **Black** is walls, drawn as single thin strokes. A fast ball can pass
  through a stroke a few cells thick, so the simulation needs continuous
  collision detection or a speed cap.
- **Red** is traced beside most black walls, on either side and sometimes
  both. Read as "touching red sends the ball back to its start", this is a
  don't-touch-the-walls maze, which looks like the kid's intent. The ball
  starts a few cells from red, so the platformer's open question about
  starting on red applies here too.
- **Purple** is unused here. Candidates: pushable blocks or doors.
- **Surprises.** A dense black scribble in the bottom right covers a green
  dot: a crossed-out start. If any green survives the color reading, it
  becomes a second ball; dense black scribble should win over the color under
  it, or the kid erases it. Most of the page is one big empty room. The
  route to "end" stays inside the drawing: right from the ball, up the
  corridor beside the "F", out past the end of the inner top wall, back left
  along the top and down into the "end" pocket. Counting the red lining,
  those corridors are only a little wider than the ball.

#### Slingshot (`slingshot-castle` fixture)

- **View.** Side-on with gravity. The black line along the bottom is the
  ground.
- **Green** is the shots: five green faces stacked on the left, launched one
  at a time. No slingshot is drawn, so the launcher needs a default spot,
  such as the bottom face's position. The faces nearly touch, so merging must
  keep them apart. Each face is about a sixth of the page tall, large next to
  the gaps in the castle.
- **Blue** is the targets: a lollipop, a sun (or spider) and two faces
  inside the castle. Win when every target is hit or knocked down. Thin
  parts (the lollipop stick, the sun's rays) must merge with their target.
- **Purple** is the castle: pillars and beams drawn as outlines, which should
  become solid blocks. The page uses two purple markers: a blue-violet dome
  around the castle and red-violet blocks. The color key holds both as
  purple, each with its own anchor (see Color reading in v1). The
  blue-violet is close to blue, so the dome risks reading as a target. One big dynamic arch over everything is also odd; the dome may be
  better static.
- **Black** is static: the ground, a winged creature drawn on top of the dome
  (probably meant as the boss), and one stray stroke inside the dome. As
  terrain, the creature is a fixed obstacle that shots bounce off.
- **Red** is dozens of small spark strokes around the creature (fire breath).
  Its role is open: a hazard that destroys a shot, or an explosive. Proximity
  merge turns the sparks into a few clouds; the speck rule must not drop them
  all.

## World rules

- The kid can tweak how high heroes jump and how fast they run: the play
  screen's Fix it picker (⚙ in the corner on the bare `#play` level) opens Jump and Speed, three steps each (jumps 0.75, 1 or 1.3
  times as high; runs and pushes 0.7, 1 or 1.35 times as fast). The middle
  step is the tuned feel, and the choice is saved with the level.
- Left, right and top page edges are walls. A hero piece that falls off the
  bottom respawns at its start. A pushable that falls off the bottom is gone
  until the level restarts.
- Red outlines: only the ink is deadly, not the area inside.
- Black is always its own entity, never part of another color's entity, and
  always terrain. That holds for the ground under a hero piece's feet, a
  black top on a red shape (a safe ledge over a deadly underside), an
  outline around a colored shape, and black drawn on a colored object (a
  face, wheels, a lamp shade). Free-standing black text stays terrain
  unless erased.
- So black drawn on or inside a hero piece or pushable holds it in place:
  wheels under a cart hold the cart up, and black eyes on a hero piece pin
  it. The kid erases black they don't want to be solid.
- Blue and red stay where drawn: they don't fall or move (for now).
- Specks a few cells across (dust, pencil dots, stray marker dots) are
  dropped when the level is built, so no tiny invisible hazard or goal is
  left behind. So are slivers along the page edge: the table or the
  frame's shadow, shown when the corners are a little off.
- Flecks (pieces under 48 cells, about 3.5 mm across) where two colors meet
  are settled before entities are built:
  - A colored fleck touching another color, black aside, takes that color:
    a purple fleck on a green arm is green. So a tiny blue dot on red ink
    turns red.
  - A colored fleck touching only black is the camera's fringe on a black
    stroke and is dropped. So tiny colored marks drawn on a black line
    vanish.
  - Black flecks never change: black is always terrain.

  _Proposed with step 1a; open for Neil to confirm._

- Details belong in the shape's own color, as on Pixicade: a face drawn on
  a green hero in green stays part of the hero, while black eyes are
  terrain that pins it (Neil, 2026-12-03). Dense, dark scribble in a
  marker's color still reads as that color (see Color reading in v1).

- Physics scales to the page: jump height and speed are constant relative to
  the page's long edge, whatever the cell count. The hero's collision box is
  clamped to a sensible range; its sprite keeps the drawn look.

## Rule toggles

The platformer's world rules above are the **Jump** preset of a few rule
toggles (Neil, 2026-12-04, issue 88). Each toggle has a level-wide value,
saved with the level (`rules`; Jump when missing). A named preset is shown
to the kid as a game: the editor's game button opens a picker showing every game as its
How to draw picture: Jump, Maze, Roll, Throw (the slingshot, a separate game on its
own engine), Pinball, Golf and Herd (each also on its own engine). Picking a
preset replaces "My rules". A new level (from a photo or from the world) starts on the game the kid last picked on
this device (kept in local storage; Jump when none); saved levels keep their own game. In Detailed mode
the editor also shows each toggle as a button that steps its value; rules
that match no preset show on the game button as "My rules".

| Toggle      | Values                                                   | Jump     | Maze       | Roll       |
| ----------- | -------------------------------------------------------- | -------- | ---------- | ---------- |
| Moves       | jump (side view, gravity), steer or roll (both top-down) | jump     | steer      | roll       |
| Bottom edge | fall off (respawn at start) or wall                      | fall off | wall       | wall       |
| Red         | destroys the hero piece, or sends it back                | destroys | sends back | sends back |
| Red moves   | stays where drawn, chases, or patrols                    | stays    | stays      | stays      |
| Purple      | falls at start, or stays put until touched               | falls    | falls      | falls      |

- **Steer** is seen from above: nothing falls, and the hero pieces move in
  four directions at running speed (arrow keys or WASD; on touch screens,
  left and right on the left, up and down on the right). There is no jump:
  the jump keys (up arrow, W, Space) move up.
  Pushables slide when pushed and slow to a stop; dominoes don't topple.
- **Roll** (Neil, 2026-12-05, issue 99) is also seen from above, but the
  hero pieces are balls the kid rolls by tilting the phone or tablet: they
  speed up the way it leans, up to 0.5 page long edges per second at a
  20° tilt, keep rolling after it levels, slow down by themselves, and
  bounce back a little off black ink and the page edges. The way the kid
  holds it when play starts (or at Restart, or a tap on the tilt button)
  counts as level, and tilts under 2° count as level too. iPhones and iPads
  only tell a page how they tilt after a tap asks, so on touch screens the
  play screen has a tilt button (📱) that asks. Without tilt, the arrow
  keys, WASD and the four on-screen buttons lean it instead. Any maze
  drawing plays as a Roll level: red sends a ball back, like holes.
- **Sends back** puts the hero piece at its start, still in play, with the
  same puff and sound as destroying it. The level never restarts from red.
- **Chases**: each red thing (but red touching a hero piece's start, which
  stays harmless and still) glides towards the nearest hero piece in play,
  slower than a hero runs (0.12 page long edges per second), through the
  air even in Jump. It slides along black ink and the page edges and passes
  through everything else. A restart puts it back where it was drawn, and
  so does sending a hero piece back, or it would wait on the hero's start.
- **Patrols** (Neil, 2026-12-04): each red thing walks back and forth at
  0.07 page long edges per second. In Jump it falls and stands on the
  ground, and turns back at walls and at ledges, so a ledge's end is a safe
  spot. When it sees a hero piece straight across (their heights overlap
  and no black ink is between them) it runs at it at 0.18, still slower
  than a hero; at a ledge it waits at the edge instead. Falling off the
  bottom puts it back where it was drawn. In Maze it walks left and right
  the same way, with nothing to fall from.
- **Per thing**: picking a purple thing shows Falls and Stays put; picking
  a red thing shows Destroys / Sends back and Stays / Chases / Patrols. Each
  overrides the level's value for that thing only. A hero piece touching
  red that destroys and red that sends back at once is destroyed. Moves and
  the bottom edge are level-wide only: they don't make sense per thing.
- Gravity is not a toggle of its own: it goes with Moves (steering has none).

## Platformer rules table

What each kind of drawn element becomes under the color and world rules
above. The walkthroughs below check it against both platformer fixtures.

| Drawn                                  | Becomes                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------- |
| Black line, shape or text              | Terrain, unless erased.                                                       |
| Black touching or inside another color | Terrain, separate from that color's entity.                                   |
| Green figure, after merging            | One hero piece (a capsule in v1).                                             |
| Several green figures                  | Several hero pieces on the same controls; they don't push each other.         |
| Blue shape or word                     | A goal. Stays where drawn.                                                    |
| Red ink, filled or outline             | A hazard. Stays where drawn; only the ink is deadly.                          |
| Purple shape                           | A pushable. Falls at start, or "stay put until touched" if set in the editor. |
| Blue or red drawn on purple            | Stays where drawn; the purple moves away under it.                            |
| Hero piece off the bottom edge         | Respawns at its start.                                                        |
| Pushable off the bottom edge           | Gone until the level restarts.                                                |
| Left, right and top page edges         | Walls.                                                                        |
| Specks a few cells across              | Dropped.                                                                      |
| Ink past the printed frame             | Cut at the page edge; strokes crossing the frame are kept up to it.           |

Distances below are in the 2048 px fixture photos, where the page is about
1900 px wide and 1500 px tall (about 3.7 px per cell). The verdicts assume
the hero's collision box is clamped well below the drawn figures, which are
about 19% of page height; at full height, red hanging over some ledges gets
in the way.

### Walkthrough: `platformer-triangles`

A climb. Two stick figures stand on a ground line above a red band; nine
black-topped red triangles step up and to the right toward a blue raindrop
at the top; a purple square sits on the triangle at the far right.

| Element                                               | Becomes                              | Plays well?                                                                                                                                                                                                                                                |
| ----------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Red scribbled band along the bottom, past the frame   | Hazard                               | Yes. A hero piece that falls in is destroyed before it reaches the bottom edge.                                                                                                                                                                            |
| Long black ground line above the red band             | Terrain                              | Yes. The start floor. Its left end sits under the red side of the bottom-left triangle.                                                                                                                                                                    |
| Short black line at the far left                      | Terrain                              | Yes. Unused, harmless.                                                                                                                                                                                                                                     |
| Nine triangles: black top, red sides                  | Terrain ledge on top of a red hazard | Yes, and it is the point of the level. Standing on a ledge is safe; touching a side or a corner is not. The four-sided one's red left side pokes up past its ledge on the side the hero lands from.                                                        |
| Two green stick figures (one with a curl by its head) | Two hero pieces                      | Mostly. The right one's head is 30 to 50 px under a triangle's red side, so jumping before walking left destroys it. The level goes on with one.                                                                                                           |
| Purple square on the right triangle                   | Pushable, resting on the ledge       | Yes, carefully. It is the step up to the top triangle. Its right edge is flush with the ledge end and only about 50 px of ledge is free, so landing hard pushes it off. Without it the level can't be won until the kid presses Restart (open question 5). |
| Dark strokes inside the purple square                 | Part of the square, or terrain       | Yes. As purple, nothing changes. As black, they pin the square in place, and it is still a step. As blue, they'd be a stray goal.                                                                                                                          |
| Blue raindrop above the top triangle                  | Goal                                 | Yes. Reached from the top ledge.                                                                                                                                                                                                                           |
| Small specks in the middle of the page                | Dropped                              | Yes.                                                                                                                                                                                                                                                       |

Route: ground, bottom-left triangle, the one above it, the four-sided one,
the one to its right, the purple square's ledge, the top of the square, the
top triangle, the goal. Each step is up to about 200 px up (about 13% of
page height) and up to about 190 px across (about 10% of page width).
Winnable.

### Walkthrough: `platformer-fire-boat`

A green stick figure starts on a short black ledge at the top left, next to
"3 2 1 GO" in black. Below is a large red shape (the boat) with a black
outline along its sides and bottom, a tall black line on its left and a
hooked black line on its right; its red top is bare. On the right are a
purple cart with black wheels carrying a red fire, and straight below it a
purple lamp post on a purple dock with a blue raindrop on it. The left part
of the dock is drawn as coils, maybe a spring.

| Element                                         | Becomes                   | Plays well?                                                                                                                        |
| ----------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| "3 2 1 GO"                                      | Terrain                   | Yes. Floating blocks above and left of the start ledge; the kid can erase them.                                                    |
| Green stick figure                              | Hero piece                | Yes.                                                                                                                               |
| Black ledge under the figure                    | Terrain                   | Yes.                                                                                                                               |
| Red boat                                        | Hazard                    | Yes. Walking off either end of the start ledge lands on its bare red top; the hero must jump right over it.                        |
| Black outline, left line and right hook of boat | Terrain                   | Yes. The hook's short arm is the only safe landing between the boat and the dock.                                                  |
| Red fire on the cart                            | Hazard, stays where drawn | Accepted for v1. If the cart moves, the fire hangs in midair, as "never ride on purple" says.                                      |
| Purple cart                                     | Pushable, falls at start  | Yes, by luck. It rests on its own black wheels, so it stays up until the hero pushes it off them; then it lands on the lamp below. |
| Black wheels                                    | Terrain                   | Yes. Four small fixed bumps that hold the cart up.                                                                                 |
| Purple lamp post and dock (one entity)          | Pushable, swings on hook  | Probably. Its ring hangs on the black shade inside it, so the lamp and dock hang there instead of falling off the page.            |
| Black lamp shade                                | Terrain, a hook           | Yes. It is the hook the lamp hangs from: the lamp and dock hang still until touched, then swing on it.                             |
| Blue raindrop on the dock                       | Goal, stays where drawn   | Yes, while the dock hangs.                                                                                                         |

Verdict: probably winnable, but only because the black wheels and shade hold
the cart and the lamp up; the kid drew them as fixed structures. Without that
black, both would fall off the page at the start and leave the fire and the
goal in midair. The route: jump right from the start ledge past the boat to
the hook, jump down to the dock, then get over the lamp post to the goal,
which needs a jump of about 300 px (about 20% of page height), or erase the
post. See open question 1.

### Measured from these drawings

- **Merge distance.** The tightest gap between separate figures is between
  the bottom two slingshot faces: about 10 to 20 px, 3 to 5 cells. The two
  stick figures in `platformer-triangles` are about 70 px (about 20 cells)
  apart. Merging must join a head to its body but stay under about 3 cells,
  or some separate figures become one piece.
- **Jump.** The triangles route needs about 13% of page height up and 10% of
  page width across. A default jump of about 15% of page height is a good
  first target; the fire-boat lamp post needs more, which a double jump
  gives.
- **Color reading.** Both photos of each drawing give the same entities by
  eye. The no-flash fire has small dark flecks inside it; as black they stay
  terrain inside red, which is harmless. Dark strokes inside a fill should
  read as the fill's color. The fire-boat purple is the same blue-violet as
  the slingshot dome, so purple read as blue (a cart or dock turned into
  goals) is a risk in the platformer too.

### Open questions

1. **Purple drawn as a fixed structure.** Each purple object already has a
   per-object editor toggle, "falls at start" (the default) or "stay put
   until touched", stored in the edits as an entity property. Is a third
   choice, "never moves" (a fixed purple ledge), also needed? In
   `platformer-fire-boat` the cart and dock stay up only because black holds
   them; drawn without it, neither existing choice would keep them there.
2. **What "touched" means.** Does "stay put until touched" wake on a hero
   piece only, or on any body, such as the cart landing on the lamp?
   _Proposed with step 2 and built: it wakes when a hero piece touches it,
   or when a pushable moving faster than 2% of the page's long edge a second
   comes into contact (the cart landing on the lamp). A pushable resting
   against it doesn't wake it. Open for Neil to confirm._
3. **Pushables against red and blue.** Do pushables collide with red and
   blue, or pass through? If red is solid to purple, a purple square on the
   red band becomes a safe step. _Proposed with step 2 and built: they pass
   through, so a pushable falls through the red band and off the page; open
   for Neil to confirm._
4. **Hero piece starting on red.** If every hero piece starts touching red,
   the level restarts forever. Lean: the editor marks the red and asks the
   kid to move or erase it, and the capsule is never grown into red ink.
   Built in step 2: the red stays drawn but harmless, and the editor marks
   it and asks the kid to fix it (see v1 simplifications).
5. **Restart button.** If a pushable the route needs falls off the page, the
   only way to restart is to lose every hero piece, and with no red in reach
   there is no way at all, since falling off the bottom respawns. Built in
   step 2: a Restart button on the play screen.

## Slingshot rules table

Neil chose slingshot as the second game mode (2026-12-04, before maze).
Side-on with gravity. These are the first rules; tune them on the
`slingshot-castle` fixture and with the kids.

| Drawn                         | Becomes                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Black line, shape or text     | Static terrain: the ground, walls, things shots bounce off.                                                   |
| Green figures                 | **Shots**, thrown one at a time, lowest first. Each waits where drawn, only a drawing, until its turn.        |
| The lowest green figure       | Marks the **launcher**: each shot in turn is thrown from where it was drawn.                                  |
| Blue shape                    | A **target**, a body that stays put until touched. Win when every target is hit.                              |
| Purple shape                  | A **block**, a body that stays put until touched, then falls and tumbles.                                     |
| Red ink                       | Fire: a shot that touches it is gone, and the next shot comes up.                                             |
| Target touched by a shot      | Hit: it sparkles and is gone.                                                                                 |
| Target knocked down           | Hit, once it has moved a quarter of its size, turned an eighth of a turn, or left the page.                   |
| Anything off the page's edges | Gone: the page has no walls, so a shot can fly out.                                                           |
| A thrown shot stops or leaves | Its turn ends once it is gone, has nearly stopped for half a second, or after 8 seconds; the next shot comes. |
| Out of shots, targets left    | "Try again": the level starts over.                                                                           |

A drawing with no green is over at once ("Try again"); one with no blue is
free play, never lost.

The editor's **Jump** / **Throw** button, beside Play, swaps the game the
drawing plays as, and its hints follow (for Throw: something green to
throw, then a blue target). The slingshot's play screen has Back and
Restart, a targets-left counter, the aim drawn as a dashed line while the
kid pulls, and "You win!" or "Try again!" at the end.

Aiming: the kid drags back from the waiting shot, like pulling a sling, and
lets go (a drag can start anywhere on the page); it flies the other way, faster the farther it was pulled, up to a
pull of a fifth of the page's long edge. A full pull throws about one and a
half page widths on flat ground. On a keyboard, the arrows aim and Space
throws.

"Touched" counts a moving thing coming within reach of its next two
steps, so a fast shot that would bounce off between steps still wakes or
hits what it reached. Shots weigh three times their ink.

On the fixture: the castle's red-violet blocks read as black, so they are
fixed terrain around the targets. Painted purple in the editor, they join
the dome into one body, which the black creature drawn on top pins; a soft
throw that rolls into the base still knocks out the two lower targets.
The upper two stay out of reach.

Open: purple drawn as outlines stays hollow (only its ink is solid), and
one huge purple shape, like the fixture's dome, is one body. Red-violet
reading as black is a color-reading issue.

## Pinball rules table

Issue 100 (2026-12-05); red and blue swapped and the drag launch added at
Neil's request (2026-12-04, issue 111). A side-on table with gravity pulling
down the page, gentler than a fall (0.9 page long edges per second squared).
First rules; tune them with the kids.

| Drawn                              | Becomes                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Black line, shape or text          | Static walls the ball bounces off.                                                                                                                                                                                                                                                           |
| Green figure                       | A **ball**, a circle as wide as the figure's smaller side (kept between 1.2% and 3.5% of the page's long edge). It waits where drawn until launched. Several green figures are several balls, launched together; a lost one waits until every ball is down. Its sprite keeps the drawn look. |
| Blue shape                         | A **bumper**: static, and a ball that touches it is kicked straight away from its middle at 1.1 page long edges per second. The first kick lights it. Light every bumper to win; with none it plays for fun.                                                                                 |
| Red ink                            | **Danger**: only the ink, as in Jump. Solid like black, so a fast ball can't skip it; a ball that touches it is lost.                                                                                                                                                                        |
| Purple shape                       | A **flipper**, turning on the middle of its end nearer the page's side. Those on the left half of the page are the left flippers; the rest are the right ones. Held, it swings up 0.6 radians; let go, back.                                                                                 |
| Left, right and top edges          | Walls.                                                                                                                                                                                                                                                                                       |
| Lost ball (red, or off the bottom) | Back at its start, waiting to be launched again. No game over and no lives.                                                                                                                                                                                                                  |

- **Launch:** as in Golf. While every ball waits, the kid drags back anywhere
  and lets go; a line shows the aim, and the ball flies the other way,
  faster the farther the pull, up to a fifth of the page's long edge. A
  full pull sends it about one page long edge high. On a keyboard, Space
  launches straight up at a full pull.
- **Flippers:** while any ball is in play, hold the left or right half of the
  screen for that side's flippers; on a keyboard, Left/A/Z and Right/D/M,
  and Space, Up or W for both. A counter shows bumpers left to light.
- **Fast ball:** balls use continuous collision detection and never go
  faster than 2.5 page long edges per second, so a one-cell stroke stops
  them.
- The editor's per-thing choices (purple falls or stays put, red's rules)
  and the rule toggles don't apply to pinball.

## Golf rules table

Neil approved golf as the next game (2026-12-05, issue 98). Mini golf seen
from above: nothing falls. It reuses Throw's aim: drag back anywhere on the
page and let go, up to the same longest pull; the arrows and Space work as
in Throw.

| Drawn                     | Becomes                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Black line, shape or text | Walls: the ball bounces off them. The page's four edges are walls too.                                                     |
| The biggest green figure  | The **ball**: drawn as the kid drew it, it rolls as a circle as wide as its narrow side (clamped). Other green is drawing. |
| Blue shape                | A **hole**. The ball drops in when its center is over blue ink and it is rolling slowly enough.                            |
| Red ink                   | **Water**: the ball goes back to where it was hit from, and that costs one more stroke.                                    |
| Purple shape              | A **block** the ball can push; it slides and slows down.                                                                   |

A **stroke** is one hit. The ball rolls, slows down and stops; once stopped
it can be hit again. A full pull rolls it about one page long edge on open
paper. The play screen counts strokes and ends with "Hole in one!" or how
many hits it took; fewest strokes is best. A drawing with no blue is free
play. In the editor, the hints ask for a green ball and a blue hole. A
stopped ball that a sliding block knocks rolls again, and can splash or
drop in. A ball hit from where red overlaps it splashes only after it has
been on dry paper, so it can always get out; black inside the ball is a
wall, as everywhere, for the kid to erase.

## Herd rules table

Issue 105 (2026-12-05). A crowd game seen side-on: walkers march out of
the green figures and the kid draws black lines while they walk, to lead
them home. Neil chose drawing live over handing out jobs. First rules; tune
them with the kids. Walkers are not Rapier bodies: each is a one-cell-wide
column on the level map (2% of the page's long edge tall), so dozens stay
cheap and every run is the same.

| Drawn                     | Becomes                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Black line, shape or text | Ground and walls.                                                                                                                |
| Green figure              | A **door**: 20 walkers leave the green figures in turn, one a second, from each figure's feet, heading toward the page's middle. |
| Blue shape                | **Home**: a walker that touches it is saved. 15 home wins.                                                                       |
| Red shape                 | A walker that touches it is lost.                                                                                                |
| Purple shape              | A **trampoline**: solid, and a walker on it bounces up (12% of the long edge). A fall onto it never hurts.                       |
| Left, right and top edges | Walls.                                                                                                                           |
| Off the bottom edge       | The walker is lost.                                                                                                              |

- **Walkers** walk at 0.07 page long edges per second, step up ledges up to
  half their height, and turn at anything taller. Off a ledge they fall
  straight on; a fall longer than 18% of the long edge loses them.
- **Drawing live:** a finger or mouse on the page draws black ink, which
  walkers stand on at once. It only goes on bare paper and never on a
  walker. Ink is limited (1.5% of the long edge squared, in cells, about one
  page width of line); a meter shows what's left. Restart wipes it.
- **End:** "You win!" when 15 are home; "Try again!" as soon as too few are
  left to make it. Walkers stuck pacing never end the game; the kid draws
  more or taps Restart.
- **Buttons:** Pause, and fast-forward (three times as fast).
- The editor's per-thing choices and the rule toggles don't apply to Herd.

## Home

Home (issue 126, step 1) shows every game as a big card (its How to draw
picture, name and goal line), the game last picked on this device first,
then **My levels** once there is a saved level, **Make things** and **How to draw**. The
cards scroll when they don't all fit. Tapping a game remembers it as the
last game and opens its game page (step 2): the game's name and goal line,
then its start buttons, **Take a photo**, **Pick a photo**, **From my
things**, and **Back** to Home, then the game's How to draw picture and
one line per color. The buttons come first so they show without scrolling;
the guide below scrolls when it doesn't fit. A new level made there
plays that game; the editor's game button can still change it.

The play screen (step 3) has **Back**, to the level's edit step (even when the level
was played straight from a photo or opened from My levels), and **Fix it**
(🔧), which opens a picker over the game: a big picture for each fix,
**Wrong shape** (the corners step), **Wrong colors** (the check step) and
**Draw on it** (the edit step), then the game switch (🎮 and the game's
name, opening the game picker; the level then plays as the picked game,
saved) and, in the platformer, **Jump and speed**. A level with no photo
offers only Draw on it. Wrong colors reads the page again and drops the
painting, so with painting it asks first (Keep painting / Start over),
as the editor's Fix colors does. Fix it comes before Edit for the same
reason: the colors are fixed first, then painted on. The end screen has
Play again, Fix it and Back.

## Make things

Home's **Make things** button (Neil, 2026-12-07) makes things for My things
without making a level: **Take a photo** or **Pick a photo** of drawn
things, read like a level's photo (the corners and check steps only when in
doubt). Its things may be drawn in any colors (Neil, 2026-12-07): any ink whose
darkest channel is 70 or more below white on the evened page counts
(a cell has ink when 30% of its pixels do),
orange, yellow and pink too, and black outlines are part of the thing.
Off-key ink joined to the page's edge (a shadow, a gray edge) is dropped.
Touching or nearly touching ink (within 2 cells) is one thing, sized as
the shelf collects stickers (see My objects), outlines included; when
none is left, the key-color things are kept as a level's are. Each is typed by the key
color most of its colored cells read as, black aside, or Hero when none
do. The things show as cards, each with its picture and a type button that cycles Hero,
Goal, Danger and Box as the shelf's Type does; they keep their real ink.
**Keep them** puts them all on the shelf, starred, and goes Home, which
says they were kept (a look-alike replaces one already there, as on the
shelf). With no things found it says to draw each thing
big, in one color, with space around it. **New photo** and **Back** keep
nothing.

## How to draw

Home's **How to draw** button opens a guide (issue 107): one
page per game in the game picker (Jump, Maze, Roll, Throw, Pinball, Golf,
Herd), each with a sample drawing in the five key colors, one line on how
the game plays, and one short line per color on what it does there. The
lines follow this spec's rules tables. Print prints the page without its
buttons, to keep beside the paper while drawing.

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

Saving is automatic: a level is saved when the check step hands it to the
editor, a moment after each change, before play, and when the app is hidden.
One photo is one saved level: going back to the corners or check step and
on again saves over it. Undo history is not saved. Home's
**My levels** opens the gallery: each saved level as its evened page with
its ink, last saved first, with a strip under it showing its game's little
picture and name (Jump's picture for a platformer on its own rules, named
"My rules") and when it was saved ("Today", "Yesterday" or a short date).
Tapping one plays it (or opens the editor if it
has no hero yet), and Fix it, Draw on it, edits it (Back from the editor goes to the
check step, as for a new photo). Each saved level is one record (version 1, `src/saving/saved-level.ts`)
with the photo (downscaled as loaded), page and evened page as JPEG files
(quality 0.9, so a reopened level's pictures are close to, not exactly, the
originals), the corners, teach taps,
color key, read level map, edits and per-entity properties, the kid's jump
and speed tweak, the **game mode** (`platformer`, `slingshot`, `pinball`, `golf` or `herd`; the
platformer when missing), and the platformer's **rule toggles** (Jump when
missing). A level started from a **Background** (see Worlds) has no photo
and no corners, and records the background's id; its page and evened page
are white paper with its ink drawn flat, and its map keeps its own copy of
the black. The entity list
is not stored: it is found again from the map, which is not reread.
Golden test levels use a separate, smaller version 0 file.

Storage: IndexedDB with persistent storage requested (in memory when the
browser won't open it).

**Detailed mode**, for grown-ups: holding the gallery's Grown-ups button
for a moment turns it on until the app closes (a tap only says to hold).
It adds, per level, Delete (a second tap confirms), Corners (back to the
corners step for that photo; going on rereads the colors and saves over the
level, losing its painting, which the hint says) and Export, plus Export
all and Import. An export file is JSON (`scribblecade-levels`, version 1)
with the saved levels and their pictures as data URLs. Importing never
overwrites: a level whose id is already kept comes in under a new id, and
levels that don't read are skipped and counted. Export all also carries the
shelf and the backgrounds (each background's black as runs of empty and
black cells), and Import merges them in without copies. A level with no
photo has no Corners button. Sharing is deferred; see
[ADR 0005](adr/0005-levels-stay-on-the-device.md).

## Architecture

TypeScript everywhere. Vite, Vitest, Rapier (physics in every mode), PixiJS
(rendering), Preact (screens).

Layers, each testable on its own:

1. **Vision pipeline** (Web Worker). Three swappable phases, split only where
   the user checks the result:
   1. find the page, then the user adjusts corners;
   2. flatten, normalize light, find the page's markers, read colors, then
      the user confirms or teaches colors;
   3. clean up and build the level, then the editor.

   Each phase is a pure function over typed arrays, so it runs in a Worker and
   in Vitest under Node. Implementations (hand-written TypeScript, OpenCV.js,
   Rust/wasm) can be swapped behind the phase interface. Color reading uses
   five key colors, each with one anchor per marker found on the page;
   tap-to-teach moves a marker's anchor to another key color or adds one.
   In v1 the
   phases are `findCorners`, `readPageColors` (which keeps the
   evened-out page, so a teach tap reads colors again without flattening
   the photo again) and `buildLevel`; the vision worker runs them.
   Frame removal must not cut drawings that cross the frame.
   See [Color reading in v1](#color-reading-in-v1).

2. **Mode compiler.** Turns a level into a game mode's world.
3. **Simulation.** Headless fixed-step Rapier plus mode rules, driven by
   actions. Testable with scripted inputs. Game modes never draw; they emit
   events.
4. **Presentation.** Renderer, input-to-actions, audio. The renderer gets a
   plain scene description: a per-level setup call (textures, outlines,
   sprites with stable ids), a reused per-frame numeric transform array
   (id, x, y, angle), calls to show or hide a sprite, and calls to start an
   effect (a burst of particles) at a point. Ink read from a photo looks as
   the kid drew it: each entity shows the light-evened photo's own pixels
   inside its cells, so the marker's texture and shading stay, and pixels
   paler than about half-way to white are drawn see-through so paper
   showing through a scribble never hides what moves behind it. Edges follow
   the marker, not the cell grid: dark ink spilling into a paper cell is
   drawn with the ink cell beside it and moves with it, while physics stays
   on the cells. Cells the
   kid painted are drawn flat in the key color's ink, as is a hand-made
   level. Color reading and roles don't change. The play screen turns the
   simulation's events into sounds (synthesized with Web Audio, so there
   are no sound files), hidden sprites, the goal counter and the win
   message.
   Avoid per-frame allocations. **No PixiJS types leak out of the
   renderer**, so a 2.5D renderer can replace it later.
5. **App shell.** Preact screens: snap, corners, check, edit, play, gallery.
   Until Preact arrives with the kid flow (step 3), screens are plain DOM.

### Color reading in v1

What `src/vision/` does today, from the flattened page to the level map:

1. **Even out the light.** Each channel of each pixel is divided by the
   shade of bare paper near it. To find bare paper, the page is cut into
   small blocks, and neighboring blocks join where every channel changes by
   less than 15%. The brightest of the biggest joined regions is the paper: a soft shadow or a
   flash hot spot fades slowly, so it stays part of the paper, while a marker
   fill has a sharp edge and does not. Under ink, the paper's shade is filled
   in from the paper around it. Paper cut off inside a thick outline still
   counts when it is nearly as bright as the paper around it. A fill
   more than four times the size of the bare paper would wash out. Paper comes out white, a shadow does not
   read as black, and marker colors come out the same with or without flash.
2. **Find the markers.** Markers differ from box to box: a navy blue in
   one photo has the hue a blue-violet purple has in another, so no fixed
   set of anchors reads both. Within one photo they are far apart. So each
   cell with ink gives one shade (the middle of its darkest quarter of
   pixels), and the colored ones (OKLab chroma of 0.045 or more) are
   counted by OKLab hue in 5° bins. Each peak in the smoothed count that
   reaches 12 cells and 0.4% of the colored cells is an **ink group**: one
   marker. Two peaks stay apart only when the count between them dips to
   60% of the lower peak or less. Only hue is grouped, since a stroke's
   soft edge and heavy scribble change how light and strong a marker's
   color is but hardly its hue. A group's shade is the middle shade of its
   darker half. Each group takes the key color whose stretch of hue holds
   it: red 10° to 50°, green 125° to 200°, blue 200° to 276°, purple 276°
   to 355°. A group outside them (orange, yellow, the pinks between purple
   and red) is no key color and gets no anchor, so it reads as it would
   with the default shades, mostly as paper. A group within 15° of hue of
   its key color's default shade keeps that default as its anchor, which
   the thresholds below were tuned on; any other group's own shade becomes
   an anchor. Black always keeps its default anchor, and so does a key
   color with no group, so a mark too small to be a group still reads. A
   page with one navy and no other blue or purple goes by the 276° border
   alone and can read wrong until taught. On the ten
   fixture photos this finds exactly the markers drawn with: the navy goal
   and teal heroes of `shadow` read blue and green, and the castle's
   red-violet blocks read purple.
3. **Read colors.** Each pixel takes the anchor whose line from white
   paper to it passes closest, reads as that anchor's key color, and counts as ink when it is
   at least halfway along that line. So the soft edge of a stroke, or a
   light marker, keeps its hue instead of snapping to whichever anchor its
   washed-out shade is nearest. Past the anchor, each line
   bends halfway on toward black, so heavy scribble in dark green still
   reads green; anything darker reads black. A cell takes the color most of its ink
   pixels have, when at least 30% of its pixels are ink.
4. **Clean up.** Remove the printed frame: when thin black runs (6 cells or
   fewer, starting within 2% of the long edge) hug at least 3 edges along
   30% of each, clear the outer part of each run as thick as the frame line,
   so a ground line drawn touching the frame stays. Fix the lens's one-cell
   colored fringe along strokes. Settle flecks where two colors meet (see
   World rules). Drop specks of 9 cells or fewer, thin ink (under 2.5 cells
   thick on average) lying wholly within 2% of the page edge, and ink that
   touches the page edge but reaches no further in than 4%. Last, close
   small gaps in scribbled fills: empty gaps up to 2 cells wide between ink
   of one color, and empty holes of up to 48 cells enclosed by one color
   other than black, take that color. Only empty cells change, never one
   touching another color's ink, and a cell two colors reach stays empty.
   A small black ring, like a window, stays open. On the platformer fixtures this cuts collider rectangles by
   a fifth to a half.

Entities merge same-color cells up to 2 empty or other-color cells apart.

### How sure the reading is

Each phase also says why its guess may be wrong (`src/vision/doubts.ts`),
so the app can skip the kid's checks when there is no doubt (issue #126,
step 6; ADR 0010).

- Finding the page: no page found; corners from the paper's edges instead
  of a printed frame; one side running off the photo; or a side met by
  fewer than 60% of its rays (the fixtures' whole frames have 72% to 94%).
- Reading colors: an ink group within 2 degrees of hue of the green/blue
  or blue/purple border, or one in no key color's stretch (orange, yellow,
  pink). That last ink mostly reads as paper, often rightly (a yellow
  sun), so it can be a false alarm; and a misread more than 2 degrees off
  a border is not caught.
- Building the level: the game's own check (`checkFor`), as the editor's
  hint uses it: no hero, no goal, red at the start, and so on.

On the 10 fixtures, 7 have no doubt. `slingshot-castle-flash` (frame off
the photo, a faint side) and the two `shadow-*` photos (plain paper, no
page found) doubt the page; `shadow-noflash`'s navy, a degree from purple,
doubts its colors. Every fixture reads right with its corners, so the
signal has caught no real misread yet: it needs holdout photos before
step 6 trusts it.

A new photo is read without stopping: the page is found and its colors
read on their own. With no doubt from either phase and no problem from the
game's check, it goes to **What I saw**: the page with the colors read on
it, "Here's what I saw!", a giant **Play** and a small **Fix it** (the check
step, whose Fix corners goes on to the corners step). The level is saved
and the game starts downloading as it shows. Any doubt sends the kid to the
steps instead: no page or a page doubt to the corners step (its handles on
the corners found, if any), a color doubt or a level problem to the check
step. Because the signal hasn't caught a real misread yet, What I saw is
always shown when the steps are skipped, so a wrong guess is in sight
before playing; any clue at all, even a likely false alarm, keeps the steps.

### v1 simplifications

- Each merged green figure is one simple capsule hero.
  Heroes use Rapier's kinematic character controller
  ([ADR 0007](adr/0007-kinematic-hero-controller.md)) with a capsule
  collider sized to the clamped box. It looks like its drawn green cells,
  kept in place around that box. Only the box touches things: a drawing
  bigger than the box (the fixture stick figures are about twice as tall)
  can overlap ledges, pass into red ink without harm, touch a goal without
  collecting it, or stick out past the page's edge; a drawing smaller than
  the minimum box leaves a gap where red can still hit it. A box collider
  got stuck on the small steps between cell rectangles. The rounded bottom
  lets a hero sink a little at ledge edges. On drawn slopes a hero walks
  slower: at 45° it covers about half the sideways distance.
- Colliders are merged cell rectangles, for terrain and purple objects alike.
  Upgrade to traced outlines only if play feels bad.
- Corners: auto-guess plus drag. Colors: the page's own markers grouped by hue,
  plus tap-to-teach plus a paint brush. Cleverer detection comes later,
  measured on holdout photos.
- The corners step guesses the page (in the vision worker) and shows four
  big handles to drag, by finger or mouse. The guess is the printed frame
  when at least three of its sides show, each side a straight line fitted
  to where rays in from the photo's edge first cross thin dark lines, with
  a side that runs off the photo taken as the photo's edge; else the
  paper's edges the same way; else the handles start a little inside the
  photo's corners and the hint asks the kid to drag them. Each corner is
  fitted from the halves of its two sides nearest it, since lenses bow
  straight lines a little. On the eight fixture photos the guess is within
  about 0.5% of the long edge of corners read by eye.
- Done on the corners reads the page and shows the check step: the read
  colors over the faded page. The Photo button flips to the photo alone at
  full strength and back, so the kid can spot what read wrong; a tap on the
  page flips back to the colors. A teach tap on a wrong spot, then a color
  choice (shown in place of the buttons), takes the middle shade of the darkest
  quarter of the pixels near the tap. When that ink is one of the page's
  markers (the anchor it read as is within 15° of its hue, and no other
  anchor is nearer in hue) and read as another key color, that anchor
  moves to the chosen key color, so everything drawn with that marker
  follows the one tap. Otherwise the tapped shade is added to the chosen
  key color as a new anchor: for gray ink such as black, for ink between
  two markers, and for ink whose marker already reads as the chosen color.
  A shade the chosen color already has changes nothing, and the hint says
  to use the paint brush. The
  page's colors are then read again; a tap on bare paper teaches nothing and says so. Undo drops the
  last teach tap. Teach taps stay with the level while the kid moves
  between the check, edit and play steps; dragging the corners again
  starts the check step over without them. Looks good goes on to the edit
  step. Fix it, Draw on it, from play returns to the edit step with the edits kept; Fix
  colors there returns to the check step and drops the edits.
- The v1 editor shows the read colors over the faded page, with a paint
  brush for each key color, an eraser, a thin and a thick brush (sized in
  screen pixels, so they feel the same on any screen, but never more than
  1% or 3% of the page's width) and Undo, one stroke
  at a time. One finger paints at a time. Fix corners asks first when there
  is painting to lose.
- The editor's Pick tool (the entity tool) picks one thing, an entity, and
  shows it with a light blue glow. The picked thing can be recolored or
  erased as one Undo step, and a purple one switched between "Falls" (the
  default) and "Stays put". A property is anchored to the entity's first
  cell, and the entity keeps it while any anchor lies among its cells; a
  thing painted apart from its anchor falls again. While a thing is picked,
  what can be done to it, with Undo and Done, takes the place of the tools
  and of Fix corners and Play; Done or a tap on empty page puts them back.
- The picked thing can be resized, as one Undo step: by dragging a blue dot
  by its top right corner (away from the thing grows it), by pinching with
  two fingers anywhere on the page, or with the arrow keys on the dot. One
  drag or pinch makes it 5 times bigger or smaller at most. A resize keeps
  the middle of the thing's bottom edge still, so a thing standing on a
  floor still stands there, and scales its cells: growing, each cell copies
  the one under its middle; shrinking, a cell keeps ink if any cell it
  covers had some, so thin lines survive. It never paints over other ink
  or off the page. A purple thing keeps "Stays put" when resized. With a
  thing picked, a tap picks only when the finger lifts, so a pinch never
  picks something else.
- Controls: arrow keys, WASD and Space, plus on touch screens (a finger
  as the main pointer, or from the first touch) big left and right buttons
  beside the page on the left and a jump button on the right, never over
  the page. Every finger counts on its own, so holding right and tapping
  jump works, and a finger sliding from one button to the other switches.
  Pressing jump again in the air makes one double jump, about three
  quarters as high as a jump from the ground; landing gives it back.
  While playing the page doesn't scroll, zoom or select text. Held upright,
  the buttons sit in a row under the page instead; on a small phone held
  sideways the page shrinks to make room for them.
- Each purple entity is one pushable: a dynamic body made of its merged cell
  rectangles. Most can't rotate (a box that tips lets a hero ride up over
  it; see [ADR 0007](adr/0007-kinematic-hero-controller.md)), with two
  exceptions. One at least twice as tall as it is wide can topple like a
  domino: a sideways push also tips it. One that hangs on black ink swings:
  when a piece of black ink inside its bounds has its purple straight below
  the black's middle and on both sides, like a hook through a ring, that
  black is a hook. The pushable hangs from a hinge at the hook's center and
  passes through the hook, which stays terrain for heroes; other purple
  things pass through hooks too. Black detail on solid purple, like a car's
  window, is no hook: the hook needs the ring's empty hole under it. A
  fallen domino only slides, and a hero can step up onto it. A hung pushable
  hangs still until touched, like one set to stay put. It then swings on a
  spring that pulls it back to how it was drawn, instead of tipping under
  its own weight. A hero piece standing on it presses down with its weight
  (its box's area, as ink weighs), so the end it stands on dips: about 20°
  for the heaviest hero piece at the far end, and more with several. Landing
  adds a knock. A hero
  piece rides the point under its feet. A hero piece
  that walks into one sets its sideways speed to walking speed times
  `0.01 / (0.01 + area)`, with its ink area in page long edges squared: a
  square a tenth of the page across goes at half speed, smaller ones nearly
  at walking speed, much bigger ones barely move. The hero follows it
  ([ADR 0008](adr/0008-heroes-push-by-setting-speed.md)). A pushed box is
  lifted onto a step up of at most 1% of the page's long edge, so it doesn't
  stop dead at a wobble in a drawn floor. A hero piece standing on a
  pushable rides along as it slides or sinks. A pushable that lands on a
  hero piece rests just above it, and the hero can still walk out from
  under it. A black stroke across a
  purple object (the cart's wheels) splits it into separate entities.
- A red entity within 2 cells of a hero piece's start box (a red mark on
  the hero, or a red floor under it) is drawn but not deadly, so the level
  can't restart forever. The edit step marks it with a blinking glow and
  asks the kid to erase it or move the hero, with an Erase red button.
- One-tap fixes (issue 80): the fixture survey found only two common
  problems, red at a hero's start (maze flash) and specks, tiny dots of
  any color left after clean-up (maze and slingshot photos; none in the
  platformer ones). A speck is a thing under 24 cells on a 512-cell map
  (scaled by area for smaller maps); the only thing of its color is never one. The edit step marks the first problem
  that has a fix, even under a hint about another one, and shows Erase red or Clean up, which erases the marked
  cells as one Undo step. Nothing is fixed without the tap, and saved
  levels are not rechecked by themselves. In Maze and Roll (no
  gravity), a blue goal that black walls shut off from every hero piece is
  walled in: the hint says so and the goal is marked, and the kid erases
  some black to open a path. It is walled in when no path for the middle
  of the narrowest hero piece's collision box (its short side, less a cell
  to spare) gets within that half-width of it; red and purple don't block,
  and a crack too thin for the hero doesn't count as a path. Jump is not
  checked, since what a jump reaches is too hard to tell for sure. No
  fixture had a gap in a wall, so closing gaps waits for a drawing that
  needs it.
- The play screen has a Restart button beside Back and Fix it that puts hero pieces,
  goals and pushables back to their start at any time. Both sit in a strip
  above the page, or stacked at the top of the left buttons' column on a
  sideways touch screen, so they never cover the page. They hide while
  "You win!" shows, which has its own Play again, Fix it and Back.
- Every screen fits the window without scrolling on phones and tablets
  held either way and on desktops, clear of a phone's notch. The photo on
  the corners step and the page on the edit step grow to fill the room the
  hint and buttons leave. On wide or short sideways screens the edit tools, and on phones
  held sideways the corners step's buttons, sit in a column beside the
  picture. Without touch buttons, the play screen names the keys in the
  strip above the page when there is room.
- The same sound plays at most once in 0.15 s, and the last goal plays only
  the win sound.
- Juice: a sparkle where a goal is collected, a puff where a hero piece is
  destroyed, a little dust when one lands from a fall or jump or double
  jumps, and on a win confetti raining over the page and popping up from
  both bottom corners, a fanfare, then a bouncing "You win!". Every game
  wins this same way.
  Effects come from a fixed pool of particles in the renderer, driven by
  the simulation's events.
- Build only the platformer. Extract a game-mode interface when the second
  mode arrives.

## Stickers

A kid's big drawn things are collected as **Stickers** onto a **Shelf**, to
stamp onto other pages (issue 50; Neil chose "auto-collect, kid curates").
A sticker is picked from the level map with the edits applied: each
non-black entity of at least 500 cells that doesn't touch the page's edge
and is at most 40% of the page wide and tall. It holds that one entity only,
cut out to its box, with its key color where the entity is and empty
elsewhere, plus its size as a share of the page's long edge. Black is never
a sticker and never part of one: it is always its own entity and always
terrain (Neil, 2026-12-04). On the no-flash fixtures this picks the two
stick figures, the raindrop, one red triangle side (502 cells) and the
purple square in `platformer-triangles`, and the stick figure, the
raindrop, the fire, the boat, the cart and the lamp with its dock in
`platformer-fire-boat`.

The shelf keeps one of each thing. A new sticker replaces an old one that
is the same drawn thing, keeping the old one's star:

- From the same level re-saved: the same color, and its box overlaps the
  new one's by more than half of the new one's.
- The same drawing in a new photo: the same color, aspect ratios within
  15%, and, shrunk to a 32 × 32 grid (a grid cell counts as ink when at
  least a quarter of it is), overlapping by 0.8 or more (shared over
  either). On the fixtures, each thing's flash and no-flash photos overlap
  by 0.88 to 0.97; different things by at most 0.75 (the two drawings'
  raindrops) and the two stick figures by 0.41.

The editor's **My objects** tool (★; the kid-facing name for stickers,
Neil, 2026-12-04; code and glossary say Sticker) opens the shelf in place
of the tools:
up to four stickers, starred first, then
newest by when their page was first opened; three sizes (small is half
as drawn, big one and a half times, where "as drawn" keeps its longer side
the same share of the page's long edge); and Flip. The kid taps or drags on
the page; a see-through preview follows the finger, and letting go paints
the sticker's inked cells as edits in one Undo step, never erasing what is
under its empty cells. From then on it is drawn ink like any other. The
shelf is kept on the device (IndexedDB store `stickers`, one record), and a
level's stickers are collected once, when it is first won (any game), so
a wrong color guess fixed before then never lands on the shelf, each
thing's Type is as the kid set it, and a reopened level's stamps never come
back as copies. A saved level records whether its stickers were kept
(`stickersKept`; missing on older saves, which kept them on first save). Beyond 100 unstarred stickers the
oldest are hidden, not deleted. Export all carries the shelf, and Import
merges it in. Star (☆/★) and Hide act on the chosen sticker:
a starred one comes first and the cap never hides it; Hide takes a second
tap ("Sure?", undone after 4 s). On the Pick tool, **Keep it** puts the
picked thing on the shelf, starred, whatever its size; it is not offered
for black. Star, hide and kept stickers are saved at once. The shelf is not a brush:
Done, or leaving the editor, goes back to the tool used before it.

A purple sticker kept from a thing set to "stay put until touched"
remembers it, and stamping it sets "stay put" on the thing stamped. A
sticker collected or kept from a photo also keeps its box cropped from the
flattened page, about 128 px on the long side (a JPEG data URL), and the
shelf shows that picture; one without (from before) shows its cells.
Export and import keep both.

**Real colors and types** (Neil, 2026-12-06): a sticker is a drawing in
whatever colors it was drawn, saved as a type. Collected or kept, it also
keeps its own ink as the game draws it (see the look under Architecture),
cut out with clear paper around it, at most 256 px on the long side (a PNG
data URL, `ink`). The shelf's **Type** button cycles the chosen sticker
through Hero, Goal, Danger and Box (green, blue, red, purple; named for
Jump, since the map stores key colors, never roles): its cells take that
key color, and "stay put" goes unless it stays purple. It remembers the
color it was drawn in (`drawnAs`), and finding repeats compares that, so a
retyped sticker is still replaced, not copied, by a new photo of it. Stamping paints the
type's key color as before, so the game rules see the type, and also
pastes the sticker's ink, stretched and flipped like the stamp, into the
level's **stamped ink**: a picture the size of the evened page plus the key
color stamped in each cell. A painted cell still holding the color stamped
there is drawn from that ink instead of flat; any later paint, erase or Undo
on a cell makes it flat again. A level saves its stamped ink as a PNG
(`stampInk`) and `[cell, code]` pairs (`stampCodes`), and export keeps both;
ink that won't decode leaves the stamps flat, never the level unopened.

## Worlds

Each saved level's black is kept whole as a **Background**, to start new
levels from (issue 57). Kids see these as **Worlds**; code and glossary say
Background, because "world" already means the physics world (Neil,
2026-12-04). Stickers never hold black, so this is where a drawing's
terrain gets reused.

- **Collected on every save**, beside the stickers: all black cells of the
  read map with the edits applied, at the level's page size. A level with
  under 1,000 black cells keeps none (the platformer fixtures have about
  2,300 and 3,000). Its thumbnail is drawn from those cells.
- **One per level**: saving again replaces it. Black that matches another
  level's background is the same background, and adds nothing: that one
  stays (taking this level's star if it had one), so a new photo of the same
  drawing, or a level started from a world and saved with its black
  unchanged, makes no copy. Two maps match when their black, shrunk to a
  32 × 32 grid (a grid cell counts with any black in it), overlaps by 0.7
  or more, shared over either. On the platformer fixtures' goldens, each
  drawing's flash and no-flash overlap by 0.89 and 0.90, the two drawings by
  at most 0.04. (A 64 grid gave only 0.76; counting a grid cell as black
  only when a quarter of it is, as stickers do, gave 0.67: black is mostly
  thin lines.)
- **Stored** in IndexedDB beside the shelf (the `stickers` store, record
  `backgrounds`), one shared set per device, with the shelf's star, hide
  and cap rules: starred first, then newest; beyond 100 unstarred the
  oldest are hidden, not deleted.
- **Only starts a new level.** A game's game page always shows **From my
  things**. That screen lists the kid's worlds, then the starter worlds. It shows each world as a picture, with ☆/★ and Hide
  (a second tap, "Sure?", hides it) under it. Tapping one opens the editor
  on white paper with only that black, as an ordinary edit session, saved
  with no photo (see Level format). There is no check step for it: its
  editor's Back button leaves to Home instead of Fix colors.
  Hiding a world never breaks a level made from it. A level started from a
  world opens on the My objects tool, ready to stamp a hero, goals and more.
- **Starters.** The app ships a few starter worlds (hills, towers, a walled
  room) and starter things (a hero, a star goal, red spikes, a box), drawn in
  code from simple shapes (`src/level/starters.ts`; original art, no outside
  assets). They are never stored or exported: worlds list them after the
  kid's own, and My objects shows them after
  the kid's newest four. They
  have no star, hide or type buttons.

## Fixtures and tests

- Test photos live in `fixtures/`: downscaled to 2048 px wide, EXIF and GPS
  stripped, printed sheet text painted out. Full-resolution originals stay in
  the gitignored `fixtures/originals/`. Fixture photos are CC BY 4.0.
- Golden tests on fixtures use editor-corrected levels as ground truth:
  `fixtures/goldens/<fixture>.level.json`, a version 0 level file
  (`src/level/level-file.ts`) holding the read map as run-length rows and
  the edits. A test checks each fresh read's per-color agreement and entity
  counts against its golden, and a scripted input wins one golden level.
  Save a new golden from the editor in development with `?dev-save` in the
  address, or write a missing one from today's read with `UPDATE_GOLDENS=1`
  (the test fails until it is checked by eye).
- A **holdout** set is never tuned on: another phone, daylight, a hand
  shadow, plain paper.
- Game tests use small synthetic levels and scripted inputs.
- Browser tests (`e2e/`, Playwright, Chromium only) walk every screen with
  a fixture photo at phone, small phone, tablet (each both ways up), small
  window, laptop and desktop sizes. Nothing scrolls, every control is on screen, at least
  48 px (52 px except the smallest phones' editor tools), clear of the others and of the picture, and the photo or page
  fills at least a quarter of the window.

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
  rotation-locked capsule) and pick one; record it as an ADR. Done: the
  kinematic controller ([ADR 0007](adr/0007-kinematic-hero-controller.md)).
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

Auto-fix (red at start, specks and walled-in goals done, issue 80), maze (as rule toggles, issue 88) and slingshot modes, offline install (done, issue 76), local two-player, a 2.5D
renderer.
