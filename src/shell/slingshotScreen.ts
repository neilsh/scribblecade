import { createSounds } from "../audio/sounds";
import type { LevelMap } from "../level/level-map";
import { createFixedStepper } from "../loop/fixed-step";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { createPixiRenderer } from "../renderer/pixi-renderer";
import { photoLook } from "../scene/look";
import type { PlayPhoto } from "./playScreen";
import { type Renderer, TRANSFORM_STRIDE } from "../scene/scene";
import { compileSlingshot } from "../slingshot/compile";
import { slingshotScene, targetSpriteId } from "../slingshot/scene";
import {
  createSlingshotSimulation,
  MAX_PULL,
  type SlingshotEvent,
  type Vector,
} from "../slingshot/simulation";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./playScreen.css";
import { watchForTouch } from "./touchControls";
import { menuCornerButtons, menuEndButtons, type PlayMenu } from "./playMenu";

/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5;
/** How far one arrow-key press turns the aim, in radians. */
const AIM_TURN = Math.PI / 36;
/** How much one arrow-key press changes the pull, as a share of a full pull. */
const AIM_POWER = 0.1;
/** Where the keyboard's aim starts: up and to the right, at a middle pull. */
const START_AIM = { angle: -Math.PI / 4, power: 0.6 };
/** A pull shorter than this share of a full pull is a tap, not a throw. */
const MIN_PULL = 0.1;

/**
 * Plays a level map as the slingshot (docs/spec.md, Slingshot rules
 * table), filling `root`: the kid drags back anywhere on the page and lets
 * go to throw the waiting shot, and a line shows the aim. A counter shows
 * targets left; "You win!" and "Try again!" end it. With `menu`, Back, Fix it and
 * the game switch stop the game and leave (see `PlayMenu`).
 */
export async function playSlingshot(
  root: HTMLElement,
  map: LevelMap,
  menu?: PlayMenu,
  photo?: PlayPhoto,
): Promise<void> {
  document.body.classList.add("playing");
  const stage = el("div", "stage");
  const layout = el("div", "play-layout");
  layout.append(stage);
  const counter = el("div", "goal-counter");
  counter.setAttribute("aria-label", "Targets left");
  const keyHint = el("p", "key-hint", "Drag back and let go!   ← ↑ → ↓ aim   Space throw");
  const end = el("div", "win");
  end.hidden = true;
  root.replaceChildren(layout, keyHint, counter, end);
  let stopped = false;
  const isStopped = (): boolean => stopped;
  let stop = (): void => {
    stopped = true;
  };
  const leave = (then: () => void): void => {
    // Already left: a second tap must not stop the game twice.
    if (stopped) return;
    stop();
    document.body.classList.remove("playing");
    then();
  };
  const cornerButtons = el("div", "corner-buttons");
  if (menu) cornerButtons.append(...menuCornerButtons(root, menu, leave));
  root.append(cornerButtons);

  const level = compileSlingshot(map);
  const simulation = await createSlingshotSimulation(level);
  if (isStopped()) {
    simulation.free();
    return;
  }
  let renderer: Renderer;
  try {
    const scene = slingshotScene(level);
    renderer = await createPixiRenderer(
      stage,
      photo ? { ...scene, look: photoLook(photo.evenPage, photo.read, map, photo.stamped) } : scene,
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

  // The aim: a line from the waiting shot the way it will fly, over the page.
  const aimLine = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  aimLine.classList.add("aim");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  aimLine.append(line);
  stage.append(aimLine);
  /** How far the kid is pulling back, in world units; undefined when not aiming. */
  let pull: Vector | undefined;
  /** A pull let go, thrown on the next step. */
  let toThrow: Vector | undefined;
  /** The page's place on screen, as the renderer fits it. */
  const fit = (): { scale: number; left: number; top: number } => {
    const box = stage.getBoundingClientRect();
    const scale = Math.min(box.width / level.pageWidth, box.height / level.pageHeight);
    return {
      scale,
      left: box.left + (box.width - level.pageWidth * scale) / 2,
      top: box.top + (box.height - level.pageHeight * scale) / 2,
    };
  };
  const showAim = (): void => {
    const aim = simulation.ready ? pull : undefined;
    aimLine.style.display = aim ? "" : "none";
    if (!aim) return;
    const { scale, left, top } = fit();
    const box = stage.getBoundingClientRect();
    const from = simulation.launcher;
    // Twice as long as the pull, so a strong throw shows a long line.
    const reach = 2 * Math.min(Math.hypot(aim.x, aim.y), MAX_PULL);
    const angle = Math.atan2(-aim.y, -aim.x);
    const to = { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach };
    line.setAttribute("x1", String(left - box.left + from.x * scale));
    line.setAttribute("y1", String(top - box.top + from.y * scale));
    line.setAttribute("x2", String(left - box.left + to.x * scale));
    line.setAttribute("y2", String(top - box.top + to.y * scale));
  };
  let dragStart: { id: number; x: number; y: number } | undefined;
  const pullFrom = (event: PointerEvent): Vector | undefined => {
    if (!dragStart) return undefined;
    const { scale } = fit();
    return { x: (event.clientX - dragStart.x) / scale, y: (event.clientY - dragStart.y) / scale };
  };
  stage.addEventListener("pointerdown", (event) => {
    if (dragStart || !simulation.ready || !end.hidden) return;
    stage.setPointerCapture(event.pointerId);
    dragStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
    pull = { x: 0, y: 0 };
  });
  stage.addEventListener("pointermove", (event) => {
    if (event.pointerId !== dragStart?.id) return;
    pull = pullFrom(event);
  });
  const letGo = (event: PointerEvent): void => {
    if (event.pointerId !== dragStart?.id) return;
    const last = pullFrom(event);
    dragStart = undefined;
    pull = undefined;
    if (event.type === "pointerup" && last && Math.hypot(last.x, last.y) > MIN_PULL * MAX_PULL) {
      toThrow = last;
    }
  };
  stage.addEventListener("pointerup", letGo);
  stage.addEventListener("pointercancel", letGo);
  // The keyboard: the arrows aim from a middle pull, Space throws.
  let keyAim = START_AIM;
  const keyPull = (): Vector => ({
    x: -Math.cos(keyAim.angle) * keyAim.power * MAX_PULL,
    y: -Math.sin(keyAim.angle) * keyAim.power * MAX_PULL,
  });
  const onKey = (event: KeyboardEvent): void => {
    if (!simulation.ready || !end.hidden) return;
    const turns: Record<string, () => void> = {
      ArrowUp: () => (keyAim = { ...keyAim, angle: keyAim.angle - AIM_TURN }),
      ArrowDown: () => (keyAim = { ...keyAim, angle: keyAim.angle + AIM_TURN }),
      ArrowRight: () => (keyAim = { ...keyAim, power: Math.min(1, keyAim.power + AIM_POWER) }),
      ArrowLeft: () =>
        (keyAim = { ...keyAim, power: Math.max(MIN_PULL * 2, keyAim.power - AIM_POWER) }),
    };
    const turn = turns[event.key];
    if (turn) {
      turn();
      pull = keyPull();
      event.preventDefault();
    } else if (event.key === " ") {
      toThrow = keyPull();
      pull = undefined;
      event.preventDefault();
    }
  };
  window.addEventListener("keydown", onKey);

  const sounds = createSounds(window);
  const showTargetsLeft = (): void => {
    counter.hidden = level.targets.length === 0;
    counter.textContent = String(simulation.targetsLeft);
  };
  const showAll = (): void => {
    const count = level.shots.length + level.blocks.length + level.targets.length;
    for (let id = 0; id < count; id++) renderer.setVisible(id, true);
  };
  const playAgain = (): void => {
    simulation.restart();
    showAll();
    showTargetsLeft();
    end.hidden = true;
    cornerButtons.hidden = false;
    // Whatever aim was under way belongs to the game before.
    toThrow = undefined;
    pull = undefined;
    dragStart = undefined;
    keyAim = START_AIM;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const restart = button("↻", "corner-button", playAgain);
  restart.setAttribute("aria-label", "Restart");
  cornerButtons.append(restart);
  const showEnd = (title: string): void => {
    end.replaceChildren(
      el("p", "win-title", title),
      button("Play again", "big-button", playAgain),
      ...(menu ? menuEndButtons(root, menu, leave) : []),
    );
    end.hidden = false;
    cornerButtons.hidden = true;
  };
  showTargetsLeft();
  const handle = (event: SlingshotEvent): void => {
    switch (event.type) {
      case "hit":
        sounds.play(event.left === 0 ? "win" : "collect");
        renderer.setVisible(targetSpriteId(level, event.target), false);
        renderer.effect("collect", event.x, event.y, "blue");
        showTargetsLeft();
        break;
      case "burned":
        sounds.play("destroyed");
        renderer.setVisible(event.shot, false);
        renderer.effect("destroyed", event.x, event.y, "red");
        break;
      case "won":
        menu?.onWin?.();
        renderer.effect("win", level.pageWidth / 2, 0, "blue");
        showEnd("You win!");
        break;
      case "outOfShots":
        showEnd("Try again!");
        break;
      case "thrown":
      case "ready":
        break;
    }
  };
  const hideGone = (): void => {
    const count = level.shots.length + level.blocks.length + level.targets.length;
    for (let id = 0; id < count; id++) {
      if (!simulation.inPlay(id)) renderer.setVisible(id, false);
    }
  };

  const stepper = createFixedStepper(STEPS_PER_SECOND, MAX_STEPS_PER_FRAME);
  const transforms = new Float32Array(simulation.thingCount * TRANSFORM_STRIDE);
  let frameRequest = 0;
  stop = () => {
    stopped = true;
    stopWatching();
    cancelAnimationFrame(frameRequest);
    window.removeEventListener("keydown", onKey);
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
        simulation.step(toThrow);
        toThrow = undefined;
        for (const event of simulation.events) handle(event);
      }
      hideGone();
      simulation.writeTransforms(transforms);
      renderer.render(transforms);
      showAim();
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
