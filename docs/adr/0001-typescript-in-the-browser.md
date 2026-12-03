# TypeScript in the browser, with Rapier for physics in every mode

Everything runs client-side in TypeScript; there is no server. Physics in
every game mode uses Rapier from npm (Rust compiled to wasm), so one engine
covers the platformer, slingshot, and pinball.

## Considered Options

- **All-Rust (wasm) app.** Faster image work, but slower iteration and a
  harder codebase for a small hobby project. Rejected; hot vision code can
  still move to Rust/wasm behind the vision phase interface (see
  [0004](0004-vision-phases-at-user-checkpoints.md)).
- **Phaser.** Bundles its own renderer and physics, which ties game modes to
  one engine. Rejected in favour of separate renderer and physics layers (see
  [0002](0002-renderer-behind-scene-interface.md)).
