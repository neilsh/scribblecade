/// <reference lib="webworker" />
import { type Doubt, findCorners } from "./doubts";
import type { Corners } from "./flatten";
import type { RgbaImage } from "./image";
import type { LevelMap } from "../level/level-map";
import type { ColorKey } from "./read-colors";
import { buildLevel, type PageColors, readPageColors } from "./read-level";
import { readColors } from "./read-colors";

/**
 * Work for the vision worker: find the page's corners (phase 1); read the
 * page inside them (phases 2 and 3); or read the colors again with a
 * taught color key, on the same evened-out light.
 */
export type VisionTask =
  | { readonly kind: "find"; readonly photo: RgbaImage }
  | {
      readonly kind: "read";
      readonly photo: RgbaImage;
      readonly corners: Corners;
    }
  | { readonly kind: "recolor"; readonly light: RgbaImage; readonly colorKey: ColorKey };

/** A task sent to the worker, with an id its answer carries back. */
export type VisionRequest = VisionTask & { readonly id: number };

/** What a task gives. */
export type VisionResult =
  | {
      readonly kind: "find";
      readonly corners: Corners | null;
      /** Why the corners may be wrong (see `pageDoubts`); empty when sure. */
      readonly doubts: readonly Doubt[];
    }
  | ({ readonly kind: "read"; readonly map: LevelMap } & PageColors)
  | { readonly kind: "recolor"; readonly colors: LevelMap; readonly map: LevelMap };

/** The worker's answer to one request. */
export type VisionResponse =
  | (VisionResult & { readonly id: number; readonly ok: true })
  | { readonly id: number; readonly ok: false; readonly error: string };

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener("message", (event: MessageEvent<VisionRequest>) => {
  const request = event.data;
  const { id } = request;
  try {
    if (request.kind === "find") {
      const response: VisionResponse = {
        id,
        ok: true,
        kind: "find",
        ...findCorners(request.photo),
      };
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
      self.postMessage(response);
      return;
    }
    if (request.kind === "recolor") {
      const colors = readColors(request.light, request.colorKey);
      const response: VisionResponse = {
        id,
        ok: true,
        kind: "recolor",
        colors,
        map: buildLevel(colors),
      };
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
      self.postMessage(response);
      return;
    }
    const { page, light, colorKey, colors, doubts } = readPageColors(
      request.photo,
      request.corners,
    );
    const response: VisionResponse = {
      id,
      ok: true,
      kind: "read",
      page,
      light,
      colorKey,
      colors,
      doubts,
      map: buildLevel(colors),
    };
    // The pages are big, so move them instead of copying; the maps are small.
    self.postMessage(response, [page.data.buffer, light.data.buffer]);
  } catch (error) {
    const response: VisionResponse = { id, ok: false, error: String(error) };
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
    self.postMessage(response);
  }
});
