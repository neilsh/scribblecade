# Scribblecade

Kids draw a game level on paper with colored markers, take a photo in a
phone, tablet, or desktop browser, fix anything the camera misread, and play
it. Everything runs in the browser; levels stay on the device.

The first game mode is a platformer. In it, each marker color has a job:

| Color  | Platformer meaning                  |
| ------ | ----------------------------------- |
| Black  | Walls and floors that never move    |
| Green  | The hero (every green piece is one) |
| Blue   | Goals: collect them all to win      |
| Red    | Hazards                             |
| Purple | Objects the hero can push           |

It works on plain white paper and on printed sheets with a black frame, and
uses the same five marker colors as Pixicade-style activity sheets.
Scribblecade is not affiliated with Pixicade.

| Fix any wrong colors                                          | Then play                                         |
| ------------------------------------------------------------- | ------------------------------------------------- |
| ![The edit screen with a kid's drawing](docs/images/edit.png) | ![Playing the same drawing](docs/images/play.png) |

## Play it

The latest `main` build is live at
<https://neilsh.github.io/scribblecade/>. The latest push to `main` deploys there
once CI passes.

## Status

Early and changing fast. The platformer plays from a photo; the other game
modes are planned. See [docs/spec.md](docs/spec.md) for the plan and the
GitHub issues for what is being built next.

To report a bug or suggest an idea, open an issue. See
[CONTRIBUTING.md](CONTRIBUTING.md) before sending a pull request, and
[SECURITY.md](SECURITY.md) to report a security problem.

## Development

Requires Node 22.12 or newer.

```sh
npm install
npm run dev                  # local dev server
npm run check                # typecheck, lint, format, unused code, tests
npm run build                # production build in dist/
scripts/check-site.sh <url>  # check a build served under a subpath loads its assets
```

## License

The code is licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE) or
  <https://www.apache.org/licenses/LICENSE-2.0>)
- MIT license ([LICENSE-MIT](LICENSE-MIT) or
  <https://opensource.org/licenses/MIT>)

at your option.

The photos of kids' drawings in `fixtures/` and the screenshots in
`docs/images/` are licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) instead. Credit
them to Scribblecade (<https://github.com/neilsh/scribblecade>), link the
license, and say if you changed them.

Third-party content keeps its own license. The agent skills vendored in
`.claude/skills/` are Matt Pocock's, under the MIT license in
[`.claude/skills/MATTPOCOCK-SKILLS-LICENSE`](.claude/skills/MATTPOCOCK-SKILLS-LICENSE).
The build writes the licenses of bundled dependencies to
`third-party-licenses.md`, next to `index.html` on the live site.

### Contribution

Unless you explicitly state otherwise, any contribution intentionally
submitted for inclusion in the work by you, as defined in the Apache-2.0
license, shall be dual licensed as above, without any additional terms or
conditions. Photos and screenshots of drawings are licensed under CC BY 4.0
instead, as described above.
