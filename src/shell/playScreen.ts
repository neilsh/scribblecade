import { createKeyboardInput } from "../input/keyboard";
import type { LevelMap } from "../level/level-map";
import { createFixedStepper } from "../loop/fixed-step";
import { compilePlatformer } from "../platformer/compile";
import { platformerScene } from "../platformer/scene";
import { createPlatformerSimulation } from "../platformer/simulation";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { createPixiRenderer } from "../renderer/pixi-renderer";
import { TRANSFORM_STRIDE } from "../scene/scene";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./playScreen.css";

/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5;

/**
 * Plays a level map in the platformer, filling `root`. With `onBack`, a
 * Back button stops the game and calls it.
 */
export async function playLevel(root: HTMLElement, map: LevelMap, onBack?: () => void) {
  document.body.classList.add("playing");
  const stage = el("div", "stage");
  root.replaceChildren(stage);
  let stopped = false;
  // A function, so checks after each await see a Back tap made meanwhile.
  const isStopped = (): boolean => stopped;
  let stop = (): void => {
    stopped = true;
  };
  if (onBack) {
    const back = el("button", "back-button");
    back.type = "button";
    back.textContent = "Back";
    back.addEventListener("click", () => {
      stop();
      document.body.classList.remove("playing");
      onBack();
    });
    root.append(back);
  }

  const level = compilePlatformer(map);
  const simulation = await createPlatformerSimulation(level);
  if (isStopped()) {
    simulation.free();
    return;
  }
  const renderer = await createPixiRenderer(stage, platformerScene(level));
  if (isStopped()) {
    renderer.destroy();
    simulation.free();
    return;
  }
  const input = createKeyboardInput(window);
  const stepper = createFixedStepper(STEPS_PER_SECOND, MAX_STEPS_PER_FRAME);
  const transforms = new Float32Array(simulation.heroCount * TRANSFORM_STRIDE);
  let frameRequest = 0;
  stop = () => {
    stopped = true;
    cancelAnimationFrame(frameRequest);
    input.dispose();
    renderer.destroy();
    simulation.free();
  };

  let last = performance.now();
  const frame = (now: number): void => {
    try {
      const steps = stepper.advance((now - last) / 1000);
      last = now;
      for (let i = 0; i < steps; i++) simulation.step(input.next());
      simulation.writeTransforms(transforms);
      renderer.render(transforms);
    } catch (error) {
      stop();
      showOops(root, error);
      return;
    }
    frameRequest = requestAnimationFrame(frame);
  };
  frameRequest = requestAnimationFrame(frame);
}

/** Replaces the game with a friendly message after something broke. */
export function showOops(root: HTMLElement, error: unknown): void {
  console.error(error);
  root.textContent = "Oops! The game stopped. Try reloading the page.";
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}
