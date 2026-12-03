import { createKeyboardInput } from "./input/keyboard";
import { HAND_MADE_LEVEL } from "./levels/hand-made";
import { createFixedStepper } from "./loop/fixed-step";
import { compilePlatformer } from "./platformer/compile";
import { platformerScene } from "./platformer/scene";
import { createPlatformerSimulation } from "./platformer/simulation";
import { STEPS_PER_SECOND } from "./platformer/tuning";
import { createPixiRenderer } from "./renderer/pixi-renderer";
import { TRANSFORM_STRIDE } from "./scene/scene";
import { mountSnapScreen } from "./shell/snapScreen";

/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5;

/**
 * Plays the hand-made level until photos become levels (#6). Opened with
 * `#play` on the app's address.
 */
async function playHandMadeLevel(root: HTMLElement): Promise<void> {
  document.body.classList.add("playing");
  const level = compilePlatformer(HAND_MADE_LEVEL);
  const simulation = await createPlatformerSimulation(level);
  const renderer = await createPixiRenderer(root, platformerScene(level));
  const input = createKeyboardInput(window);
  const stepper = createFixedStepper(STEPS_PER_SECOND, MAX_STEPS_PER_FRAME);
  const transforms = new Float32Array(simulation.heroCount * TRANSFORM_STRIDE);

  let last = performance.now();
  const frame = (now: number): void => {
    try {
      const steps = stepper.advance((now - last) / 1000);
      last = now;
      for (let i = 0; i < steps; i++) simulation.step(input.next());
      simulation.writeTransforms(transforms);
      renderer.render(transforms);
    } catch (error) {
      input.dispose();
      showOops(root, error);
      return;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function showOops(root: HTMLElement, error: unknown): void {
  console.error(error);
  root.textContent = "Oops! The game stopped. Try reloading the page.";
}

const root = document.querySelector<HTMLElement>("#app");
if (root && location.hash === "#play") {
  playHandMadeLevel(root).catch((error: unknown) => {
    showOops(root, error);
  });
} else if (root) {
  mountSnapScreen(root);
}
