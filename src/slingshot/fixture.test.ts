import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { expect, it } from "vitest";
import { keyColorCode } from "../level/level-map";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { findPageCorners } from "../vision/find-page";
import { flattenPage } from "../vision/flatten";
import { readLevelMap } from "../vision/read-level";
import { compileSlingshot } from "./compile";
import { createSlingshotSimulation, MAX_PULL } from "./simulation";

it(
  "knocks targets out of the castle drawing, once its blocks are painted purple",
  // Reading the photo and the physics take seconds on CI, under coverage.
  { timeout: 30_000 },
  async () => {
    const file = readFileSync(
      new URL("../../fixtures/slingshot-castle-flash.jpg", import.meta.url),
    );
    const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
    const photo = {
      width: decoded.width,
      height: decoded.height,
      data: new Uint8ClampedArray(decoded.data),
    };
    const corners = findPageCorners(photo);
    if (!corners) throw new Error("No page in the photo");
    const map = readLevelMap(flattenPage(photo, corners));
    // The castle's red-violet blocks read as black, so they would be fixed
    // terrain around the targets. Paint them purple, as the kid would in the
    // editor: the black inside the castle's box, above the ground line.
    const cells = new Uint8Array(map.cells);
    for (let y = 140; y < 378; y++) {
      for (let x = 296; x < 470; x++) {
        const index = y * map.width + x;
        if (cells[index] === keyColorCode("black")) cells[index] = keyColorCode("purple");
      }
    }
    const level = compileSlingshot({ ...map, cells });
    expect(level.shots.length).toBeGreaterThanOrEqual(4);
    expect(level.targets).toHaveLength(4);

    const sim = await createSlingshotSimulation(level);
    // A soft throw, a little downwards, rolls into the castle's base.
    const angle = -0.2;
    const pull = { x: -Math.cos(angle) * MAX_PULL * 0.4, y: Math.sin(angle) * MAX_PULL * 0.4 };
    sim.step(pull);
    for (let tick = 0; tick < 8 * STEPS_PER_SECOND && !sim.ready; tick++) sim.step();
    expect(sim.targetsLeft).toBeLessThanOrEqual(2);
    sim.free();
  },
);
