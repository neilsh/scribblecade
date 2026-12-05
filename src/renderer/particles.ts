import type { KeyColor } from "../level/level-map";
import { INK_COLORS } from "../scene/palette";
import type { Effect } from "../scene/scene";

/** Most particles alive at once; a new burst reuses the oldest. */
export const PARTICLE_CAPACITY = 512;

const GOLD = 0xffd23f;
const DUST = 0xb8b0a0;
const SMOKE = 0x9a948a;
const CONFETTI = [...Object.values(INK_COLORS), GOLD];
/** How many win confetti pieces rain from above the page. */
const RAIN = 160;
/** How many pop up from the bottom corners, split between them. */
const POPPERS = 180;
/** Upward speed of popper confetti, in page long edges per second. */
const POP_SPEED = 0.9;

/**
 * How each effect looks. Lengths are fractions of the page's long edge,
 * speeds per second; `gravity` pulls down (negative floats up).
 */
const LOOKS: Readonly<
  Record<
    Effect,
    {
      readonly count: number;
      readonly speed: number;
      readonly life: number;
      readonly size: number;
      readonly gravity: number;
    }
  >
> = {
  collect: { count: 16, speed: 0.25, life: 0.55, size: 0.012, gravity: 0 },
  destroyed: { count: 14, speed: 0.12, life: 0.7, size: 0.018, gravity: -0.08 },
  land: { count: 6, speed: 0.1, life: 0.3, size: 0.008, gravity: 0 },
  // The first RAIN pieces fall from above; the rest shoot up from the two
  // bottom corners like party poppers.
  win: { count: RAIN + POPPERS, speed: 0.25, life: 3.2, size: 0.014, gravity: 0.12 },
};

/**
 * Particles for effects, kept in typed arrays so nothing is allocated while
 * playing. The renderer draws each live particle as a small square at
 * (x, y), turned by `angle`, `size` across, in `color`, with `alpha`. Its
 * own random numbers keep it repeatable in tests.
 */
export class ParticleField {
  readonly x = new Float32Array(PARTICLE_CAPACITY);
  readonly y = new Float32Array(PARTICLE_CAPACITY);
  readonly angle = new Float32Array(PARTICLE_CAPACITY);
  readonly size = new Float32Array(PARTICLE_CAPACITY);
  readonly alpha = new Float32Array(PARTICLE_CAPACITY);
  readonly color = new Uint32Array(PARTICLE_CAPACITY);
  /** Seconds left to live; 0 means free. */
  readonly life = new Float32Array(PARTICLE_CAPACITY);

  private readonly vx = new Float32Array(PARTICLE_CAPACITY);
  private readonly vy = new Float32Array(PARTICLE_CAPACITY);
  private readonly spin = new Float32Array(PARTICLE_CAPACITY);
  private readonly fullLife = new Float32Array(PARTICLE_CAPACITY);
  private readonly fullSize = new Float32Array(PARTICLE_CAPACITY);
  private readonly gravity = new Float32Array(PARTICLE_CAPACITY);
  private readonly shrinks = new Uint8Array(PARTICLE_CAPACITY);
  private next = 0;
  private seed = 1;

  private readonly width: number;
  private readonly height: number;

  /** `width` and `height` are the page's, in world units. */
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  /** Starts `effect` at (x, y), in the colors of `ink`. */
  spawn(effect: Effect, x: number, y: number, ink: KeyColor): void {
    const look = LOOKS[effect];
    const page = Math.max(this.width, this.height);
    for (let n = 0; n < look.count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % PARTICLE_CAPACITY;
      const direction = this.random() * 2 * Math.PI;
      const speed = look.speed * page * (0.4 + 0.6 * this.random());
      this.life[i] = look.life * (0.7 + 0.3 * this.random());
      this.fullLife[i] = this.life[i] ?? 0;
      this.fullSize[i] = look.size * page * (0.6 + 0.4 * this.random());
      this.gravity[i] = look.gravity * page;
      this.angle[i] = this.random() * Math.PI;
      this.spin[i] = 0;
      this.shrinks[i] = 1;
      switch (effect) {
        case "collect":
          this.place(i, x, y, Math.cos(direction) * speed, Math.sin(direction) * speed);
          this.color[i] = n % 2 === 0 ? INK_COLORS[ink] : GOLD;
          break;
        case "destroyed":
          this.place(i, x, y, Math.cos(direction) * speed, Math.sin(direction) * speed);
          this.color[i] = n % 3 === 0 ? SMOKE : INK_COLORS[ink];
          break;
        case "land": {
          // Dust kicked out sideways along the ground.
          const side = n % 2 === 0 ? -1 : 1;
          this.place(i, x, y, side * speed, -0.3 * speed * this.random());
          this.color[i] = DUST;
          break;
        }
        case "win":
          this.color[i] = CONFETTI[n % CONFETTI.length] ?? GOLD;
          this.spin[i] = (this.random() - 0.5) * 12;
          this.shrinks[i] = 0;
          if (n >= RAIN) {
            // Random colors, since alternating corners would split the palette.
            this.color[i] = CONFETTI[Math.floor(this.random() * CONFETTI.length)] ?? GOLD;
            // A popper at a bottom corner, aimed up and in toward the middle.
            const left = n % 2 === 0;
            const pop = POP_SPEED * page * (0.6 + 0.4 * this.random());
            const tilt = 0.15 + 0.45 * this.random();
            this.place(
              i,
              left ? 0 : this.width,
              this.height,
              (left ? 1 : -1) * Math.sin(tilt) * pop,
              -Math.cos(tilt) * pop,
            );
            this.gravity[i] = look.gravity * 6 * page;
            break;
          }
          // Confetti from above the whole page, drifting and tumbling.
          this.place(
            i,
            this.random() * this.width,
            -this.random() * 0.4 * this.height,
            (this.random() - 0.5) * 0.4 * speed,
            0.3 * speed,
          );
          break;
      }
      this.update(i, 0);
    }
  }

  /** Moves every live particle on by `seconds`. */
  step(seconds: number): void {
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      if ((this.life[i] ?? 0) > 0) this.update(i, seconds);
    }
  }

  private place(i: number, x: number, y: number, vx: number, vy: number): void {
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
  }

  private update(i: number, seconds: number): void {
    const life = Math.max(0, (this.life[i] ?? 0) - seconds);
    this.life[i] = life;
    this.vy[i] = (this.vy[i] ?? 0) + (this.gravity[i] ?? 0) * seconds;
    this.x[i] = (this.x[i] ?? 0) + (this.vx[i] ?? 0) * seconds;
    this.y[i] = (this.y[i] ?? 0) + (this.vy[i] ?? 0) * seconds;
    this.angle[i] = (this.angle[i] ?? 0) + (this.spin[i] ?? 0) * seconds;
    const full = this.fullLife[i] ?? 0;
    const left = full > 0 ? life / full : 0;
    // Bursts shrink and fade as they go; confetti only fades at the end.
    const shown = this.shrinks[i] === 1 ? left : Math.min(1, left * 4);
    this.alpha[i] = shown;
    this.size[i] = (this.fullSize[i] ?? 0) * (this.shrinks[i] === 1 ? 0.3 + 0.7 * left : 1);
  }

  /** A number from 0 to 1 (a small linear congruential generator). */
  private random(): number {
    this.seed = (Math.imul(this.seed, 1_664_525) + 1_013_904_223) >>> 0;
    return this.seed / 2 ** 32;
  }
}
