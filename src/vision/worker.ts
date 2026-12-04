/// <reference lib="webworker" />
import { findPageCorners } from "./find-page";
import type { Corners } from "./flatten";
import type { RgbaImage } from "./image";
import { type ReadPage, readPage } from "./read-level";

/** Work for the vision worker: find the page's corners, or read the page inside them. */
export type VisionTask =
  | { readonly kind: "find"; readonly photo: RgbaImage }
  | { readonly kind: "read"; readonly photo: RgbaImage; readonly corners: Corners };

/** A task sent to the worker, with an id its answer carries back. */
export type VisionRequest = VisionTask & { readonly id: number };

/** What a task gives. */
export type VisionResult =
  | { readonly kind: "find"; readonly corners: Corners | null }
  | ({ readonly kind: "read" } & ReadPage);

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
        corners: findPageCorners(request.photo),
      };
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
      self.postMessage(response);
      return;
    }
    const { page, evenPage, map } = readPage(request.photo, request.corners);
    const response: VisionResponse = { id, ok: true, kind: "read", page, evenPage, map };
    // The pages are big, so move them instead of copying; the map is small.
    self.postMessage(response, [page.data.buffer, evenPage.data.buffer]);
  } catch (error) {
    const response: VisionResponse = { id, ok: false, error: String(error) };
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
    self.postMessage(response);
  }
});
