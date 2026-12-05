import { createSounds } from "../audio/sounds";
import type { LevelMap } from "../level/level-map";
import { createFixedStepper } from "../loop/fixed-step";
import { compilePinball } from "../pinball/compile";
import { pinballScene, targetSpriteId } from "../pinball/scene";
import { createPinballSimulation, type PinballEvent } from "../pinball/simulation";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { createPixiRenderer } from "../renderer/pixi-renderer";
import { photoLook } from "../scene/look";
import { type Renderer, TRANSFORM_STRIDE } from "../scene/scene";
import type { RgbaImage } from "../vision/image";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./playScreen.css";
import { watchForTouch } from "./touchControls";

/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5;
/** Keys that hold up the left flippers, the right ones, or both. */
const LEFT_KEYS = new Set(["ArrowLeft", "KeyA", "KeyZ"]);
const RIGHT_KEYS = new Set(["ArrowRight", "KeyD", "KeyM", "Slash"]);
const BOTH_KEYS = new Set(["Space", "ArrowUp", "KeyW"]);

/**
 * Plays a level map as pinball (docs/spec.md, Pinball rules table),
 * filling `root`: holding the left or right half of the screen holds up
 * that side's flippers. A counter shows targets left; "You win!" ends it.
 * With `onBack`, a Back button stops the game and calls it.
 */
export async function playPinball(
  root: HTMLElement,
  map: LevelMap,
  onBack?: () => void,
  photo?: { readonly evenPage: RgbaImage; readonly read: LevelMap },
): Promise<void> {
  document.body.classList.add("playing");
  const stage = el("div", "stage");
  const layout = el("div", "play-layout");
  layout.append(stage);
  const counter = el("div", "goal-counter");
  counter.setAttribute("aria-label", "Targets left");
  const keyHint = el("p", "key-hint", "Tap left or right!   ← → flippers   Space both");
  const end = el("div", "win");
  end.hidden = true;
  root.replaceChildren(layout, keyHint, counter, end);
  let stopped = false;
  const isStopped = (): boolean => stopped;
  let stop = (): void => {
    stopped = true;
  };
  const goBack = (): void => {
    stop();
    document.body.classList.remove("playing");
    onBack?.();
  };
  const cornerButtons = el("div", "corner-buttons");
  if (onBack) cornerButtons.append(button("Back", "corner-button", goBack));
  root.append(cornerButtons);

  const level = compilePinball(map);
  const simulation = await createPinballSimulation(level);
  if (isStopped()) {
    simulation.free();
    return;
  }
  let renderer: Renderer;
  try {
    const scene = pinballScene(level);
    renderer = await createPixiRenderer(
      stage,
      photo ? { ...scene, look: photoLook(photo.evenPage, photo.read, map) } : scene,
    );
  } catch (error) {
    simulation.free();
    throw error;
  }
  if (isStopped()) {
    renderer.destroy();
    simulation.free();
    return;
  }

  // From here on, `stop` undoes everything below, so nothing set up can leak.
  const stopWatching = watchForTouch();

  /** Which side each finger or mouse button down on the layout holds. */
  const pointers = new Map<number, "left" | "right">();
  const heldKeys = new Set<string>();
  layout.addEventListener("pointerdown", (event) => {
    if (!end.hidden) return;
    const box = layout.getBoundingClientRect();
    pointers.set(event.pointerId, event.clientX < box.left + box.width / 2 ? "left" : "right");
    layout.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  const letGo = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
  };
  layout.addEventListener("pointerup", letGo);
  layout.addEventListener("pointercancel", letGo);
  const onKeyDown = (event: KeyboardEvent): void => {
    const code = event.code;
    if (!LEFT_KEYS.has(code) && !RIGHT_KEYS.has(code) && !BOTH_KEYS.has(code)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Arrows and Space would otherwise scroll the page.
    event.preventDefault();
    heldKeys.add(code);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    heldKeys.delete(event.code);
  };
  // Keys and fingers let go while the page is in the background never say so.
  const onBlur = (): void => {
    heldKeys.clear();
    pointers.clear();
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  const input = (): { left: boolean; right: boolean } => {
    const keys = [...heldKeys];
    const sides = new Set(pointers.values());
    return {
      left: sides.has("left") || keys.some((key) => LEFT_KEYS.has(key) || BOTH_KEYS.has(key)),
      right: sides.has("right") || keys.some((key) => RIGHT_KEYS.has(key) || BOTH_KEYS.has(key)),
    };
  };

  const sounds = createSounds(window);
  const showTargetsLeft = (): void => {
    counter.hidden = level.targets.length === 0;
    counter.textContent = String(simulation.targetsLeft);
  };
  const playAgain = (): void => {
    simulation.restart();
    for (let id = 0; id < simulation.thingCount; id++) renderer.setVisible(id, true);
    showTargetsLeft();
    end.hidden = true;
    cornerButtons.hidden = false;
    pointers.clear();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const restart = button("↻", "corner-button", playAgain);
  restart.setAttribute("aria-label", "Restart");
  cornerButtons.append(restart);
  showTargetsLeft();
  const handle = (event: PinballEvent): void => {
    switch (event.type) {
      case "hit":
        sounds.play(event.left === 0 ? "win" : "collect");
        renderer.setVisible(targetSpriteId(level, event.target), false);
        renderer.effect("collect", event.x, event.y, "blue");
        showTargetsLeft();
        break;
      case "bumped":
        renderer.effect("land", event.x, event.y, "red");
        break;
      case "lost":
        sounds.play("destroyed");
        renderer.effect("destroyed", event.x, event.y, "green");
        break;
      case "won":
        renderer.effect("win", level.pageWidth / 2, 0, "blue");
        end.replaceChildren(
          el("p", "win-title", "You win!"),
          button("Play again", "big-button", playAgain),
          ...(onBack ? [button("Back", "big-button", goBack)] : []),
        );
        end.hidden = false;
        cornerButtons.hidden = true;
        break;
    }
  };

  const stepper = createFixedStepper(STEPS_PER_SECOND, MAX_STEPS_PER_FRAME);
  const transforms = new Float32Array(simulation.thingCount * TRANSFORM_STRIDE);
  let frameRequest = 0;
  stop = () => {
    stopped = true;
    stopWatching();
    cancelAnimationFrame(frameRequest);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    sounds.dispose();
    renderer.destroy();
    simulation.free();
  };
  let last = performance.now();
  const frame = (now: number): void => {
    try {
      const steps = stepper.advance((now - last) / 1000);
      last = now;
      for (let i = 0; i < steps; i++) {
        simulation.step(input());
        for (const event of simulation.events) handle(event);
      }
      simulation.writeTransforms(transforms);
      renderer.render(transforms);
    } catch (error) {
      stop();
      throw error;
    }
    frameRequest = requestAnimationFrame(frame);
  };
  frameRequest = requestAnimationFrame(frame);
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
