import { describe, expect, it } from "vitest";
import { PARTICLE_CAPACITY, ParticleField } from "./particles";

const alive = (field: ParticleField): number[] =>
  [...field.life.keys()].filter((i) => (field.life[i] ?? 0) > 0);

describe("ParticleField", () => {
  it("bursts a sparkle out from where a goal was collected, then clears", () => {
    const field = new ParticleField(16, 12);
    field.spawn("collect", 5, 4, "blue");
    const live = alive(field);
    expect(live.length).toBeGreaterThan(5);
    for (const i of live) expect([field.x[i], field.y[i]]).toEqual([5, 4]);
    field.step(0.2);
    const spread = live.map((i) => Math.hypot((field.x[i] ?? 0) - 5, (field.y[i] ?? 0) - 4));
    expect(Math.min(...spread)).toBeGreaterThan(0);
    field.step(1);
    expect(alive(field)).toEqual([]);
  });

  it("fades and shrinks a burst as it goes", () => {
    const field = new ParticleField(16, 12);
    field.spawn("destroyed", 5, 4, "green");
    const [first] = alive(field);
    if (first === undefined) throw new Error("no particle");
    const size = field.size[first] ?? 0;
    field.step(0.3);
    expect(field.alpha[first]).toBeLessThan(1);
    expect(field.size[first]).toBeLessThan(size);
  });

  it("rains confetti down over the page for the win", () => {
    const field = new ParticleField(16, 12);
    field.spawn("win", 8, 0, "blue");
    const all = alive(field);
    expect(all.length).toBeGreaterThan(300);
    const live = all.filter((i) => (field.y[i] ?? 0) <= 0);
    expect(live.length).toBeGreaterThan(100);
    for (const i of live) {
      expect(field.x[i]).toBeGreaterThanOrEqual(0);
      expect(field.x[i]).toBeLessThanOrEqual(16);
      expect(field.y[i]).toBeLessThanOrEqual(0);
    }
    const before = live.map((i) => field.y[i] ?? 0);
    field.step(1);
    live.forEach((i, n) => {
      expect(field.y[i]).toBeGreaterThan(before[n] ?? 0);
    });
    expect(new Set(live.map((i) => field.color[i])).size).toBeGreaterThan(4);
  });

  it("shoots confetti up from both bottom corners for the win", () => {
    const field = new ParticleField(16, 12);
    field.spawn("win", 8, 0, "blue");
    const poppers = alive(field).filter((i) => (field.y[i] ?? 0) >= 12);
    expect(poppers.filter((i) => field.x[i] === 0).length).toBeGreaterThan(50);
    expect(poppers.filter((i) => field.x[i] === 16).length).toBeGreaterThan(50);
    field.step(0.3);
    for (const i of poppers) {
      expect(field.y[i]).toBeLessThan(12);
      expect(field.x[i]).toBeGreaterThan(0);
      expect(field.x[i]).toBeLessThan(16);
    }
  });

  it("reuses the oldest particles when full", () => {
    const field = new ParticleField(16, 12);
    for (let n = 0; n < 5; n++) field.spawn("win", 8, 0, "blue");
    expect(alive(field).length).toBe(PARTICLE_CAPACITY);
  });

  it("plays the same every time", () => {
    const a = new ParticleField(16, 12);
    const b = new ParticleField(16, 12);
    a.spawn("land", 3, 3, "black");
    b.spawn("land", 3, 3, "black");
    a.step(0.1);
    b.step(0.1);
    expect([...a.x]).toEqual([...b.x]);
  });
});
