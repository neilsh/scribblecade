import { expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { checkSlingshot } from "./check";

it("asks for something green to throw, then a blue target", () => {
  expect(checkSlingshot(levelMapFromRows(["...."])).map((p) => p.kind)).toEqual([
    "no-hero",
    "no-goal",
  ]);
  expect(checkSlingshot(levelMapFromRows(["g.r."])).map((p) => p.kind)).toEqual(["no-goal"]);
  expect(checkSlingshot(levelMapFromRows(["g.b."]))).toEqual([]);
});
