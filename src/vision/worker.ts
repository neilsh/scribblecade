/// <reference lib="webworker" />
import type { Corners } from "./flatten";
import type { RgbaImage } from "./image";
import { type ReadPage, readPage } from "./read-level";

/** A request to the vision worker: read the page inside `corners`. */
export interface ReadPageRequest {
  readonly id: number;
  readonly photo: RgbaImage;
  readonly corners: Corners;
}

/** The worker's answer to one request. */
export type ReadPageResponse =
  | ({ readonly id: number; readonly ok: true } & ReadPage)
  | { readonly id: number; readonly ok: false; readonly error: string };

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener("message", (event: MessageEvent<ReadPageRequest>) => {
  const { id, photo, corners } = event.data;
  try {
    const { page, evenPage, map } = readPage(photo, corners);
    const response: ReadPageResponse = { id, ok: true, page, evenPage, map };
    // The pages are big, so move them instead of copying; the map is small.
    self.postMessage(response, [page.data.buffer, evenPage.data.buffer]);
  } catch (error) {
    const response: ReadPageResponse = { id, ok: false, error: String(error) };
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
    self.postMessage(response);
  }
});
