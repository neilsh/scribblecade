# Fixtures

Sample photos of real kids' drawings, used for vision tests. Each drawing was
photographed twice, with and without flash.

| File                     | Game mode  |
| ------------------------ | ---------- |
| `platformer-triangles-*` | Platformer |
| `platformer-fire-boat-*` | Platformer |
| `maze-*`                 | Maze       |
| `slingshot-castle-*`     | Slingshot  |
| `shadow-*`               | Platformer |

`shadow-*` is plain paper; the no-flash shot has a phone's soft shadow
across the top middle.

All are 2048 px wide, with EXIF and GPS data stripped and the printed sheet
text and corner icons painted out. Full-resolution originals stay in the
gitignored `fixtures/originals/` folder on a contributor's machine.

## License

These photos are licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), not the code's
MIT OR Apache-2.0. Credit them to Scribblecade
(<https://github.com/neilsh/scribblecade>), link the license, and say if you
changed them. New photos in `fixtures/`, including `fixtures/holdout/`, are
under the same license.

## Tuning and holdout

Photos here are tuning fixtures. Holdout photos (never tuned on) will live in
`fixtures/holdout/`.
