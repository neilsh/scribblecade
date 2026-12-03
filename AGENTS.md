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
- `npm run check`: typecheck, lint, format check, and tests (run before
  pushing)
- `npm test`: tests only; `npx vitest run <path>` for one file
- `npm run format`: apply Prettier

Node 22.12 or newer (see `.nvmrc`).

## Rules

- Keep `docs/spec.md` true. If your change alters a rule, format, or step in
  the spec, update the spec in the same pull request.
- Vision code is pure functions over typed arrays, with no DOM access, so it
  runs in a Web Worker and in Vitest under Node.
- No PixiJS types outside the renderer module. Game modes emit events and
  never draw.
- The level map stores key colors, never roles. Game modes assign roles.
- Simulation is fixed-step and deterministic given its inputs. Test it with
  scripted inputs on small synthetic levels.
- The target user is an 8-year-old on a tablet. Prefer short words, large
  touch targets, and friendly fallbacks over error messages.
- Test photos live in `fixtures/` and are already sanitized. Never commit a
  full-resolution original, a photo with EXIF/GPS data, or printed sheet text.
- TypeScript is strict, including `noUncheckedIndexedAccess`. Don't loosen
  compiler or lint settings to make code pass.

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
