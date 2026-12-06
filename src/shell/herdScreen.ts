import { createSounds } from "../audio/sounds";
import { herdScene } from "../herd/scene";
import { createHerdSimulation, type HerdEvent, NEEDED } from "../herd/simulation";
import type { LevelMap } from "../level/level-map";
import { createFixedStepper } from "../loop/fixed-step";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { createPixiRenderer } from "../renderer/pixi-renderer";
import { photoLook } from "../scene/look";
import type { PlayPhoto } from "./playScreen";
import { type Renderer, TRANSFORM_STRIDE } from "../scene/scene";
import { button, el } from "./dom";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./playScreen.css";
import { watchForTouch } from "./touchControls";
import { menuCornerButtons, menuEndButtons, type PlayMenu } from "./playMenu";

/** How many steps fast-forward runs per normal step. */
const FAST = 3;
/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5 * FAST;

/**
 * Plays a level map as Herd (docs/spec.md, Herd rules table), filling
 * `root`: walkers march out of the green figures and the kid draws black
 * lines on the page, while the ink lasts, to lead them home. Pause and
 * fast-forward buttons sit with Back and Restart. With `menu`, Back, Fix it and
 * the game switch stop the game and leave (see `PlayMenu`).
 */
export async function playHerd(
  root: HTMLElement,
  map: LevelMap,
  menu?: PlayMenu,
  photo?: PlayPhoto,
): Promise<void> {
  document.body.classList.add("playing");
  const stage = el("div", { className: "stage" });
  const layout = el("div", { className: "play-layout" }, [stage]);
  const counter = el("div", { className: "goal-counter" });
  counter.setAttribute("aria-label", "Walkers home");
  const meterFill = el("div");
  const meter = el("div", { className: "ink-meter" }, [meterFill]);
  meter.setAttribute("aria-label", "Ink left");
  const end = el("div", { className: "win", hidden: true });
  root.replaceChildren(layout, counter, meter, end);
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
  const cornerButtons = el("div", { className: "corner-buttons" });
  if (menu) cornerButtons.append(...menuCornerButtons(root, menu, leave));
  root.append(cornerButtons);

  const simulation = createHerdSimulation(map);
  const scene = herdScene(map, simulation.spawns);
  const renderer: Renderer = await createPixiRenderer(
    stage,
    photo ? { ...scene, look: photoLook(photo.evenPage, photo.read, map, photo.stamped) } : scene,
  );
  if (isStopped()) {
    renderer.destroy();
    return;
  }
  const stopWatching = watchForTouch();

  // The kid's ink: one canvas pixel per cell, laid over the page as the renderer fits it.
  const ink = el("canvas", { className: "herd-ink", width: map.width, height: map.height });
  stage.append(ink);
  const inkContext = ink.getContext("2d");
  if (inkContext) inkContext.fillStyle = "#222";
  /** Where the page sits in the stage, in CSS pixels. */
  let fit = { left: 0, top: 0, scale: 1 };
  const place = (): void => {
    const box = stage.getBoundingClientRect();
    const scale = Math.min(box.width / map.width, box.height / map.height);
    fit = {
      left: (box.width - map.width * scale) / 2,
      top: (box.height - map.height * scale) / 2,
      scale,
    };
    Object.assign(ink.style, {
      left: `${String(fit.left)}px`,
      top: `${String(fit.top)}px`,
      width: `${String(map.width * scale)}px`,
      height: `${String(map.height * scale)}px`,
    });
  };
  const resized = new ResizeObserver(place);
  resized.observe(stage);
  place();

  const showCounts = (): void => {
    counter.textContent = `${String(simulation.home)} / ${String(NEEDED)}`;
    meterFill.style.width = `${String((100 * simulation.inkLeft) / simulation.inkTotal)}%`;
  };

  /** The cell under a pointer, as fractional cells. */
  const cellAt = (event: PointerEvent): { x: number; y: number } => {
    const box = stage.getBoundingClientRect();
    return {
      x: (event.clientX - box.left - fit.left) / fit.scale,
      y: (event.clientY - box.top - fit.top) / fit.scale,
    };
  };
  const pens = new Map<number, { x: number; y: number }>();
  const draw = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
    for (const index of simulation.drawLine(from.x, from.y, to.x, to.y)) {
      inkContext?.fillRect(index % map.width, Math.floor(index / map.width), 1, 1);
    }
    showCounts();
  };
  stage.addEventListener("pointerdown", (event) => {
    if (!end.hidden) return;
    const at = cellAt(event);
    pens.set(event.pointerId, at);
    stage.setPointerCapture(event.pointerId);
    draw(at, at);
    event.preventDefault();
  });
  stage.addEventListener("pointermove", (event) => {
    const from = pens.get(event.pointerId);
    if (!from) return;
    const to = cellAt(event);
    draw(from, to);
    pens.set(event.pointerId, to);
  });
  const liftPen = (event: PointerEvent): void => {
    pens.delete(event.pointerId);
  };
  stage.addEventListener("pointerup", liftPen);
  stage.addEventListener("pointercancel", liftPen);

  let paused = false;
  let fast = false;
  const pauseButton = cornerButton("⏸", () => {
    paused = !paused;
    pauseButton.textContent = paused ? "▶" : "⏸";
    pauseButton.setAttribute("aria-label", paused ? "Go" : "Pause");
  });
  pauseButton.setAttribute("aria-label", "Pause");
  const fastButton = cornerButton("⏩", () => {
    fast = !fast;
    fastButton.setAttribute("aria-pressed", String(fast));
  });
  fastButton.setAttribute("aria-label", "Fast");
  fastButton.setAttribute("aria-pressed", "false");

  const sounds = createSounds(window);
  const playAgain = (): void => {
    simulation.restart();
    paused = false;
    pauseButton.textContent = "⏸";
    pauseButton.setAttribute("aria-label", "Pause");
    fast = false;
    fastButton.setAttribute("aria-pressed", "false");
    inkContext?.clearRect(0, 0, map.width, map.height);
    showCounts();
    end.hidden = true;
    cornerButtons.hidden = false;
    pens.clear();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const restart = cornerButton("↻", playAgain);
  restart.setAttribute("aria-label", "Restart");
  cornerButtons.append(restart, pauseButton, fastButton);
  showCounts();

  const finish = (title: string): void => {
    end.replaceChildren(
      el("p", { className: "win-title" }, title),
      button("Play again", playAgain),
      ...(menu ? menuEndButtons(root, menu, leave) : []),
    );
    end.hidden = false;
    cornerButtons.hidden = true;
  };
  const handle = (event: HerdEvent): void => {
    switch (event.type) {
      case "released":
        break;
      case "home":
        sounds.play("collect");
        renderer.effect("collect", event.x, event.y, "blue");
        showCounts();
        break;
      case "lost":
        sounds.play("destroyed");
        renderer.effect("destroyed", event.x, event.y, "green");
        break;
      case "bounced":
        renderer.effect("land", event.x, event.y, "purple");
        break;
      case "won":
        menu?.onWin?.();
        sounds.play("win");
        renderer.effect("win", scene.width / 2, 0, "blue");
        finish("You win!");
        break;
      case "failed":
        finish("Try again!");
        break;
    }
  };

  const stepper = createFixedStepper(STEPS_PER_SECOND, MAX_STEPS_PER_FRAME);
  const transforms = new Float32Array(scene.sprites.length * TRANSFORM_STRIDE);
  let frameRequest = 0;
  stop = () => {
    stopped = true;
    stopWatching();
    resized.disconnect();
    cancelAnimationFrame(frameRequest);
    sounds.dispose();
    renderer.destroy();
  };
  let last = performance.now();
  const frame = (now: number): void => {
    try {
      const seconds = (now - last) / 1000;
      last = now;
      const steps = paused ? 0 : stepper.advance(fast ? seconds * FAST : seconds);
      for (let i = 0; i < steps; i++) {
        simulation.step();
        for (const event of simulation.events) handle(event);
      }
      simulation.writeTransforms(transforms);
      for (let id = 0; id < scene.sprites.length; id++) {
        renderer.setVisible(id, simulation.isOut(id));
      }
      renderer.render(transforms);
    } catch (error) {
      stop();
      throw error;
    }
    frameRequest = requestAnimationFrame(frame);
  };
  frameRequest = requestAnimationFrame(frame);
}

function cornerButton(label: string, onClick: () => void): HTMLButtonElement {
  const node = button(label, onClick);
  node.className = "corner-button";
  return node;
}
