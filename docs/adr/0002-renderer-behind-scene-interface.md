# PixiJS behind a plain scene interface; game modes never draw

The renderer receives a per-level setup (textures, outlines, sprites with
stable ids), a reused per-frame numeric transform array (id, x, y, angle), and
a list of events. Game modes emit events and never call drawing code. No
PixiJS types appear outside the renderer module.

This looks like extra indirection for one 2D renderer. It exists so a 2.5D
renderer (for example Three.js) can replace PixiJS later, and so the
simulation runs headless in tests.
