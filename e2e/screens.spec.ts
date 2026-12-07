import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Every screen fits the window at each size in playwright.config.ts: no
 * scrolling, every control on screen, big enough for a finger and clear of
 * the others, and the picture big and never covered.
 */

const PHOTO = fileURLToPath(new URL("../fixtures/platformer-fire-boat-flash.jpg", import.meta.url));
/** A spot on the red boat, as a share of the page across and down. */
const BOAT = { x: 0.203, y: 0.612 };
/** The photo's size in pixels. */
const PHOTO_SIZE = { width: 2048, height: 1542 };

/** Smallest control a finger can hit, in CSS pixels: above Apple's 44, for small hands. */
const MIN_TARGET = 48;
/** Smallest share of the window the photo or page should fill. */
const MIN_PICTURE_SHARE = 0.25;

/** Things the kid taps, and the words and counter that must not be covered. */
const CONTROLS = "button, label.big-button, .pad-button, .goal-counter, .key-hint";
/** Of those, the ones that only show something, so need no finger size. */
const SHOWN_ONLY = ["goal-counter", "key-hint"];
/** The play screen hides the key hint in narrower windows (playScreen.css). */
const KEY_HINT_MIN_WIDTH = 761;

interface FitOptions {
  /** The photo or page; it must be big, and no control may cover it. */
  readonly picture: string;
  /** Skip the size check, for the play screen, whose canvas also has margins. */
  readonly anySize?: boolean;
  /** A scrolling area whose controls may sit out of view, so aren't checked. */
  readonly scroller?: string;
}

/** Everything that doesn't fit the window, in words; empty when it all fits. */
async function misfits(page: Page, options: FitOptions): Promise<string[]> {
  return page.evaluate(
    ({ controls, shownOnly, picture, anySize, scroller, minTarget, minShare }) => {
      const problems: string[] = [];
      const { innerWidth: width, innerHeight: height } = window;
      const root = document.documentElement;
      if (root.scrollWidth > width) problems.push(`scrolls sideways: ${root.scrollWidth}px`);
      if (root.scrollHeight > height) problems.push(`scrolls down: ${root.scrollHeight}px`);

      const shown = [...document.querySelectorAll<HTMLElement>(controls)]
        .filter((node) => node.checkVisibility() && !(scroller && node.closest(scroller)))
        .map((node) => ({
          node,
          name: node.getAttribute("aria-label") ?? node.textContent.trim(),
          box: node.getBoundingClientRect(),
        }));
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, so it can't use anything from this file
      const overlap = (a: DOMRect, b: DOMRect): boolean =>
        a.left < b.right - 1 &&
        b.left < a.right - 1 &&
        a.top < b.bottom - 1 &&
        b.top < a.bottom - 1;
      for (const { node, name, box } of shown) {
        if (box.left < 0 || box.top < 0 || box.right > width || box.bottom > height) {
          problems.push(`off screen: ${name}`);
        }
        const tappable = !shownOnly.some((kind) => node.classList.contains(kind));
        if (tappable && (box.width < minTarget || box.height < minTarget)) {
          problems.push(`too small: ${name} ${Math.round(box.width)}x${Math.round(box.height)}`);
        }
      }
      shown.forEach((a, i) => {
        for (const b of shown.slice(i + 1)) {
          if (overlap(a.box, b.box)) problems.push(`overlap: ${a.name} and ${b.name}`);
        }
      });

      const art = document.querySelector(picture);
      if (!art) return [...problems, `missing ${picture}`];
      const box = art.getBoundingClientRect();
      if (box.left < 0 || box.top < 0 || box.right > width || box.bottom > height) {
        problems.push("picture off screen");
      }
      const share = (box.width * box.height) / (width * height);
      if (!anySize && share < minShare) {
        problems.push(`picture too small: ${Math.round(share * 100)}% of the window`);
      }
      for (const { name, box: control } of shown) {
        if (overlap(box, control)) problems.push(`covers the picture: ${name}`);
      }
      return problems;
    },
    {
      controls: CONTROLS,
      shownOnly: SHOWN_ONLY,
      picture: options.picture,
      anySize: options.anySize ?? false,
      scroller: options.scroller ?? "",
      minTarget: MIN_TARGET,
      minShare: MIN_PICTURE_SHARE,
    },
  );
}

async function expectFits(page: Page, options: FitOptions): Promise<void> {
  expect(await misfits(page, options)).toEqual([]);
}

/** Waits until the app has saved `count` levels (it saves a moment after each change). */
async function waitForSavedLevels(page: Page, count: number): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const open = indexedDB.open("scribblecade");
              open.addEventListener("success", () => {
                const db = open.result;
                if (!db.objectStoreNames.contains("levels")) {
                  resolve(0);
                  return;
                }
                const counting = db.transaction("levels").objectStore("levels").count();
                counting.addEventListener("success", () => {
                  resolve(counting.result);
                  db.close();
                });
              });
              open.addEventListener("error", () => {
                resolve(0);
              });
            }),
        ),
      { timeout: 15_000 },
    )
    .toBe(count);
}

/** Taps the Jump card on Home, to its game page. */
async function startJump(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { name: "Jump", exact: true }).click();
}

/**
 * Opens the photo, which reads with no doubt, so What I saw shows it with
 * a giant Play, fitting the screen.
 */
async function openToSeen(page: Page): Promise<void> {
  await startJump(page);
  await page.locator("input[type=file]:not([capture])").setInputFiles(PHOTO);
  await expect(page.getByText("Here's what I saw!")).toBeVisible({ timeout: 30_000 });
  await expectFits(page, { picture: ".seen-board" });
}

/** Opens the photo, then Fix it and Fix corners, to the corners step. */
async function openToCorners(page: Page): Promise<void> {
  await openToSeen(page);
  await page.getByRole("button", { name: "Fix it" }).click();
  await page.getByRole("button", { name: "Fix corners" }).click();
}

/** Opens the photo, goes to the corners step and taps Done, as a kid fixing it would. */
async function openPhoto(page: Page, hasTouch: boolean): Promise<void> {
  await openToCorners(page);
  const photo = page.locator("canvas.photo");
  await expect(photo).toBeVisible();
  // Finding the page takes a moment; the handles then sit on its corners.
  const done = page.getByRole("button", { name: "Done" });
  await expect(done).toBeEnabled({ timeout: 30_000 });
  await expectFits(page, { picture: "canvas.photo" });
  if (hasTouch) await done.tap();
  else await done.click();
  // Reading the page takes a few seconds on a slow machine; then the check
  // step shows what was read, and fits too.
  const looksGood = page.getByRole("button", { name: "Looks good!" });
  await expect(looksGood).toBeVisible({ timeout: 30_000 });
  await expectFits(page, { picture: ".check-board" });
  // The peek flips to the photo alone and back.
  const peek = page.getByRole("button", { name: "Photo" });
  const ink = page.locator(".check-board .edit-ink");
  await peek.click();
  await expect(peek).toHaveAttribute("aria-pressed", "true");
  await expect(ink).toBeHidden();
  await peek.click();
  await expect(peek).toHaveAttribute("aria-pressed", "false");
  await expect(ink).toBeVisible();
  // A tap on the page while peeking flips back to the colors to teach one.
  await peek.click();
  await page.locator(".check-board").click();
  await expect(ink).toBeVisible();
  // The color choice shows in place of the buttons until Cancel.
  await expect(peek).toBeHidden();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(peek).toHaveAttribute("aria-pressed", "false");
  if (hasTouch) await looksGood.tap();
  else await looksGood.click();
  await expect(page.locator(".edit-board")).toBeVisible();
}

test("What I saw plays the photo with no steps, and Fix it opens the check step", async ({
  page,
  hasTouch,
}) => {
  await openToSeen(page);
  // Corners and colors were skipped; the level is saved already.
  await waitForSavedLevels(page, 1);
  const play = page.getByRole("button", { name: "Play" });
  if (hasTouch) await play.tap();
  else await play.click();
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 30_000 });
  // Back goes to the level's edit step, though it was never edited.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".edit-board")).toBeVisible();
  // The saved level's Fix it is the play screen's; a fresh photo's Fix it
  // opens the check step.
  await startJump(page);
  await page.locator("input[type=file]:not([capture])").setInputFiles(PHOTO);
  await page.getByRole("button", { name: "Fix it" }).click({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Looks good!" })).toBeVisible();
});

test("a dragged corner moves its handle", async ({ page, hasTouch }) => {
  // A mouse drag stands in for a finger; touch drags need a real device.
  test.skip(hasTouch, "Mouse only");
  await openToCorners(page);
  const done = page.getByRole("button", { name: "Done" });
  await expect(done).toBeEnabled({ timeout: 30_000 });
  const box = await page.locator("canvas.photo").boundingBox();
  if (!box) throw new Error("The photo has no box");
  // The page's top-left corner, where the handle was put, is near the
  // photo's own; drag it over to the bottom right, then Done.
  const at = (x: number, y: number) => ({
    x: box.x + (x / PHOTO_SIZE.width) * box.width,
    y: box.y + (y / PHOTO_SIZE.height) * box.height,
  });
  const from = at(135, 18);
  const to = at(1950, 1450);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await done.click();
  // Corners that make no page shape get a friendly nudge, not a read.
  await expect(page.getByText("that's not a page shape")).toBeVisible();
});

test("the check step teaches a color, and Undo takes it back", async ({ page, hasTouch }) => {
  await openToCorners(page);
  const done = page.getByRole("button", { name: "Done" });
  await expect(done).toBeEnabled({ timeout: 30_000 });
  await done.click();
  const board = page.locator(".check-board");
  await expect(board).toBeVisible({ timeout: 30_000 });
  const box = await board.boundingBox();
  if (!box) throw new Error("The board has no box");
  // A spot on the red boat: call it purple.
  const at = { x: box.x + box.width * BOAT.x, y: box.y + box.height * BOAT.y };
  if (hasTouch) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await expect(page.locator(".tap-ring")).toBeVisible();
  await expectFits(page, { picture: ".check-board" });
  await page.getByRole("button", { name: "It's purple" }).click();
  await expect(page.getByText("Better?")).toBeVisible({ timeout: 30_000 });
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(page.getByText("Are the colors right?")).toBeVisible({ timeout: 30_000 });
  await expect(undo).toBeDisabled();
});

test("Home shows the games, the last one played first", async ({ page }) => {
  await page.goto("./");
  const cards = page.locator(".game-cards .game-card");
  await expect(cards).toHaveCount(7);
  await expect(cards.first()).toHaveAccessibleName("Jump");
  await expectFits(page, { picture: ".game-cards", anySize: true, scroller: ".game-cards" });
  // The first card is in view and big enough to tap.
  const first = await cards.first().boundingBox();
  if (!first) throw new Error("The first card has no box");
  expect(first.height).toBeGreaterThanOrEqual(MIN_TARGET);
  expect(first.y + first.height).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);

  // A game opens its game page; the buttons show without scrolling; Back goes home with it first.
  await cards.filter({ hasText: "Golf" }).click();
  await expect(page.getByRole("heading", { name: "Golf" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Take a photo" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Pick a photo" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "How to draw" })).toBeVisible();
  await expect(page.locator(".game-page .guide-colors li")).toHaveCount(5);
  await expectFits(page, { picture: "h1", anySize: true, scroller: ".game-page .guide-body" });
  await page.getByRole("button", { name: "Back" }).click();
  await expect(cards.first()).toHaveAccessibleName("Golf");
});

test("the corners and edit steps fit, with paint and undo", async ({ page, hasTouch }) => {
  await openPhoto(page, hasTouch);
  await expectFits(page, { picture: ".edit-board" });

  // A stroke across the middle of the page, then Undo takes it back.
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeDisabled();
  await page.getByRole("button", { name: "Red" }).click();
  const board = await page.locator(".edit-board").boundingBox();
  if (!board) throw new Error("The board has no box");
  await page.mouse.move(board.x + board.width * 0.3, board.y + board.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(board.x + board.width * 0.6, board.y + board.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await expect(undo).toBeEnabled();

  // With painting to lose, Fix colors asks first; its buttons fit too.
  await page.getByRole("button", { name: "Fix colors" }).click();
  await expect(page.getByRole("button", { name: "Keep painting" })).toBeVisible();
  await expectFits(page, { picture: ".edit-board" });
  await page.getByRole("button", { name: "Keep painting" }).click();
  await undo.click();
  await expect(undo).toBeDisabled();
});

test("the play screen fits, with the right controls", async ({ page, hasTouch, viewport }) => {
  // CI's browser draws the game without a GPU, so at desktop size each
  // frame is slow: this test took 16 to 28 s there on passing runs, close
  // to the 30 s limit, and timed out on the slower ones.
  test.slow();
  await openPhoto(page, hasTouch);
  await page.getByRole("button", { name: "Play!" }).click();
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Restart" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  await expectFits(page, { picture: ".stage canvas", anySize: true });

  // The jump and speed tweak steps up with each tap, in its own panel,
  // opened from Fix it.
  await page.getByRole("button", { name: "Fix it" }).click();
  await page.getByRole("button", { name: "Jump and speed" }).click();
  const jump = page.getByRole("button", { name: /^Jump:/ });
  await expect(jump).toHaveAccessibleName("Jump: middle");
  await jump.click();
  await expect(jump).toHaveAccessibleName("Jump: high");
  await expect(page.getByRole("button", { name: "Speed: middle" })).toBeVisible();
  // The panel covers the game on purpose, like "You win!": its buttons
  // just need to be on screen.
  for (const name of ["Jump: high", "Speed: middle", "Done"]) {
    // oxlint-disable-next-line no-await-in-loop -- one button at a time reads clearer
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("button", { name: "Done" }).click();
  await expectFits(page, { picture: ".stage canvas", anySize: true });

  // Touch screens get the arrow buttons; keyboards get a hint at the keys
  // when there is room for it.
  await expect(page.locator(".pad-button")).toHaveCount(3);
  const pads = await page.locator(".pad-button").all();
  await Promise.all(
    pads.map(async (pad) => {
      await (hasTouch ? expect(pad).toBeVisible() : expect(pad).toBeHidden());
    }),
  );
  const keyHint = page.locator(".key-hint");
  const roomForHint = (viewport?.width ?? 0) >= KEY_HINT_MIN_WIDTH;
  if (hasTouch || !roomForHint) await expect(keyHint).toBeHidden();
  else await expect(keyHint).toBeVisible();

  // Fix it shows a picture for each fix; Draw on it opens the edit step,
  // which still fits.
  await page.getByRole("button", { name: "Fix it" }).click();
  const fixes = page.getByRole("dialog", { name: "Fix it" });
  for (const name of ["Wrong shape", "Wrong colors", "Draw on it", "Game: Jump", "Back"]) {
    // oxlint-disable-next-line no-await-in-loop -- one picture at a time reads clearer
    await expect(fixes.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  await fixes.getByRole("button", { name: "Draw on it" }).click();
  await expect(page.locator(".edit-board")).toBeVisible();
  await expectFits(page, { picture: ".edit-board" });
});

test("the play screen switches game, and Back goes to the edit step", async ({ page }) => {
  test.slow();
  await openPhoto(page, false);
  await page.getByRole("button", { name: "Play!" }).click();
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Fix it" }).click();
  await page.getByRole("button", { name: "Game: Jump" }).click();
  await page
    .getByRole("dialog", { name: "Pick a game" })
    .getByRole("button", { name: "Golf" })
    .click();
  await expect(page.getByLabel("Strokes")).toBeVisible({ timeout: 30_000 });
  // Wrong colors goes to the check step.
  await page.getByRole("button", { name: "Fix it" }).click();
  await expect(page.getByRole("button", { name: "Game: Golf" })).toBeVisible();
  await page.getByRole("button", { name: "Wrong colors" }).click();
  await expect(page.getByRole("button", { name: "Fix corners" })).toBeVisible();
  await page.getByRole("button", { name: "Looks good!" }).click();
  await expect(page.getByRole("button", { name: "Game: Golf" })).toBeVisible();
  await page.getByRole("button", { name: "Play!" }).click();
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".edit-board")).toBeVisible();
  await expect(page.getByRole("button", { name: "Game: Golf" })).toBeVisible();
});

test("a picked thing grows with its size handle, and with a pinch", async ({ page, hasTouch }) => {
  await openPhoto(page, hasTouch);
  const board = await page.locator(".edit-board").boundingBox();
  if (!board) throw new Error("The board has no box");
  const at = (x: number, y: number) => ({
    x: board.x + board.width * x,
    y: board.y + board.height * y,
  });

  // A purple stroke, then pick it: a purple thing has the most to change.
  await page.getByRole("button", { name: "Purple" }).click();
  const from = at(0.4, 0.55);
  const to = at(0.5, 0.55);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick" }).click();
  await page.mouse.click(at(0.45, 0.55).x, at(0.45, 0.55).y);
  const handle = page.getByRole("slider", { name: "Size" });
  await expect(handle).toBeVisible();
  await expect(page.getByRole("button", { name: "Stays put" })).toBeVisible();
  await expectFits(page, { picture: ".edit-board" });
  const sizeNow = async () => Number(await handle.getAttribute("aria-valuenow"));
  const before = await sizeNow();

  // Dragging the handle up and right makes it bigger, as one Undo step.
  const start = await handle.boundingBox();
  if (!start) throw new Error("The handle has no box");
  const grab = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 60, grab.y - 60, { steps: 6 });
  await page.mouse.up();
  const grown = await sizeNow();
  expect(grown).toBeGreaterThan(before);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(handle).toBeHidden();

  // Two fingers spreading apart on the page make the picked thing bigger.
  if (!hasTouch) return;
  await page.mouse.click(at(0.45, 0.55).x, at(0.45, 0.55).y);
  await expect(handle).toBeVisible();
  expect(await sizeNow()).toBe(before);
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", spread: number) => {
    const points =
      type === "touchEnd"
        ? []
        : [
            { x: at(0.45, 0.75).x - spread, y: at(0.45, 0.75).y, id: 1 },
            { x: at(0.45, 0.75).x + spread, y: at(0.45, 0.75).y, id: 2 },
          ];
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  };
  await touch("touchStart", 20);
  for (const spread of [30, 40, 50, 60]) {
    // oxlint-disable-next-line no-await-in-loop -- the fingers move one step at a time
    await touch("touchMove", spread);
  }
  await touch("touchEnd", 0);
  expect(await sizeNow()).toBeGreaterThan(before);
});

test("a sticker stamps from the open shelf, and Undo takes it back", async ({ page }) => {
  await openPhoto(page, false);
  // A level's things wait for its first win, so keep one by hand.
  await keepAThing(page);
  // Its stroke goes again; the kept thing stays on the shelf.
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "My objects" }).click();
  const first = page.getByRole("button", { name: "Object 1" });
  await expect(first).toBeVisible();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expectFits(page, { picture: ".edit-board" });

  // Type changes what it plays as; the row still fits.
  const type = page.getByRole("button", { name: /^Type: / });
  const before = await type.getAttribute("aria-label");
  await type.click();
  await expect(page.getByRole("button", { name: /^Type: / })).not.toHaveAttribute(
    "aria-label",
    before ?? "",
  );
  await expectFits(page, { picture: ".edit-board" });
  // Four types in all: three more taps bring it back.
  for (let n = 0; n < 3; n++) {
    // oxlint-disable-next-line no-await-in-loop -- each tap changes the button
    await page.getByRole("button", { name: /^Type: / }).click();
  }
  await expect(page.getByRole("button", { name: /^Type: / })).toHaveAttribute(
    "aria-label",
    before ?? "",
  );

  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeDisabled();
  await page.getByRole("button", { name: "Big" }).click();
  await page.getByRole("button", { name: "Flip" }).click();
  const board = await page.locator(".edit-board").boundingBox();
  if (!board) throw new Error("The board has no box");
  await page.mouse.click(board.x + board.width * 0.5, board.y + board.height * 0.3);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();

  // Done goes back to the tools, with Play.
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Play!" })).toBeVisible();
  await expectFits(page, { picture: ".edit-board" });
});

test("the Throw game plays the drawing as a slingshot", async ({ page }) => {
  // Reading the photo, then a throw played out, take a while on CI's tablet size.
  test.slow();
  await openPhoto(page, false);
  await pickGame(page, "Throw");
  await expect(page.getByRole("button", { name: "Game: Throw" })).toBeVisible();
  await expectFits(page, { picture: ".edit-board" });
  await page.getByRole("button", { name: "Play!" }).click();
  const stage = page.locator(".stage");
  await expect(stage.locator("canvas")).toBeVisible();
  await expect(page.getByLabel("Targets left")).toBeVisible();
  // Drag back and let go: a throw.
  const box = await stage.boundingBox();
  if (!box) throw new Error("The stage has no box");
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6, { steps: 4 });
  await expect(page.locator(".aim")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator(".aim")).toBeHidden();
  // This drawing has one shot, so the game ends ("Try again!" or "You win!"),
  // whose own Back hides the corner's: take whichever Back is showing.
  await expect(page.getByText(/Try again!|You win!/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Back" }).filter({ visible: true }).first().click();
  // Back goes to the level's edit step.
  await expect(page.locator(".edit-board")).toBeVisible();
});

test("the Pinball game plays the drawing with flippers", async ({ page }) => {
  test.slow();
  await openPhoto(page, false);
  await pickGame(page, "Pinball");
  await expect(page.getByRole("button", { name: "Game: Pinball" })).toBeVisible();
  await page.getByRole("button", { name: "Play!" }).click();
  const stage = page.locator(".stage");
  await expect(stage.locator("canvas")).toBeVisible();
  await expect(page.getByLabel("Bumpers left")).toBeVisible();
  // Drag back and let go: a launch, as in Golf.
  const box = await stage.boundingBox();
  if (!box) throw new Error("The stage has no box");
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 4 });
  await expect(page.locator(".aim")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator(".aim")).toBeHidden();
  // Then holding either half of the screen works the flippers.
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.up();
  await page.getByRole("button", { name: "Back" }).filter({ visible: true }).first().click();
  // Back goes to the level's edit step.
  await expect(page.locator(".edit-board")).toBeVisible();
});

test("the Golf game plays the drawing as mini golf", async ({ page }) => {
  test.slow();
  await openPhoto(page, false);
  await pickGame(page, "Golf");
  await expect(page.getByRole("button", { name: "Game: Golf" })).toBeVisible();
  await expectFits(page, { picture: ".edit-board" });
  await page.getByRole("button", { name: "Play!" }).click();
  const stage = page.locator(".stage");
  await expect(stage.locator("canvas")).toBeVisible();
  const strokes = page.getByLabel("Strokes");
  await expect(strokes).toHaveText("0");
  // Drag back and let go: a hit.
  const box = await stage.boundingBox();
  if (!box) throw new Error("The stage has no box");
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5, { steps: 4 });
  await expect(page.locator(".aim")).toBeVisible();
  await page.mouse.up();
  await expect(strokes).not.toHaveText("0");
  await page.getByRole("button", { name: "Back" }).filter({ visible: true }).first().click();
  // Back goes to the level's edit step.
  await expect(page.locator(".edit-board")).toBeVisible();
});

test("the Herd game lets the kid draw lines for the walkers", async ({ page }) => {
  test.slow();
  await openPhoto(page, false);
  await pickGame(page, "Herd");
  await expect(page.getByRole("button", { name: "Game: Herd" })).toBeVisible();
  await page.getByRole("button", { name: "Play!" }).click();
  const stage = page.locator(".stage");
  await expect(stage.locator("canvas").first()).toBeVisible();
  await expect(page.getByLabel("Walkers home")).toHaveText("0 / 15");
  // Pause first: on a slow machine, Fast can end the level before Pause is
  // tapped, and the end screen hides the corner buttons.
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Go" })).toBeVisible();
  await page.getByRole("button", { name: "Fast" }).click();
  await expect(page.getByRole("button", { name: "Fast" })).toHaveAttribute("aria-pressed", "true");
  // Draw a line: the ink meter goes down.
  const meter = page.getByLabel("Ink left").locator("div");
  const full = await meter.evaluate((node) => node.getBoundingClientRect().width);
  const box = await stage.boundingBox();
  if (!box) throw new Error("The stage has no box");
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.45, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => meter.evaluate((node) => node.getBoundingClientRect().width))
    .toBeLessThan(full);
  await page.getByRole("button", { name: "Back" }).filter({ visible: true }).first().click();
  // Back goes to the level's edit step.
  await expect(page.locator(".edit-board")).toBeVisible();
});

test("the game picker shows every game and Back keeps the game", async ({ page }) => {
  test.slow();
  await openPhoto(page, false);
  await page.getByRole("button", { name: "Game: Jump" }).click();
  const picker = page.getByRole("dialog", { name: "Pick a game" });
  await expect(picker.locator(".game-card")).toHaveCount(7);
  await expect(picker.locator('.game-card[aria-pressed="true"]')).toContainText("Jump");
  await picker.getByRole("button", { name: "Back", exact: true }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByRole("button", { name: "Game: Jump" })).toBeVisible();
  await pickGame(page, "Maze");
  await expect(page.getByRole("button", { name: "Game: Maze" })).toBeFocused();
});

/** Opens the game picker from the editor and picks `name`. */
async function pickGame(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: /^Game: / }).click();
  const picker = page.getByRole("dialog", { name: "Pick a game" });
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name, exact: true }).click();
  await expect(picker).toBeHidden();
}

/** Draws a short purple stroke on the open editor and keeps it with Pick and Keep it. */
async function keepAThing(page: Page): Promise<void> {
  const board = await page.locator(".edit-board").boundingBox();
  if (!board) throw new Error("The board has no box");
  const at = (x: number, y: number) => ({
    x: board.x + board.width * x,
    y: board.y + board.height * y,
  });
  await page.getByRole("button", { name: "Purple" }).click();
  await page.mouse.move(at(0.4, 0.55).x, at(0.4, 0.55).y);
  await page.mouse.down();
  await page.mouse.move(at(0.45, 0.55).x, at(0.45, 0.55).y, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick" }).click();
  await page.mouse.click(at(0.42, 0.55).x, at(0.42, 0.55).y);
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("button", { name: "Done" }).click();
}

test("saving a level puts none of its things on the shelf before a win", async ({ page }) => {
  await openPhoto(page, false);
  await page.getByRole("button", { name: "Play!" }).click();
  // Playing saves the level; its things wait for the first win.
  await expect.poll(() => storedLevelCount(page)).toBe(1);
  expect((await storedShelf(page)).all).toBe(0);
});

/** How many levels are saved on the device. */
async function storedLevelCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const opening = indexedDB.open("scribblecade");
        opening.onsuccess = () => {
          const db = opening.result;
          if (!db.objectStoreNames.contains("levels")) {
            db.close();
            resolve(0);
            return;
          }
          const counting = db.transaction("levels").objectStore("levels").count();
          counting.onsuccess = () => {
            db.close();
            resolve(counting.result);
          };
        };
      }),
  );
}

/** The stickers kept on the device: how many, and how many are starred and hidden. */
async function storedShelf(page: Page): Promise<{ all: number; starred: number; hidden: number }> {
  return page.evaluate(
    () =>
      new Promise<{ all: number; starred: number; hidden: number }>((resolve) => {
        const open = indexedDB.open("scribblecade");
        open.addEventListener("success", () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("stickers")) {
            resolve({ all: 0, starred: 0, hidden: 0 });
            return;
          }
          const reading = db.transaction("stickers").objectStore("stickers").get("shelf");
          reading.addEventListener("success", () => {
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the app wrote this record; a test only counts it
            const shelf = (reading.result ?? []) as { starred: boolean; hidden?: boolean }[];
            resolve({
              all: shelf.length,
              starred: shelf.filter((sticker) => sticker.starred).length,
              hidden: shelf.filter((sticker) => sticker.hidden === true).length,
            });
            db.close();
          });
        });
      }),
  );
}

test("Keep it shelves a small thing, starred; Star and Hide are kept", async ({
  page,
  hasTouch,
}) => {
  await openPhoto(page, hasTouch);
  const board = await page.locator(".edit-board").boundingBox();
  if (!board) throw new Error("The board has no box");
  const at = (x: number, y: number) => ({
    x: board.x + board.width * x,
    y: board.y + board.height * y,
  });
  // A short purple stroke: too small to be shelved on its own.
  await page.getByRole("button", { name: "Purple" }).click();
  await page.mouse.move(at(0.4, 0.55).x, at(0.4, 0.55).y);
  await page.mouse.down();
  await page.mouse.move(at(0.45, 0.55).x, at(0.45, 0.55).y, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick" }).click();
  await page.mouse.click(at(0.42, 0.55).x, at(0.42, 0.55).y);
  await page.getByRole("button", { name: "Stays put" }).click();
  const keep = page.getByRole("button", { name: "Keep it" });
  await keep.click();
  await expect(keep).toBeDisabled();
  await expectFits(page, { picture: ".edit-board" });
  await page.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: "My objects" }).click();
  const star = page.getByRole("button", { name: "Star" });
  // The kept thing is starred, so it comes first and is chosen.
  await expect(star).toHaveAttribute("aria-pressed", "true");
  // Its shelf picture is cropped from the photo.
  await expect(page.locator(".stickers img.thumb-picture").first()).toBeVisible();
  // Stamped, it stays put like the thing it was kept from.
  // The board moves as the rows below it change, so find it each time.
  const tapBoard = async (x: number, y: number): Promise<void> => {
    const box = await page.locator(".edit-board").boundingBox();
    if (!box) throw new Error("The board has no box");
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  };
  await tapBoard(0.7, 0.3);
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Pick" }).click();
  await tapBoard(0.7, 0.3);
  await expect(page.getByRole("button", { name: "Stays put" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "My objects" }).click();
  await expectFits(page, { picture: ".edit-board" });
  await expect.poll(async () => (await storedShelf(page)).starred).toBe(1);
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await storedShelf(page)).starred).toBe(0);

  const before = await storedShelf(page);
  const hide = page.getByRole("button", { name: "Hide" });
  await hide.click();
  await expect(hide).toHaveText("Sure?");
  await hide.click();
  await expect.poll(async () => (await storedShelf(page)).hidden).toBe(before.hidden + 1);
});

test("a level is saved, and the gallery brings it back after a reload", async ({ page }) => {
  await openPhoto(page, false);
  const board = await page.locator(".edit-board").boundingBox();
  if (!board) throw new Error("The board has no box");
  await page.getByRole("button", { name: "Red" }).click();
  await page.mouse.move(board.x + board.width * 0.3, board.y + board.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(board.x + board.width * 0.6, board.y + board.height * 0.5, { steps: 8 });
  await page.mouse.up();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeEnabled();
  // Saving waits for a pause in the kid's changes, so wait for the stroke to save.
  await page.waitForTimeout(1000);
  await waitForSavedLevels(page, 1);

  await page.reload();
  const myLevels = page.getByRole("button", { name: "My levels" });
  await expect(myLevels).toBeVisible();
  await expectFits(page, { picture: ".game-cards", anySize: true, scroller: ".game-cards" });
  await myLevels.click();
  const level = page.getByRole("button", { name: "Level 1" });
  await expect(level).toBeVisible();
  // The level cards are the pictures here, so only the hint is checked as one.
  await expectFits(page, {
    picture: ".gallery-screen .hint",
    anySize: true,
    scroller: ".gallery-screen .gallery",
  });
  // A level opens to play; Fix it, Draw on it goes on to edit it.
  await level.click();
  // The play screen's own canvas: the gallery's cards are canvases too, and
  // its Back would go to the start screen instead.
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Fix it" }).click();
  await page.getByRole("button", { name: "Draw on it" }).click();
  await expect(page.locator(".edit-board")).toBeVisible({ timeout: 30_000 });
  // The red stroke is back: Undo is empty, but the stroke is in the ink.
  const red = await page.locator("canvas.edit-ink").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return 0;
    const y = Math.round(canvas.height * 0.5);
    const { data } = ctx.getImageData(Math.round(canvas.width * 0.45), y, 1, 1);
    return data[0] ?? 0;
  });
  expect(red).toBeGreaterThan(150);
  await expectFits(page, { picture: ".edit-board" });
});

test("a World starts a new level with only its black, saved with no photo", async ({ page }) => {
  await openPhoto(page, false);
  await waitForSavedLevels(page, 1);
  await startJump(page);
  const worlds = page.getByRole("button", { name: "From my things" });
  await expect(worlds).toBeVisible();
  await worlds.click();
  const world = page.getByRole("button", { name: "World 1", exact: true });
  await expect(world).toBeVisible();
  // The starter worlds come after the kid's own, with no Hide.
  await expect(page.getByRole("button", { name: "Starter hills" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Hide / })).toHaveCount(1);
  await expectFits(page, {
    picture: ".gallery-screen .hint",
    anySize: true,
    scroller: ".gallery-screen .gallery",
  });
  await world.click();
  await expect(page.locator(".edit-board")).toBeVisible();
  // Only black: no colors to fix, and no hero until the kid draws one.
  await expect(page.getByRole("button", { name: "Fix colors" })).toHaveCount(0);
  // It opens on the things shelf, starters included; Done goes back to the tools.
  await expect(page.getByRole("button", { name: /^Object / })).toHaveCount(4);
  await page.getByRole("button", { name: "Done" }).click();
  const board = await page.locator(".edit-board").boundingBox();
  if (!board) throw new Error("The board has no box");
  await page.getByRole("button", { name: "Green" }).click();
  await page.mouse.move(board.x + board.width * 0.5, board.y + board.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(board.x + board.width * 0.52, board.y + board.height * 0.25, {
    steps: 4,
  });
  await page.mouse.up();
  // Checked with a hero drawn, as the other edit steps are: the hint is then short.
  await expectFits(page, { picture: ".edit-board" });
  await page.getByRole("button", { name: "Play!" }).click();
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 30_000 });
  await waitForSavedLevels(page, 2);

  // Hiding the World never breaks the level made from it.
  await startJump(page);
  await page.getByRole("button", { name: "From my things" }).click();
  // Its black was left as it was, so it made no copy of the World.
  await expect(page.getByRole("button", { name: "World 2", exact: true })).toHaveCount(0);
  const hide = page.getByRole("button", { name: "Hide World 1" });
  await hide.click();
  await hide.click();
  await expect(page.getByRole("button", { name: "World 1", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "My levels" }).click();
  await page.getByRole("button", { name: "Level 1" }).click();
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 30_000 });
});

test("Detailed mode exports, deletes and imports levels", async ({ page }) => {
  await openPhoto(page, false);
  // The level is saved as the editor opens.
  await waitForSavedLevels(page, 1);
  await page.reload();
  await page.getByRole("button", { name: "My levels" }).click();
  await expect(page.getByRole("button", { name: /^Level 1:/ })).toBeVisible();

  // A tap on Grown-ups does nothing; holding it turns Detailed mode on.
  const grownUps = page.getByRole("button", { name: "Grown-ups" });
  await grownUps.click();
  await expect(page.getByRole("button", { name: "Export all" })).toBeHidden();
  const box = await grownUps.boundingBox();
  if (!box) throw new Error("No Grown-ups button");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1700);
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Export all" })).toBeVisible();
  // The grid scrolls under the buttons on small screens, so check that the
  // grown-up buttons are fully on screen rather than the whole layout.
  for (const name of ["Back", "Export all", "Import", "Done"]) {
    // oxlint-disable-next-line no-await-in-loop -- one button at a time reads clearer
    await expect(page.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
  }

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all" }).click();
  const file = await (await downloading).path();

  // Delete asks first, then the level is gone.
  const remove = page.getByRole("button", { name: "Delete level 1" });
  await remove.click();
  await expect(remove).toHaveText("Sure? Delete");
  await remove.click();
  await expect(page.getByRole("button", { name: /^Level 1:/ })).toBeHidden();

  // Importing the file brings it back.
  await page.locator(".gallery-screen input[type=file]").setInputFiles(file);
  await expect(page.getByText("Added 1 level.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Level 1:/ })).toBeVisible();
});

test("How to draw shows each game's colors, and Back goes home", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "How to draw" }).click();
  await expect(page.getByRole("heading", { name: "How to draw: Jump" })).toBeVisible();
  await page.getByRole("button", { name: "Pinball", exact: true }).click();
  await expect(page.getByText("Danger! The ball goes back to the start.")).toBeVisible();
  await expect(page.getByRole("img", { name: "A Pinball drawing" })).toBeVisible();
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(sideways).toBe(false);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByText("Pick a game!")).toBeVisible();
});

test("Make things keeps a photo's things on My things, each as its type", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Make things" }).click();
  expect(await misfits(page, { picture: ".make-page h1", anySize: true })).toEqual([]);
  await page.locator("input[type=file]:not([capture])").setInputFiles(PHOTO);
  const found = page.getByRole("heading", { name: /I found/ });
  const looksGood = page.getByRole("button", { name: "Looks good!" });
  await expect(found.or(looksGood)).toBeVisible({ timeout: 30_000 });
  if (await looksGood.isVisible()) await looksGood.click();
  await expect(found).toBeVisible();
  expect(
    await misfits(page, { picture: ".make-things h1", anySize: true, scroller: ".thing-cards" }),
  ).toEqual([]);
  const cards = page.locator(".thing-card");
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);
  // Type cycles Hero, Goal, Danger, Box.
  const type = cards.first().getByRole("button");
  const before = await type.getAttribute("aria-label");
  await type.click();
  await expect(cards.first().getByRole("button")).not.toHaveAttribute("aria-label", before ?? "");
  await page.getByRole("button", { name: /^Keep (it|them)$/ }).click();
  await expect(page.getByText(/^Kept (it|them) in My things!$/)).toBeVisible();
  const shelf = await storedShelf(page);
  expect(shelf.all).toBeGreaterThan(0);
  expect(shelf.starred).toBe(shelf.all);
});
