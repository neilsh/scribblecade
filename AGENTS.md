# AGENTS.md

Instructions for coding agents working in this repo. `CLAUDE.md` only points
here; keep all agent guidance in this file.

## What this is

Scribblecade turns a photo of a kid's marker drawing into a playable browser
game. Read [`docs/spec.md`](docs/spec.md) before starting work: it holds the
goal, color rules, level format, architecture, and roadmap. Use the words in
[`GLOSSARY.md`](GLOSSARY.md).

## Commands

- `npm run dev`: local dev server
- `npm run check`: typecheck, lint, format check, unused-code check, and
  tests (run before pushing; CI also runs shellcheck, coverage, the build,
  `scripts/check-site.sh` and the browser tests, then deploys `main` to
  GitHub Pages)
- `npm test`: tests only; `npx vitest run <path>` for one file
- `npm run test:coverage`: tests with a coverage report in `coverage/`
- `npm run test:e2e`: browser tests of every screen at phone, tablet and
  desktop sizes (Playwright; starts its own dev server). Run them when you
  change a screen's layout or CSS. First time: `npx playwright install
  chromium`; where that can't download, set `CHROMIUM_PATH` to an installed
  Chromium (in Claude cloud sessions,
  `/opt/pw-browsers/chromium-*/chrome-linux64/chrome`)
- `npm run format`: format everything with oxfmt
- `npm run lint:fix`: apply oxlint's automatic fixes

Tooling: TypeScript 7 (`npm run typecheck` checks browser code in `src/`
without Node types via `tsconfig.app.json`, and tests plus config with Node
types via `tsconfig.node.json`), oxlint with
type-aware rules (`.oxlintrc.json`), oxfmt (`.oxfmtrc.json`), knip for unused
files, exports and dependencies (`knip.json`), Vitest. A husky pre-commit hook
formats and lints staged files.

Node 26 or newer (see `.nvmrc`).

## Rules

- Keep `docs/spec.md` true. If your change alters a rule, format, or step in
  the spec, update the spec in the same pull request.
- Vision code is pure functions over typed arrays, with no DOM access, so it
  runs in a Web Worker and in Vitest under Node.
- No PixiJS types outside the renderer module (`src/renderer/`); oxlint
  blocks PixiJS imports elsewhere. Game modes emit events and never draw.
- The level map stores key colors, never roles. Game modes assign roles.
- Simulation is fixed-step and deterministic given its inputs. Test it with
  scripted inputs on small synthetic levels.
- The target user is an 8-year-old on a tablet. Prefer short words, large
  touch targets, and friendly fallbacks over error messages.
- Test photos live in `fixtures/` and are already sanitized. Never commit a
  full-resolution original, a photo with EXIF/GPS data, or printed sheet text.
  Photos and screenshots of drawings are CC BY 4.0, not the code license.
- TypeScript is strict, including `noUncheckedIndexedAccess` and
  `erasableSyntaxOnly` (no enums, namespaces or parameter properties). Don't
  loosen compiler or lint settings to make code pass; if a rule is wrong for
  a line, disable it on that line with a reason.

## Agent skills

This repo uses [Matt Pocock's skills](https://github.com/mattpocock/skills)
(MIT), vendored into `.claude/skills/` so they load in every Claude Code
session, cloud sessions included. Don't edit them there; update them with
`scripts/sync-mattpocock-skills.sh`. Don't also install the
`mattpocock-skills` plugin, or each skill will show up twice.

### Issue tracker

Issues and specs live in GitHub Issues for `neilsh/scribblecade`. See
`docs/agents/issue-tracker.md`.

### Triage labels

Default labels: `needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See
`docs/agents/domain.md`.
