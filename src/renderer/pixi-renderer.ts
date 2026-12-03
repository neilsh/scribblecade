import { Application, Container, Graphics } from "pixi.js";
import type { KeyColor } from "../level/level-map";
import type { Renderer, SceneSetup } from "../scene/scene";
import { TRANSFORM_STRIDE } from "../scene/scene";

const PAPER = 0xfffdf7;
const TABLE = 0xd8d2c4;

/** Marker colors, until sprites use the photo's own pixels. */
const INK: Readonly<Record<KeyColor, number>> = {
  black: 0x26231f,
  green: 0x2f9e4a,
  blue: 0x2f6fd6,
  red: 0xd93d3d,
  purple: 0x8b4fc6,
};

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
      fitPage();
      app.render();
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
