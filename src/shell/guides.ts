import type { KeyColor } from "../level/level-map";

/** One marker stroke in a guide's picture: an SVG path, drawn in a key color. */
interface GuideStroke {
  readonly color: KeyColor;
  /** SVG path data in the picture's 400 by 260 box. */
  readonly d: string;
  /** Filled in, like a scribbled shape, instead of only outlined. */
  readonly fill?: boolean;
}

/**
 * A "How to draw" page for one game (docs/spec.md, How to draw): a sample
 * drawing and what each color does there, in a kid's words.
 */
export interface Guide {
  /** The game's name, as the editor's game button says it. */
  readonly name: string;
  /** One line on how the game plays. */
  readonly goal: string;
  /** What each color does in this game: short, for a kid reading alone. */
  readonly colors: Readonly<Record<KeyColor, string>>;
  readonly picture: readonly GuideStroke[];
}

/** The picture's size, in SVG units. */
export const GUIDE_BOX = { width: 400, height: 260 } as const;

// Pieces the pictures share.
const stickFigure = (x: number, y: number): string =>
  `M${x} ${y} m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M${x} ${y + 9} v22 M${x - 12} ${y + 17} h24 M${x} ${y + 31} l-10 16 M${x} ${y + 31} l10 16`;
const dot = (x: number, y: number, r: number): string =>
  `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
const star = (x: number, y: number): string =>
  `M${x} ${y - 16} L${x + 5} ${y - 5} L${x + 16} ${y - 4} L${x + 8} ${y + 4} L${x + 10} ${y + 16} L${x} ${y + 10} L${x - 10} ${y + 16} L${x - 8} ${y + 4} L${x - 16} ${y - 4} L${x - 5} ${y - 5} Z`;
const box = (x: number, y: number, w: number, h: number): string =>
  `M${x} ${y} h${w} v${h} h${-w} Z`;
const flames = (x: number, y: number, n: number): string =>
  Array.from({ length: n }, (_, i) => `M${x + i * 20} ${y} q5 -22 10 -8 q5 -18 10 8`).join(" ");

/** Every game's guide, in the order the editor's game button steps through them. */
export const GUIDES: readonly Guide[] = [
  {
    name: "Jump",
    goal: "Run and jump to grab every blue thing!",
    colors: {
      black: "Floors and walls to stand on.",
      green: "You! Draw a stick person.",
      blue: "Treats to grab. Get them all to win.",
      red: "Lava! Don't touch it.",
      purple: "Boxes you can push.",
    },
    picture: [
      { color: "black", d: "M20 200 H150 M200 150 H300 M320 100 H385 M20 60 V200" },
      { color: "green", d: stickFigure(60, 145) },
      { color: "red", d: flames(155, 240, 2), fill: true },
      { color: "red", d: "M150 245 H200" },
      { color: "purple", d: box(225, 118, 32, 32), fill: true },
      { color: "blue", d: star(355, 75), fill: true },
    ],
  },
  {
    name: "Maze",
    goal: "Steer your dot to the blue end.",
    colors: {
      black: "Maze walls.",
      green: "Your dot. You steer it.",
      blue: "The end. Reach it to win.",
      red: "Touch it and you go back.",
      purple: "Blocks you can push.",
    },
    picture: [
      {
        color: "black",
        d: "M20 20 H380 V240 H20 Z M100 20 V170 M180 90 V240 M260 20 V170 M180 90 H230",
      },
      { color: "red", d: "M108 30 V160 M188 100 V230" },
      { color: "green", d: dot(55, 205, 12), fill: true },
      { color: "purple", d: box(205, 185, 30, 30), fill: true },
      {
        color: "blue",
        d: "M300 60 q-14 0 -14 14 q0 14 14 14 M286 74 h14 M310 88 v-28 l14 28 v-28 M332 60 v28 q20 0 20 -14 q0 -14 -20 -14",
      },
    ],
  },
  {
    name: "Roll",
    goal: "Tilt or steer your ball to the blue spot.",
    colors: {
      black: "Walls the ball rolls against.",
      green: "Your ball.",
      blue: "The goal. Roll onto it to win.",
      red: "Holes! Touch them and you go back.",
      purple: "Blocks you can bump.",
    },
    picture: [
      { color: "black", d: "M20 20 H380 V240 H20 Z M120 20 V150 M240 110 V240 M300 80 H380" },
      { color: "green", d: dot(60, 60, 16), fill: true },
      { color: "red", d: dot(180, 70, 18), fill: true },
      { color: "red", d: dot(300, 190, 16), fill: true },
      { color: "purple", d: box(150, 180, 40, 30), fill: true },
      { color: "blue", d: dot(340, 40, 18), fill: true },
    ],
  },
  {
    name: "Throw",
    goal: "Pull back, let go, and knock down every blue thing!",
    colors: {
      black: "The ground. Things bounce off it.",
      green: "Things to throw, one at a time.",
      blue: "Targets. Hit them all to win.",
      red: "Fire! A throw that hits it is gone.",
      purple: "A tower that falls when hit.",
    },
    picture: [
      { color: "black", d: "M10 230 H390" },
      {
        color: "green",
        d: `${dot(45, 210, 16)} ${dot(45, 175, 16)} ${dot(45, 140, 16)}`,
        fill: true,
      },
      {
        color: "purple",
        d: `${box(250, 150, 14, 80)} ${box(330, 150, 14, 80)} ${box(240, 132, 114, 18)}`,
        fill: true,
      },
      { color: "blue", d: `${dot(297, 205, 18)} ${dot(297, 110, 16)}`, fill: true },
      { color: "red", d: flames(150, 228, 2), fill: true },
    ],
  },
  {
    name: "Pinball",
    goal: "Pull back to launch. Hit every blue bumper!",
    colors: {
      black: "Walls the ball bounces off.",
      green: "The ball.",
      blue: "Bumpers. Hit them all to win.",
      red: "Danger! The ball goes back to the start.",
      purple: "Flippers. Draw them low, left and right.",
    },
    picture: [
      { color: "black", d: "M40 250 V30 Q200 -10 360 30 V250 M40 190 L130 225 M360 190 L270 225" },
      {
        color: "purple",
        d: "M135 222 L185 238 L183 246 L132 232 Z M265 222 L215 238 L217 246 L268 232 Z",
        fill: true,
      },
      { color: "green", d: dot(200, 175, 11), fill: true },
      {
        color: "blue",
        d: `${dot(150, 110, 18)} ${dot(250, 110, 18)} ${dot(200, 60, 16)}`,
        fill: true,
      },
      { color: "red", d: "M40 120 L62 132 L40 144 Z M360 120 L338 132 L360 144 Z", fill: true },
    ],
  },
  {
    name: "Golf",
    goal: "Pull back to putt the ball into the blue hole.",
    colors: {
      black: "Walls the ball bounces off.",
      green: "The ball. Draw one big dot.",
      blue: "The hole.",
      red: "Water! The ball goes back.",
      purple: "Blocks the ball can push.",
    },
    picture: [
      { color: "black", d: "M20 20 H380 V240 H20 Z M200 20 V140" },
      { color: "green", d: dot(70, 190, 14), fill: true },
      { color: "red", d: "M130 230 q30 -60 70 -30 q40 30 60 0 q10 -20 -10 -30", fill: true },
      { color: "purple", d: box(250, 70, 36, 36), fill: true },
      { color: "blue", d: dot(330, 60, 16), fill: true },
    ],
  },
  {
    name: "Herd",
    goal: "Walkers come out of green. Draw lines to lead them home!",
    colors: {
      black: "Ground. You can draw more while they walk.",
      green: "A door the walkers come out of.",
      blue: "Home. Get 15 walkers there to win.",
      red: "Danger! Walkers that touch it are lost.",
      purple: "Trampolines that bounce walkers up.",
    },
    picture: [
      { color: "black", d: "M10 100 H170 M120 240 H390 M10 20 V100" },
      { color: "green", d: "M30 100 V60 Q45 40 60 60 V100" },
      { color: "purple", d: box(150, 225, 50, 14), fill: true },
      { color: "red", d: flames(240, 238, 2), fill: true },
      { color: "blue", d: "M320 240 V190 L345 168 L370 190 V240" },
    ],
  },
];
