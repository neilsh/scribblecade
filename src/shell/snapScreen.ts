import { findEntities } from "../level/entities";
import type { LevelMap } from "../level/level-map";
import { cornersArea, type Corners, orderCorners } from "../vision/flatten";
import type { Point, RgbaImage } from "../vision/image";
import { loadPhoto } from "./loadPhoto";
import { playLevel, showOops } from "./playScreen";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./snapScreen.css";
import { VisionClient } from "./visionClient";

/** Taps that enclose less than this share of the photo are probably a mistake. */
const MIN_PAGE_SHARE = 0.05;

/**
 * The snap and corners steps: take or pick a photo, tap the four page
 * corners, then play the drawing.
 */
export function mountSnapScreen(root: HTMLElement): void {
  const vision = new VisionClient();
  let photo: RgbaImage | undefined;
  // Bumped on every screen change, so late results from an old screen are dropped.
  let view = 0;

  function showPick(): void {
    const shown = ++view;
    photo = undefined;
    const message = el("p", { className: "note" });
    const open = async (file: File) => {
      message.textContent = "Opening…";
      let loaded: RgbaImage;
      try {
        loaded = await loadPhoto(file);
      } catch (error) {
        console.error(error);
        if (shown === view) message.textContent = "Can't open that picture. Try another one.";
        return;
      }
      if (shown !== view) return;
      photo = loaded;
      showCorners(loaded);
    };
    const onFile = (input: HTMLInputElement) => {
      const file = input.files?.[0];
      input.value = "";
      if (file) void open(file);
    };
    root.replaceChildren(
      el("div", { className: "snap" }, [
        el("h1", {}, "Scribblecade"),
        el("p", { className: "hint" }, "Snap a photo of your drawing."),
        fileButton("Take a photo", true, onFile),
        fileButton("Pick a photo", false, onFile),
        message,
      ]),
    );
  }

  function showCorners(current: RgbaImage, hintText = "Tap the 4 corners of your page."): void {
    const shown = ++view;
    const taps: Point[] = [];
    const canvas = el("canvas", { className: "photo" });
    canvas.width = current.width;
    canvas.height = current.height;
    const ctx = canvas.getContext("2d");
    const pixels = new ImageData(current.data, current.width, current.height);
    const hint = el("p", { className: "hint" }, hintText);
    // Set from the 4th tap until the flattened page arrives; taps are frozen meanwhile.
    let busy = false;
    const undo = button("Undo", () => {
      if (busy) return;
      taps.pop();
      draw();
    });

    function draw(): void {
      if (ctx) {
        ctx.putImageData(pixels, 0, 0);
        drawTaps(ctx, taps, Math.max(current.width, current.height));
      }
      undo.disabled = busy || taps.length === 0;
    }

    // The padded frame around the photo also takes taps, so a corner right at
    // the photo's edge is easy to hit with a finger.
    const frame = el("div", { className: "photo-frame" }, [canvas]);
    frame.addEventListener("pointerdown", (event) => {
      if (busy || taps.length >= 4 || !event.isPrimary || event.button !== 0) return;
      const box = canvas.getBoundingClientRect();
      // Content box only: skip the canvas border.
      const x = event.clientX - box.left - canvas.clientLeft;
      const y = event.clientY - box.top - canvas.clientTop;
      taps.push({
        x: clamp((x * canvas.width) / canvas.clientWidth, 0, canvas.width),
        y: clamp((y * canvas.height) / canvas.clientHeight, 0, canvas.height),
      });
      draw();
      if (taps.length < 4) return;
      const corners = orderCorners(taps);
      if (!corners || cornersArea(corners) < MIN_PAGE_SHARE * current.width * current.height) {
        hint.textContent = "Hmm, that's not a page shape. Tap the 4 corners again.";
        taps.length = 0;
        draw();
        return;
      }
      hint.textContent = "Reading your drawing…";
      busy = true;
      draw();
      void read(corners);
    });

    async function read(corners: Corners): Promise<void> {
      let result: { page: RgbaImage; map: LevelMap };
      try {
        result = await vision.readPage(current, corners);
      } catch (error) {
        console.error(error);
        if (shown === view)
          showCorners(current, "Oops, that didn't work. Tap the 4 corners again.");
        return;
      }
      if (shown !== view) return;
      if (findEntities(result.map, "green").length === 0) showNoHero(result.page);
      else play(result.map);
    }

    root.replaceChildren(
      el("div", { className: "snap" }, [
        hint,
        frame,
        el("div", { className: "buttons" }, [
          undo,
          button("New photo", () => {
            showPick();
          }),
        ]),
      ]),
    );
    draw();
  }

  function play(map: LevelMap): void {
    const shown = ++view;
    playLevel(root, map, backToCorners).catch((error: unknown) => {
      // Back was tapped before the game failed to start: stay where we are.
      if (shown === view) showOops(root, error, backToCorners);
      else console.error(error);
    });
  }

  /** Back from play: the corners again, to fix them or pick a new photo. */
  function backToCorners(): void {
    if (photo) showCorners(photo);
    else showPick();
  }

  /** The flattened page, when no green hero could be found on it. */
  function showNoHero(page: RgbaImage): void {
    view++;
    const canvas = el("canvas", { className: "photo" });
    canvas.width = page.width;
    canvas.height = page.height;
    canvas.getContext("2d")?.putImageData(new ImageData(page.data, page.width, page.height), 0, 0);
    root.replaceChildren(
      el("div", { className: "snap" }, [
        el("p", { className: "hint" }, "I can't find a green hero. Draw one in green!"),
        canvas,
        el("div", { className: "buttons" }, [
          button("Fix corners", () => {
            if (photo) showCorners(photo);
          }),
          button("New photo", () => {
            showPick();
          }),
        ]),
      ]),
    );
  }

  showPick();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function drawTaps(ctx: CanvasRenderingContext2D, taps: readonly Point[], longEdge: number): void {
  const radius = longEdge * 0.014;
  const ordered = taps.length === 4 ? orderCorners(taps) : null;
  if (ordered) drawOutline(ctx, ordered, radius / 3);
  for (const tap of taps) {
    ctx.beginPath();
    ctx.arc(tap.x, tap.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 200, 0, 0.6)";
    ctx.fill();
    ctx.lineWidth = radius / 3;
    ctx.strokeStyle = "#000";
    ctx.stroke();
  }
}

function drawOutline(ctx: CanvasRenderingContext2D, corners: Corners, width: number): void {
  const [tl, tr, br, bl] = corners;
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = "rgb(255, 200, 0)";
  ctx.stroke();
}

/** A big button that opens the camera (`camera`) or the photo library. */
function fileButton(
  label: string,
  camera: boolean,
  onFile: (input: HTMLInputElement) => void,
): HTMLLabelElement {
  const input = el("input", { type: "file", accept: "image/*" });
  // "environment" asks for the back camera; without it the phone offers its library too.
  if (camera) input.setAttribute("capture", "environment");
  input.addEventListener("change", () => {
    onFile(input);
  });
  return el("label", { className: "big-button" }, [label, input]);
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", { type: "button", className: "big-button" }, label);
  b.addEventListener("click", onClick);
  return b;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: string | readonly (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...(typeof children === "string" ? [children] : children));
  return node;
}
