# Scribblecade

Turns a photo of a kid's marker drawing into a playable game level, entirely
in the browser.

## Paper and photo

**Drawing**:
What the kid made on paper with markers.
_Avoid_: Sketch, artwork

**Photo**:
A picture of a **Drawing** taken or chosen in the browser.
_Avoid_: Image, scan

**Page**:
The rectangle of paper the level comes from: the printed **Frame** when
present, else the paper edge.
_Avoid_: Sheet (except for printed activity sheets)

**Frame**:
The thin printed black rectangle on activity sheets. It is not part of the
level.
_Avoid_: Border

**Corners**:
The four points that locate the **Page** in a **Photo**. Always draggable.

## Colors

**Key color**:
One of the five marker colors the app reads: black, green, blue, red, purple.
_Avoid_: Label, class

**Color key**:
The customizable table of **Key colors** and their **Anchors**. Each
**Photo** gets its own, found from its **Ink groups**.
_Avoid_: Palette

**Anchor**:
A reference shade that reads as one **Key color**. A **Key color** has one
per marker that reads as it, so it can have several.

**Ink group**:
The ink in one **Photo** that shares a hue: one marker, as far as the photo
shows. Each is matched to a **Key color** as a whole.
_Avoid_: Cluster

**Teach tap**:
A tap on a **Photo** that says what **Key color** the ink there is. It
moves that marker's **Anchor** to the **Key color**, or adds the tapped
shade as a new **Anchor**.
_Avoid_: Calibration

## Levels

**Level**:
Everything needed to play one **Drawing**: the **Level map**, its **Entities**,
and the kid's **Edits**, plus the source **Photo**, **Corners** and **Teach
taps**.
_Avoid_: Map (alone), stage

**Level map**:
A grid of **Cells** over the flattened **Page**, each holding a **Key color**
or empty.
_Avoid_: Label map, bitmap

**Cell**:
One square of a **Level map**.
_Avoid_: Pixel, tile

**Entity**:
A group of same-**Key color** **Cells** that acts as one object, after nearby
pieces merge.
_Avoid_: Blob, sprite, component

**Sticker**:
A big drawn thing kept to use again: one non-black **Entity** of at least
500 **Cells**, not touching the **Page** edge and at most 40% of the page
wide and tall, cut out of a **Level map** as a small grid of **Key colors**.
Never black: black is always **Terrain**. It keeps its real ink colors too,
and its **Sticker type** says which key color it plays as.
_Avoid_: Stamp, clip art, asset

**Sticker type**:
What a **Sticker** plays as when stamped: Hero, Goal, Danger or Box, which
are green, blue, red and purple in the **Color key**. Changing it never
changes how the sticker looks.
_Avoid_: Role, kind, category

**Shelf**:
Where a kid's **Stickers** are kept, across **Levels**: they star favorites
and hide junk there.
_Avoid_: Library, gallery

**Background**:
A **Level**'s black ink kept whole, at its **Page** size, to start new
**Levels** from. Kids see these as "Worlds". One per **Level**, with no
copies of the same drawing.
_Avoid_: World (in code; it means the physics world), template, backdrop

**Gallery**:
The screen listing a kid's saved **Levels**, shown to them as "My levels".
Not where **Stickers** are kept; that is the **Shelf**.
_Avoid_: Level list, library

**Edit**:
A kid's correction stored as a sparse **Cell** override or a property on an
**Entity**, kept separate from what the vision pipeline read.
_Avoid_: Patch

**Fixture**:
A sanitized sample **Photo** committed for tests.
_Avoid_: Sample (in code)

**Holdout**:
A **Photo** used only to measure the vision pipeline, never to tune it.

## Play

**Game page**:
The page a game card on Home opens: the game's goal, its start buttons,
and how to draw it.
_Avoid_: start step, start screen

**Game mode**:
A way to play a **Level** (platformer, maze, slingshot, golf, pinball) that assigns
a role to each **Key color**.
_Avoid_: Game type, genre

**Rule toggle**:
One of the platformer's rules a level can change, such as whether the
player jumps or steers, or what red ink does. A named set of them is a
**Preset**: Jump, Maze and Roll. A preset is shown to the kid as a game, but is
not a **Game mode**.
_Avoid_: Setting, option

**Hero piece**:
In the platformer, one green **Entity** moved by the player's controls.
_Avoid_: Player, avatar, character

**Double jump**:
In the platformer, a second jump a **Hero piece** makes in the air. It has
one ready, given back each time it lands or starts again.
_Avoid_: Air jump

**Terrain**:
In the platformer, black **Entities**: static walls and floors.
_Avoid_: Fixture (means a test photo), platform

**Goal**:
In the platformer, a blue **Entity**. Collect all to win.
_Avoid_: Coin, objective

**Hazard**:
In the platformer, red ink that destroys a **Hero piece** on contact.
_Avoid_: Enemy, lava

**Pushable**:
In the platformer, a purple **Entity** with physics that a **Hero piece** can
push.
_Avoid_: Box, crate

**Detailed mode**:
A switch that reveals settings, the **Color key**, and deleting.
_Avoid_: Grown-up mode, admin mode, technical mode
