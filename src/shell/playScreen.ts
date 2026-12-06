import { cueFor } from "../audio/cues";
import { createSounds } from "../audio/sounds";
import { combineInputs } from "../input/combine";
import { createKeyboardInput } from "../input/keyboard";
import { askForTilt, createTiltInput, tiltNeedsAsking } from "../input/tilt";
import type { EntityProps } from "../level/edits";
import type { LevelMap } from "../level/level-map";
import { createFixedStepper } from "../loop/fixed-step";
import { compilePlatformer } from "../platformer/compile";
import type { PlatformerLevel } from "../platformer/compile";
import { goalSpriteId, platformerScene, pushableSpriteId } from "../platformer/scene";
import { createPlatformerSimulation, type PlatformerEvent } from "../platformer/simulation";
import { DEFAULT_FEEL, type Feel } from "../platformer/feel";
import { JUMP_RULES, type Rules } from "../platformer/rules";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { createPixiRenderer } from "../renderer/pixi-renderer";
import { photoLook, type StampInk } from "../scene/look";
import { type Renderer, TRANSFORM_STRIDE } from "../scene/scene";
import type { RgbaImage } from "../vision/image";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./playScreen.css";
import { showOops } from "./oops";
import { mountTouchControls, watchForTouch } from "./touchControls";
import { menuCornerButtons, menuEndButtons, type PickerExtra, type PlayMenu } from "./playMenu";

/** Most simulation steps to run for one animation frame. */
const MAX_STEPS_PER_FRAME = 5;

/** The photo a level map was read from, so its ink keeps the marker's shades. */
export interface PlayPhoto {
  /** The flattened page with its light evened out (see `normalizeLight`). */
  readonly evenPage: RgbaImage;
  /** The level map read from it, before the kid's edits. */
  readonly read: LevelMap;
  /** Stickers' real ink stamped on the level, if any. */
  readonly stamped?: StampInk;
}

/**
 * Plays a level map in the platformer, filling `root`, with a goal counter,
 * a "You win!" message, a Restart button, and on touch screens left, right
 * and jump buttons beside the page. With `menu`, Back, Fix it and
 * the game switch stop the game and leave (see `PlayMenu`). With `photo`, the ink looks as the kid drew it;
 * without, it is drawn flat in each key color. `rules` are the level's rule
 * toggles; seen from above ("steer" or "roll"), the buttons steer in four
 * directions, and rolling, tilting the device rolls the ball too.
 */
export async function playLevel(
  root: HTMLElement,
  map: LevelMap,
  menu?: PlayMenu,
  entityEdits: ReadonlyMap<number, EntityProps> = new Map(),
  photo?: PlayPhoto,
  tweak?: { readonly feel: Feel; readonly onChange: (feel: Feel) => void },
  rules: Rules = JUMP_RULES,
) {
  document.body.classList.add("playing");
  let feel = tweak?.feel ?? DEFAULT_FEEL;
  const stage = el("div", "stage");
  const leftPad = el("div", "pad left-pad");
  const rightPad = el("div", "pad right-pad");
  const counter = el("div", "goal-counter");
  counter.setAttribute("aria-label", "Goals left");
  // Says which keys play, for a keyboard; CSS hides it on touch screens.
  const rolls = rules.controls === "roll";
  const steer = rules.controls === "steer" || rolls;
  const keyHint = el(
    "p",
    "key-hint",
    rolls
      ? "\u2190 \u2191 \u2192 \u2193 roll"
      : steer
        ? "\u2190 \u2191 \u2192 \u2193 move"
        : "\u2190 \u2192 move   \u2191 or Space jump",
  );
  const win = el("div", "win");
  win.hidden = true;
  const layout = el("div", "play-layout");
  layout.append(leftPad, stage, rightPad);
  root.replaceChildren(layout, keyHint, counter, win);
  let stopped = false;
  // A function, so checks after each await see a Back tap made meanwhile.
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
  // The jump and speed tweak goes in the Fix it picker when there is one.
  const extras: PickerExtra[] = [];
  if (menu) cornerButtons.append(...menuCornerButtons(root, menu, leave, extras));
  root.append(cornerButtons);

  const level = compilePlatformer(map, entityEdits, rules);
  const simulation = await createPlatformerSimulation(level, feel, rules);
  if (isStopped()) {
    simulation.free();
    return;
  }
  let renderer: Renderer;
  try {
    const scene = platformerScene(level);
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
  // Rolling, tilting the device rolls the ball; the arrows still work.
  const tilt = rolls ? createTiltInput(window) : undefined;
  const input = combineInputs([
    ...(tilt ? [tilt] : []),
    createKeyboardInput(window),
    // The buttons do nothing while "You win!" covers them.
    mountTouchControls(
      leftPad,
      rightPad,
      () => win.hidden === true && tweaks.hidden === true,
      steer,
    ),
  ]);
  const sounds = createSounds(window);
  const showGoalsLeft = (): void => {
    counter.hidden = level.goals.length === 0;
    counter.textContent = String(simulation.goalsLeft);
  };
  const playAgain = (): void => {
    simulation.restart();
    // However the kid holds it now counts as level.
    tilt?.level();
    showEverything(renderer, level);
    showGoalsLeft();
    win.hidden = true;
    cornerButtons.hidden = false;
    // Space is jump: it mustn't press a button that kept the focus.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  // Starts the level over at any time, say when a box the way up needs fell
  // off the page (docs/spec.md, open question 5).
  // An arrow, not a word, so Back, Restart and ⚙ clear the goal counter on
  // narrow phones.
  const restart = button("↻", "corner-button", playAgain);
  restart.setAttribute("aria-label", "Restart");
  cornerButtons.append(restart);
  // iPhones and iPads tell how they tilt only after a tap asks; the tap also
  // makes the way the kid holds it now count as level.
  if (tilt && matchMedia("(pointer: coarse)").matches) {
    const tiltButton = button("\u{1F4F1}", "corner-button", () => {
      void (async () => {
        const allowed = await askForTilt();
        tiltButton.classList.toggle("pressed", allowed);
        tilt.level();
      })();
    });
    tiltButton.setAttribute("aria-label", "Tilt to roll");
    if (!tiltNeedsAsking()) tiltButton.classList.add("pressed");
    cornerButtons.append(tiltButton);
  }
  // The kid's tweak, in a panel over the game so the corner stays roomy:
  // each tap steps jump or speed up, wrapping round.
  const tweaks = el("div", "win tweaks");
  tweaks.hidden = true;
  if (tweak) {
    const steps = ["low", "middle", "high"] as const;
    const rows = (["jump", "speed"] as const).map((kind) => {
      const label = kind === "jump" ? "Jump" : "Speed";
      const tweakButton = button("", "big-button", () => {
        const step = feel[kind] === 2 ? 0 : feel[kind] === 1 ? 2 : 1;
        feel =
          kind === "jump" ? { jump: step, speed: feel.speed } : { jump: feel.jump, speed: step };
        simulation.setFeel(feel);
        tweak.onChange(feel);
        show();
      });
      const show = (): void => {
        tweakButton.textContent = `${label} ${"●".repeat(feel[kind] + 1)}${"○".repeat(2 - feel[kind])}`;
        tweakButton.setAttribute("aria-label", `${label}: ${steps[feel[kind]]}`);
      };
      show();
      return tweakButton;
    });
    const close = (): void => {
      tweaks.hidden = true;
      cornerButtons.hidden = false;
      // Space is jump, and Enter would press a button that kept the focus.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };
    tweaks.append(...rows, button("Done", "big-button", close));
    const open = (): void => {
      tweaks.hidden = false;
      cornerButtons.hidden = true;
    };
    if (menu) extras.push({ label: "⚙ Jump and speed", name: "Jump and speed", onClick: open });
    else {
      cornerButtons.append(button("⚙", "corner-button", open));
      cornerButtons.lastElementChild?.setAttribute("aria-label", "Jump and speed");
    }
    root.append(tweaks);
  }
  win.append(
    el("p", "win-title", "You win!"),
    button("Play again", "big-button", playAgain),
    ...(menu ? menuEndButtons(root, menu, leave) : []),
  );
  showGoalsLeft();
  /** `winning`: the step also won, so the win sound plays instead of collect. */
  const handle = (event: PlatformerEvent, winning: boolean): void => {
    const cue = cueFor(event);
    if (cue && !(winning && cue === "collect")) sounds.play(cue);
    switch (event.type) {
      case "collected": {
        renderer.setVisible(goalSpriteId(level, event.goal), false);
        const bounds = level.goals[event.goal]?.bounds;
        if (bounds) {
          renderer.effect(
            "collect",
            bounds.x + bounds.width / 2,
            bounds.y + bounds.height / 2,
            "blue",
          );
        }
        showGoalsLeft();
        break;
      }
      case "destroyed":
        renderer.setVisible(event.piece, false);
        renderer.effect("destroyed", event.x, event.y, "green");
        break;
      case "sentBack":
        renderer.effect("destroyed", event.x, event.y, "green");
        break;
      case "landed":
      case "doubleJumped":
        renderer.effect("land", event.x, event.y, "black");
        break;
      case "restarted":
        showEverything(renderer, level);
        showGoalsLeft();
        break;
      case "won":
        menu?.onWin?.();
        renderer.effect("win", level.pageWidth / 2, 0, "blue");
        win.hidden = false;
        // "You win!" has its own Play again and Back.
        cornerButtons.hidden = true;
        break;
      case "fell":
        renderer.setVisible(pushableSpriteId(level, event.pushable), false);
        break;
      case "respawned":
        break;
    }
  };
  const stepper = createFixedStepper(STEPS_PER_SECOND, MAX_STEPS_PER_FRAME);
  const transforms = new Float32Array(
    (simulation.heroCount + simulation.pushableCount + simulation.chaserCount) * TRANSFORM_STRIDE,
  );
  let frameRequest = 0;
  stop = () => {
    stopped = true;
    stopWatching();
    cancelAnimationFrame(frameRequest);
    input.dispose();
    sounds.dispose();
    renderer.destroy();
    simulation.free();
  };

  let last = performance.now();
  const frame = (now: number): void => {
    try {
      // The game waits while the tweak panel is open.
      const steps = tweaks.hidden ? stepper.advance((now - last) / 1000) : 0;
      last = now;
      for (let i = 0; i < steps; i++) {
        simulation.step(input.next());
        const winning = simulation.events.some((event) => event.type === "won");
        for (const event of simulation.events) handle(event, winning);
      }
      simulation.writeTransforms(transforms);
      renderer.render(transforms);
    } catch (error) {
      stop();
      document.body.classList.remove("playing");
      showOops(root, error, menu?.onBack);
      return;
    }
    frameRequest = requestAnimationFrame(frame);
  };
  frameRequest = requestAnimationFrame(frame);
}

/** Shows every hero piece, pushable and goal again, after a restart. */
function showEverything(renderer: Renderer, level: PlatformerLevel): void {
  level.heroStarts.forEach((_start, piece) => {
    renderer.setVisible(piece, true);
  });
  level.pushables.forEach((_pushable, index) => {
    renderer.setVisible(pushableSpriteId(level, index), true);
  });
  level.goals.forEach((_goal, index) => {
    renderer.setVisible(goalSpriteId(level, index), true);
  });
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
