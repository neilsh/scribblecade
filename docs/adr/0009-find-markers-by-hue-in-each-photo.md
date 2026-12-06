# Find each photo's markers by grouping ink by hue

Color reading no longer starts from five fixed anchors. For each photo it
groups the page's ink by OKLab hue into **ink groups**, one per marker,
matches each group to a key color as a whole, and gives a key color one
anchor per marker (docs/spec.md, Color reading in v1). The pixel reader is
unchanged: it takes the nearest anchor's key color.

Measured first, on the ten fixture photos: fixed anchors read a navy goal
as purple and teal heroes as blue (`shadow`), and the castle's red-violet
blocks as black. Navy sits at 264° to 275° of hue and the fire-boat's
blue-violet purple at 279° to 284°, so no border between blue and purple
reads every photo. Within one photo the navy and the purple are 30° apart.

## Considered Options

- **More fixed anchors** (a navy, a teal, a red-violet). Rejected: the navy
  and the blue-violet overlap across photos, as measured above.
- **Clustering full colors** (mean shift in OKLab). Rejected: a stroke's
  soft edge and its heavy scribble split one marker into light and dark
  clusters, 9 to 11 for 3 to 5 markers.
- **Hue groups, each with its own shade as anchor.** Found the right
  markers, but shifted thin strokes enough to break the platformer goldens:
  the ink and clean-up thresholds were tuned on the default shades.
- **A rule moving one of two blues or two purples over the border** when
  the other key color has no group. Dropped: it never fired on a fixture,
  and it would turn the darker of two blues purple, or the castle's dome
  blue on a page with no blue.

## Consequences

- A group within 15° of hue of its key color's default shade keeps the
  default as its anchor, so the photos that read well before read the same.
- A teach tap moves a whole marker to another key color. Two markers the
  hue count can't tell apart can't be split by a tap; the paint brush can.
- A navy whose hue reads past 276° reads purple until one teach tap moves
  it to blue.
- Hues outside the four stretches (orange, yellow, pinks) get no anchor, so
  a yellow sun stays paper as before.
