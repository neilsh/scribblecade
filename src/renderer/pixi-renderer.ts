import { Application, Container, Graphics } from "pixi.js";
import { INK_COLORS as INK } from "../scene/palette";
import type { Renderer, SceneSetup } from "../scene/scene";
import { TRANSFORM_STRIDE } from "../scene/scene";
import { PARTICLE_CAPACITY, ParticleField } from "./particles";

/** Longest frame the effects move on by, so a stall doesn't make them jump. */
const MAX_EFFECT_STEP = 0.1;

const PAPER = 0xfffdf7;
const TABLE = 0xd8d2c4;

/**
 * Draws a scene with PixiJS into `host`, fitting the whole page on screen
 * with the space around it shown as a table. Nothing PixiJS leaves this
 * module (docs/adr/0002).
 */
export async function createPixiRenderer(host: HTMLElement, scene: SceneSetup): Promise<Renderer> {
  const app = new Application();
  await app.init({
    resizeTo: host,
    background: TABLE,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio,
    // The game loop calls render() after each simulation update.
    autoStart: false,
  });
  host.append(app.canvas);
  // `resizeTo` only follows the window; the host also changes size when the
  // touch buttons appear beside it.
  const resized = new ResizeObserver(() => {
    app.resize();
  });
  resized.observe(host);

  const page = new Container();
  app.stage.addChild(page);

  const still = new Graphics().rect(0, 0, scene.width, scene.height).fill(PAPER);
  for (const rect of scene.rects) {
    still.rect(rect.x, rect.y, rect.width, rect.height).fill(INK[rect.color]);
  }
  page.addChild(still);

  const sprites: Graphics[] = [];
  for (const sprite of scene.sprites) {
    const shape = new Graphics();
    for (const rect of sprite.rects) shape.rect(rect.x, rect.y, rect.width, rect.height);
    shape.fill(INK[sprite.color]).position.set(sprite.x, sprite.y);
    sprites[sprite.id] = shape;
    page.addChild(shape);
  }

  // Effects draw over everything, from a fixed pool of small squares.
  const particles = new ParticleField(scene.width, scene.height);
  const dots: Graphics[] = [];
  for (let i = 0; i < PARTICLE_CAPACITY; i++) {
    const dot = new Graphics().rect(-0.5, -0.5, 1, 1).fill(0xffffff);
    dot.visible = false;
    dots.push(dot);
    page.addChild(dot);
  }
  let lastFrame: number | undefined;
  const drawParticles = (): void => {
    const now = performance.now();
    particles.step(Math.min(MAX_EFFECT_STEP, (now - (lastFrame ?? now)) / 1000));
    lastFrame = now;
    for (let i = 0; i < dots.length; i++) {
      const dot = dots[i];
      if (!dot) continue;
      const alive = (particles.life[i] ?? 0) > 0;
      dot.visible = alive;
      if (!alive) continue;
      dot.position.set(particles.x[i] ?? 0, particles.y[i] ?? 0);
      dot.rotation = particles.angle[i] ?? 0;
      dot.scale.set(particles.size[i] ?? 0);
      dot.alpha = particles.alpha[i] ?? 0;
      dot.tint = particles.color[i] ?? 0xffffff;
    }
  };

  const fitPage = (): void => {
    const { width, height } = app.screen;
    const scale = Math.min(width / scene.width, height / scene.height);
    page.scale.set(scale);
    page.position.set((width - scene.width * scale) / 2, (height - scene.height * scale) / 2);
  };

  return {
    render(transforms) {
      for (let i = 0; i + TRANSFORM_STRIDE <= transforms.length; i += TRANSFORM_STRIDE) {
        const sprite = sprites[transforms[i] ?? -1];
        if (!sprite) continue;
        sprite.position.set(transforms[i + 1] ?? 0, transforms[i + 2] ?? 0);
        sprite.rotation = transforms[i + 3] ?? 0;
      }
      drawParticles();
      fitPage();
      app.render();
    },
    effect(effect, x, y, color) {
      particles.spawn(effect, x, y, color);
    },
    setVisible(id, visible) {
      const sprite = sprites[id];
      if (sprite) sprite.visible = visible;
    },
    destroy() {
      resized.disconnect();
      app.destroy(true, { children: true });
    },
  };
}
