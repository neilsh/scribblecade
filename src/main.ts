import { createKeyboardInput } from "./input/keyboard";
import { HAND_MADE_LEVEL } from "./levels/hand-made";
import { createFixedStepper } from "./loop/fixed-step";
import { compilePlatformer } from "./platformer/compile";
import { platformerScene } from "./platformer/scene";
import { createPlatformerSimulation } from "./platformer/simulation";
import { STEPS_PER_SECOND } from "./platformer/tuning";
import { createPixiRenderer } from "./renderer/pixi-renderer";
import { TRANSFORM_STRIDE } from "./scene/scene";

/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5;

async function start(root: HTMLElement): Promise<void> {
  const level = compilePlatformer(HAND_MADE_LEVEL);
  const simulation = await createPlatformerSimulation(level);
  const renderer = await createPixiRenderer(root, platformerScene(level));
  const input = createKeyboardInput(window);
  const stepper = createFixedStepper(STEPS_PER_SECOND, MAX_STEPS_PER_FRAME);
  const transforms = new Float32Array(simulation.heroCount * TRANSFORM_STRIDE);

  let last = performance.now();
  const frame = (now: number): void => {
    const steps = stepper.advance((now - last) / 1000);
    last = now;
    for (let i = 0; i < steps; i++) simulation.step(input.actions);
    simulation.writeTransforms(transforms);
    renderer.render(transforms);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const root = document.querySelector<HTMLElement>("#app");
if (root) {
  start(root).catch((error: unknown) => {
    console.error(error);
    root.textContent = "Oops! The game could not start. Try reloading the page.";
  });
}
