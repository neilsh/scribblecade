import { createSounds } from "../audio/sounds";
import type { LevelMap } from "../level/level-map";
import { createFixedStepper } from "../loop/fixed-step";
import { compilePinball } from "../pinball/compile";
import { pinballScene } from "../pinball/scene";
import { createPinballSimulation, MAX_PULL, type PinballEvent } from "../pinball/simulation";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { createPixiRenderer } from "../renderer/pixi-renderer";
import { photoLook } from "../scene/look";
import type { PlayPhoto } from "./playScreen";
import { type Renderer, TRANSFORM_STRIDE } from "../scene/scene";
import type { Vector } from "../slingshot/simulation";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./playScreen.css";
import { watchForTouch } from "./touchControls";
import { menuCornerButtons, menuEndButtons, type PlayMenu } from "./playMenu";

/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5;
/** Keys that hold up the left flippers, the right ones, or both. */
const LEFT_KEYS = new Set(["ArrowLeft", "KeyA", "KeyZ"]);
const RIGHT_KEYS = new Set(["ArrowRight", "KeyD", "KeyM", "Slash"]);
const BOTH_KEYS = new Set(["Space", "ArrowUp", "KeyW"]);
/** A pull shorter than this share of a full pull is a tap, not a launch. */
const MIN_PULL = 0.1;
/** The keyboard's launch: straight up at a full pull. */
const KEY_PULL = { x: 0, y: MAX_PULL };

/**
 * Plays a level map as pinball (docs/spec.md, Pinball rules table),
 * filling `root`: while a ball waits at its start, the kid drags back and
 * lets go to launch it, as in Golf, and a line shows the aim; while balls
 * are in play, holding the left or right half of the screen holds up that
 * side's flippers. A counter shows bumpers left to hit; "You win!" ends it.
 * With `menu`, Back, Fix it and
 * the game switch stop the game and leave (see `PlayMenu`).
 */
export async function playPinball(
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
  counter.setAttribute("aria-label", "Bumpers left");
  const keyHint = el("p", "key-hint", "Drag back to launch!   ← → flippers   Space launch");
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

  // The aim: a line from the waiting ball the way it will fly, over the page.
  const aimLine = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  aimLine.classList.add("aim");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  aimLine.append(line);
  stage.append(aimLine);
  /** How far the kid is pulling back, in world units; undefined when not aiming. */
  let pull: Vector | undefined;
  /** A pull let go, launched on the next step. */
  let toLaunch: Vector | undefined;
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
    // Twice as long as the pull, so a strong launch shows a long line.
    const reach = 2 * Math.min(Math.hypot(aim.x, aim.y), MAX_PULL);
    const angle = Math.atan2(-aim.y, -aim.x);
    const to = { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach };
    line.setAttribute("x1", String(left - box.left + from.x * scale));
    line.setAttribute("y1", String(top - box.top + from.y * scale));
    line.setAttribute("x2", String(left - box.left + to.x * scale));
    line.setAttribute("y2", String(top - box.top + to.y * scale));
  };

  /** Which side each finger or mouse button down on the layout holds. */
  const pointers = new Map<number, "left" | "right">();
  /** The finger or mouse button dragging back to launch, and where it went down. */
  let dragStart: { id: number; x: number; y: number } | undefined;
  const pullFrom = (event: PointerEvent): Vector | undefined => {
    if (!dragStart) return undefined;
    const { scale } = fit();
    return { x: (event.clientX - dragStart.x) / scale, y: (event.clientY - dragStart.y) / scale };
  };
  const heldKeys = new Set<string>();
  layout.addEventListener("pointerdown", (event) => {
    if (!end.hidden) return;
    layout.setPointerCapture(event.pointerId);
    event.preventDefault();
    // A ball waiting to go: this touch aims it. Otherwise it holds a flipper.
    if (simulation.ready && !dragStart) {
      dragStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
      pull = { x: 0, y: 0 };
      return;
    }
    const box = layout.getBoundingClientRect();
    pointers.set(event.pointerId, event.clientX < box.left + box.width / 2 ? "left" : "right");
  });
  layout.addEventListener("pointermove", (event) => {
    if (event.pointerId === dragStart?.id) pull = pullFrom(event);
  });
  const letGo = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    if (event.pointerId !== dragStart?.id) return;
    const last = pullFrom(event);
    dragStart = undefined;
    pull = undefined;
    if (event.type === "pointerup" && last && Math.hypot(last.x, last.y) > MIN_PULL * MAX_PULL) {
      toLaunch = last;
    }
  };
  layout.addEventListener("pointerup", letGo);
  layout.addEventListener("pointercancel", letGo);
  const onKeyDown = (event: KeyboardEvent): void => {
    const code = event.code;
    if (!LEFT_KEYS.has(code) && !RIGHT_KEYS.has(code) && !BOTH_KEYS.has(code)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Arrows and Space would otherwise scroll the page.
    event.preventDefault();
    // Space with the balls waiting launches them straight up.
    if (code === "Space" && simulation.ready && end.hidden) {
      if (!event.repeat) toLaunch = KEY_PULL;
      return;
    }
    heldKeys.add(code);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    heldKeys.delete(event.code);
  };
  // Keys and fingers let go while the page is in the background never say so.
  const onBlur = (): void => {
    heldKeys.clear();
    pointers.clear();
    dragStart = undefined;
    pull = undefined;
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  const input = (): { left: boolean; right: boolean; pull?: Vector } => {
    const keys = [...heldKeys];
    const sides = new Set(pointers.values());
    const launch = toLaunch;
    toLaunch = undefined;
    return {
      left: sides.has("left") || keys.some((key) => LEFT_KEYS.has(key) || BOTH_KEYS.has(key)),
      right: sides.has("right") || keys.some((key) => RIGHT_KEYS.has(key) || BOTH_KEYS.has(key)),
      ...(launch ? { pull: launch } : {}),
    };
  };

  const sounds = createSounds(window);
  const showUnlit = (): void => {
    counter.hidden = level.bumpers.length === 0;
    counter.textContent = String(simulation.unlit);
  };
  const playAgain = (): void => {
    simulation.restart();
    showUnlit();
    end.hidden = true;
    cornerButtons.hidden = false;
    pointers.clear();
    heldKeys.clear();
    dragStart = undefined;
    pull = undefined;
    toLaunch = undefined;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const restart = button("↻", "corner-button", playAgain);
  restart.setAttribute("aria-label", "Restart");
  cornerButtons.append(restart);
  showUnlit();
  const handle = (event: PinballEvent): void => {
    switch (event.type) {
      case "bumped":
        if (event.lit) {
          sounds.play(event.lit.left === 0 ? "win" : "collect");
          renderer.effect("collect", event.x, event.y, "blue");
          showUnlit();
        } else {
          renderer.effect("land", event.x, event.y, "blue");
        }
        break;
      case "lost":
        sounds.play("destroyed");
        renderer.effect("destroyed", event.x, event.y, "red");
        break;
      case "launched":
        break;
      case "won":
        menu?.onWin?.();
        renderer.effect("win", level.pageWidth / 2, 0, "blue");
        end.replaceChildren(
          el("p", "win-title", "You win!"),
          button("Play again", "big-button", playAgain),
          ...(menu ? menuEndButtons(root, menu, leave) : []),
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
