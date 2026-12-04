# Contributing

Scribblecade is a small hobby project. Bug reports and ideas are welcome as
GitHub issues. For anything bigger than a small fix, open an issue before a
pull request so we can agree on the approach.

## Getting started

- Read [docs/spec.md](docs/spec.md) for the goal, color rules, and
  architecture, and use the words in [GLOSSARY.md](GLOSSARY.md).
- Set up and run the app as described under Development in the
  [README](README.md#development).
- Run `npm run check` before you push. CI runs it too.
- Coding agents follow [AGENTS.md](AGENTS.md); its rules apply to people too.

## Test photos

Photos in `fixtures/` must be sanitized: never commit a full-resolution
original, a photo with EXIF or GPS data, or printed sheet text. See
[fixtures/README.md](fixtures/README.md). Photos and screenshots of
drawings are licensed under CC BY 4.0, not the code license, so only add
drawings you have the right to share that way.

## License

Unless you explicitly state otherwise, any contribution intentionally
submitted for inclusion in the work by you, as defined in the Apache-2.0
license, shall be dual licensed under the MIT and Apache-2.0 licenses, as
described in the [README](README.md#license), without any additional terms or
conditions. Photos and screenshots of drawings are licensed under CC BY 4.0
instead, as described above.
