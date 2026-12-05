import { findEntities } from "../level/entities";
import { EMPTY_CELL, keyColorCode, type LevelMap } from "../level/level-map";
import { PAGE_LONG_EDGE, STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";

/*
 * Herd (docs/spec.md, Herd rules table): small walkers march out of the
 * green figures and the kid draws black lines while they walk, to lead
 * them home to blue. Walkers are not Rapier bodies: each is a column of
 * cells on the level map, so dozens stay cheap and every run is the same.
 * Lengths below are shares of the page's long edge, in cells, so a level
 * plays the same at any cell count.
 */

const DT = 1 / STEPS_PER_SECOND;
/** Walkers released in all, shared out over the green figures in turn. */
export const WALKERS = 20;
/** Walkers that must get home to win. */
export const NEEDED = 15;
/** Seconds between two walkers leaving the green figures. */
const RELEASE_SECONDS = 1;
/** A walker's height. */
const WALKER_HEIGHT = 0.02;
/** Walking speed, per second. */
const WALK_SPEED = 0.07;
/** Gravity, per second squared, and the fastest a walker falls, per second. */
const GRAVITY = 1.5;
const MAX_FALL_SPEED = 0.8;
/** A walker that falls further than this before landing is lost. */
const DEADLY_FALL = 0.18;
/** How high purple sends a walker that lands on it. */
const BOUNCE_HEIGHT = 0.12;
/** Ink the kid has for one go, in cells, as a share of the long edge squared. */
const INK_SHARE = 0.015;
/** The radius of the kid's drawn line. */
const BRUSH_SHARE = 0.006;

const BLACK = keyColorCode("black");
const PURPLE = keyColorCode("purple");
const RED = keyColorCode("red");
const BLUE = keyColorCode("blue");

/** Why a walker was lost. */
type LostReason = "red" | "fall" | "bottom";

/** Something that happened during a step, for sounds and effects. (x, y) are in world units. */
export type HerdEvent =
  | { readonly type: "released"; readonly walker: number }
  | { readonly type: "home"; readonly walker: number; readonly x: number; readonly y: number }
  | {
      readonly type: "lost";
      readonly walker: number;
      readonly reason: LostReason;
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: "bounced"; readonly x: number; readonly y: number }
  /** Enough walkers got home. Nothing more moves. */
  | { readonly type: "won" }
  /** Too few walkers are left to win. Nothing more moves. */
  | { readonly type: "failed" };

type WalkerState = "waiting" | "walking" | "home" | "lost";

interface Walker {
  state: WalkerState;
  /** Column of the walker's middle, in cells. */
  x: number;
  /** The line under its feet, in cells: its body fills the rows just above. */
  y: number;
  /** Upward speed is negative, in cells per second. */
  vy: number;
  dir: 1 | -1;
  grounded: boolean;
  /** Where its feet were when it last left the ground. */
  fallFrom: number;
}

/** The headless, fixed-step Herd world. Same level and same input, same result. */
export interface HerdSimulation {
  step(): void;
  readonly tick: number;
  /** What happened during the last step. Replaced on every step. */
  readonly events: readonly HerdEvent[];
  readonly home: number;
  readonly lost: number;
  readonly released: number;
  readonly won: boolean;
  readonly failed: boolean;
  /** Ink cells left to draw with, and how many there were at the start. */
  readonly inkLeft: number;
  readonly inkTotal: number;
  /** The brush radius, in cells. */
  readonly brushRadius: number;
  /** Where walkers come out, in cells: one per green figure, at its feet. */
  readonly spawns: readonly Spawn[];
  /**
   * Draws a black line from one cell position to another, while ink lasts,
   * only on empty paper away from walkers. Returns the cell indexes drawn.
   */
  drawLine(x0: number, y0: number, x1: number, y1: number): number[];
  /** Whether a walker is out on the page (released and neither home nor lost). */
  isOut(walker: number): boolean;
  /** Writes every walker's place: id, x, y (its feet, in world units), angle. */
  writeTransforms(out: Float32Array): void;
  /** Puts everything back as drawn, ink included. */
  restart(): void;
}

/** Where a walker comes out of a green figure, in cells. */
interface Spawn {
  readonly x: number;
  readonly y: number;
  readonly dir: 1 | -1;
}

export function createHerdSimulation(map: LevelMap): HerdSimulation {
  const { width, height, cells } = map;
  const long = Math.max(width, height);
  const cellSize = PAGE_LONG_EDGE / long;
  const bodyHeight = Math.max(2, Math.round(WALKER_HEIGHT * long));
  const climb = Math.max(1, Math.floor(bodyHeight / 2));
  const walkStep = (WALK_SPEED * long) / STEPS_PER_SECOND;
  const gravity = GRAVITY * long;
  const maxFall = MAX_FALL_SPEED * long;
  const deadlyFall = DEADLY_FALL * long;
  const bounceSpeed = Math.sqrt(2 * gravity * BOUNCE_HEIGHT * long);
  const inkTotal = Math.round(INK_SHARE * long * long);
  const brushRadius = Math.max(1, Math.round(BRUSH_SHARE * long));
  const releaseEvery = Math.round(RELEASE_SECONDS * STEPS_PER_SECOND);

  const spawns: Spawn[] = findEntities(map, "green").map((entity) => {
    const middle = entity.bounds.x + entity.bounds.width / 2;
    const y = entity.bounds.y + entity.bounds.height;
    // The column nearest the middle where a walker fits, so none starts inside black.
    let x = middle;
    for (let off = 0; off <= entity.bounds.width / 2 + bodyHeight; off++) {
      const left = Math.floor(middle) - off;
      const right = Math.floor(middle) + off;
      if (fitsDrawn(left, y)) {
        x = left + 0.5;
        break;
      }
      if (fitsDrawn(right, y)) {
        x = right + 0.5;
        break;
      }
    }
    return { x, y, dir: middle < width / 2 ? 1 : -1 };
  });

  const ink = new Uint8Array(cells.length);

  /** Whether a body fits in a column on the drawing alone, before any ink. */
  function fitsDrawn(cx: number, feet: number): boolean {
    if (cx < 0 || cx >= width) return false;
    for (let row = Math.max(0, feet - bodyHeight); row < Math.min(height, feet); row++) {
      const value = cells[row * width + cx];
      if (value === BLACK || value === PURPLE) return false;
    }
    return true;
  }
  const walkers: Walker[] = [];
  let tick = 0;
  let events: HerdEvent[] = [];
  let released = 0;
  let home = 0;
  let lost = 0;
  let inkLeft = inkTotal;
  let over = false;
  let won = false;

  const reset = (): void => {
    walkers.length = 0;
    for (let i = 0; i < WALKERS; i++) {
      const spawn = spawns[i % Math.max(1, spawns.length)] ?? { x: width / 2, y: 0, dir: 1 };
      walkers.push({
        state: "waiting",
        x: spawn.x,
        y: spawn.y,
        vy: 0,
        dir: spawn.dir,
        grounded: false,
        fallFrom: spawn.y,
      });
    }
    ink.fill(0);
    released = 0;
    home = 0;
    lost = 0;
    inkLeft = inkTotal;
    over = false;
    won = false;
    events = [];
  };
  reset();

  /** The map's cell value at a cell, with drawn ink as black. Off the page is empty. */
  const at = (cx: number, cy: number): number => {
    if (cx < 0 || cx >= width || cy < 0 || cy >= height) return EMPTY_CELL;
    const index = cy * width + cx;
    return ink[index] ? BLACK : (cells[index] ?? EMPTY_CELL);
  };
  /** Black, drawn ink and purple hold a walker up; so do the page's sides and top. */
  const solid = (cx: number, cy: number): boolean => {
    if (cx < 0 || cx >= width || cy < 0) return true;
    if (cy >= height) return false;
    const value = at(cx, cy);
    return value === BLACK || value === PURPLE;
  };
  /** Whether a walker's body fits in column `cx` standing on line `feet`. */
  const fits = (cx: number, feet: number): boolean => {
    for (let row = feet - bodyHeight; row < feet; row++) if (solid(cx, row)) return false;
    return true;
  };
  /** Whether a body column touches a color. */
  const touches = (cx: number, feet: number, value: number): boolean => {
    for (let row = feet - bodyHeight; row < feet; row++) if (at(cx, row) === value) return true;
    return false;
  };

  const worldX = (walker: Walker): number => walker.x * cellSize;
  const worldY = (walker: Walker): number => walker.y * cellSize;

  const lose = (index: number, walker: Walker, reason: LostReason): void => {
    walker.state = "lost";
    lost++;
    events.push({ type: "lost", walker: index, reason, x: worldX(walker), y: worldY(walker) });
  };

  const move = (index: number, walker: Walker): void => {
    const column = Math.floor(walker.x);
    let feet = Math.round(walker.y);
    if (walker.grounded) {
      if (!solid(column, feet)) {
        walker.grounded = false;
        walker.fallFrom = walker.y;
      } else if (at(column, feet) === PURPLE) {
        walker.grounded = false;
        walker.vy = -bounceSpeed;
        walker.fallFrom = walker.y;
        events.push({ type: "bounced", x: worldX(walker), y: worldY(walker) });
      }
    }
    // Forward, on the ground or in the air: step up a little, else turn.
    const nextX = walker.x + walker.dir * walkStep;
    const nextColumn = Math.floor(nextX);
    if (nextColumn === column) walker.x = nextX;
    else {
      const rise = walker.grounded ? climb : 0;
      let stepped = false;
      for (let up = 0; up <= rise; up++) {
        if (fits(nextColumn, feet - up)) {
          walker.x = nextX;
          walker.y -= up;
          feet -= up;
          stepped = true;
          break;
        }
      }
      if (!stepped) walker.dir = walker.dir === 1 ? -1 : 1;
    }
    if (!walker.grounded) {
      walker.vy = Math.min(maxFall, walker.vy + gravity * DT);
      const target = walker.y + walker.vy * DT;
      const cx = Math.floor(walker.x);
      if (walker.vy < 0) {
        // Rising: stop under the first solid row passed, so thin lines hold.
        let blocked = false;
        const fromRow = Math.round(walker.y) - bodyHeight - 1;
        for (let row = fromRow; row >= Math.floor(target) - bodyHeight; row--) {
          if (solid(cx, row)) {
            walker.y = row + 1 + bodyHeight;
            blocked = true;
            break;
          }
        }
        if (blocked) walker.vy = 0;
        else walker.y = target;
        // A fall is measured from the highest point.
        walker.fallFrom = Math.min(walker.fallFrom, walker.y);
      } else {
        // Falling: land on the first solid line crossed.
        let landed = false;
        for (let line = Math.round(walker.y); line <= Math.floor(target); line++) {
          if (solid(cx, line)) {
            walker.y = line;
            landed = true;
            break;
          }
        }
        if (!landed) walker.y = target;
        else {
          walker.vy = 0;
          walker.grounded = true;
          if (walker.y - walker.fallFrom > deadlyFall && at(cx, walker.y) !== PURPLE) {
            lose(index, walker, "fall");
            return;
          }
        }
      }
    }
    const cx = Math.floor(walker.x);
    const footLine = Math.round(walker.y);
    if (walker.y - bodyHeight > height) lose(index, walker, "bottom");
    else if (touches(cx, footLine, RED)) lose(index, walker, "red");
    else if (touches(cx, footLine, BLUE)) {
      walker.state = "home";
      home++;
      events.push({ type: "home", walker: index, x: worldX(walker), y: worldY(walker) });
    }
  };

  return {
    step() {
      tick++;
      events = [];
      if (over) return;
      if (spawns.length > 0 && released < WALKERS && (tick - 1) % releaseEvery === 0) {
        const walker = walkers[released];
        if (walker) {
          walker.state = "walking";
          events.push({ type: "released", walker: released });
          released++;
        }
      }
      walkers.forEach((walker, index) => {
        if (walker.state === "walking") move(index, walker);
      });
      if (home >= NEEDED) {
        over = true;
        won = true;
        events.push({ type: "won" });
      } else if (WALKERS - lost < NEEDED) {
        over = true;
        events.push({ type: "failed" });
      }
    },
    get tick() {
      return tick;
    },
    get events() {
      return events;
    },
    get home() {
      return home;
    },
    get lost() {
      return lost;
    },
    get released() {
      return released;
    },
    get won() {
      return won;
    },
    get failed() {
      return over && !won;
    },
    get inkLeft() {
      return inkLeft;
    },
    inkTotal,
    brushRadius,
    spawns,
    drawLine(x0, y0, x1, y1) {
      const drawn: number[] = [];
      if (over) return drawn;
      const length = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(length / Math.max(1, brushRadius / 2)));
      const r2 = brushRadius * brushRadius;
      for (let s = 0; s <= steps && inkLeft > 0; s++) {
        const px = x0 + ((x1 - x0) * s) / steps;
        const py = y0 + ((y1 - y0) * s) / steps;
        for (let dy = -brushRadius; dy <= brushRadius; dy++) {
          for (let dx = -brushRadius; dx <= brushRadius; dx++) {
            if (dx * dx + dy * dy > r2 || inkLeft <= 0) continue;
            const cx = Math.floor(px) + dx;
            const cy = Math.floor(py) + dy;
            if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;
            const index = cy * width + cx;
            if (ink[index] || cells[index] !== EMPTY_CELL || inWalker(cx, cy)) continue;
            ink[index] = 1;
            inkLeft--;
            drawn.push(index);
          }
        }
      }
      return drawn;
    },
    isOut(walker) {
      return walkers[walker]?.state === "walking";
    },
    writeTransforms(out) {
      walkers.forEach((walker, index) => {
        const base = index * TRANSFORM_STRIDE;
        out[base] = index;
        out[base + 1] = worldX(walker);
        out[base + 2] = worldY(walker);
        out[base + 3] = 0;
      });
    },
    restart: reset,
  };

  /** Whether a walker out on the page stands in this cell, so ink never traps one. */
  function inWalker(cx: number, cy: number): boolean {
    const near = (x: number, feet: number): boolean =>
      Math.abs(Math.floor(x) - cx) <= 1 &&
      cy >= Math.round(feet) - bodyHeight &&
      cy < Math.round(feet);
    // Doors too, so a walker never comes out inside ink.
    if (spawns.some((spawn) => near(spawn.x, spawn.y))) return true;
    return walkers.some(
      (walker) =>
        walker.state === "walking" &&
        Math.abs(Math.floor(walker.x) - cx) <= 1 &&
        cy >= Math.round(walker.y) - bodyHeight &&
        cy < Math.round(walker.y),
    );
  }
}

/** A walker's size in world units for a level map, for drawing it. */
export function walkerSize(map: LevelMap): { readonly width: number; readonly height: number } {
  const long = Math.max(map.width, map.height);
  const cellSize = PAGE_LONG_EDGE / long;
  const cells = Math.max(2, Math.round(WALKER_HEIGHT * long));
  return { width: cells * 0.6 * cellSize, height: cells * cellSize };
}
