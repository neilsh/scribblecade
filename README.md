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

## Play it

The latest `main` build is live at
<https://neilsh.github.io/scribblecade/>. The latest push to `main` deploys there
once CI passes.

## Status

Early setup. See [docs/spec.md](docs/spec.md) for the plan and the GitHub
issues for what is being built next.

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

[MIT](LICENSE)
