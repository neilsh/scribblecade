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

it("offers to clean up specks", () => {
  const rows = Array.from({ length: 40 }, (_row, y) =>
    Array.from({ length: 512 }, (_cell, x) =>
      x < 10 && y < 10
        ? "g"
        : x >= 100 && x < 110 && y < 10
          ? "b"
          : x >= 200 && x < 210 && y < 10
            ? "k"
            : x === 300 && y === 30
              ? "k"
              : ".",
    ).join(""),
  );
  expect(checkSlingshot(levelMapFromRows(rows)).map((p) => p.kind)).toEqual(["specks"]);
});
