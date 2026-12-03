/// <reference lib="webworker" />
import { type Corners, flattenPage } from "./flatten";
import type { RgbaImage } from "./image";

/** A request to the vision worker. */
export interface FlattenRequest {
  readonly id: number;
  readonly photo: RgbaImage;
  readonly corners: Corners;
}

/** The worker's answer to one request. */
export type FlattenResponse =
  | { readonly id: number; readonly ok: true; readonly page: RgbaImage }
  | { readonly id: number; readonly ok: false; readonly error: string };

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener("message", (event: MessageEvent<FlattenRequest>) => {
  const { id, photo, corners } = event.data;
  try {
    const page = flattenPage(photo, corners);
    const response: FlattenResponse = { id, ok: true, page };
    self.postMessage(response, [page.data.buffer]);
  } catch (error) {
    const response: FlattenResponse = { id, ok: false, error: String(error) };
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
    self.postMessage(response);
  }
});
