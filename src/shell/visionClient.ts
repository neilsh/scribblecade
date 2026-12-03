import type { Corners } from "../vision/flatten";
import type { RgbaImage } from "../vision/image";
import type { FlattenRequest, FlattenResponse } from "../vision/worker";

/** Runs the vision pipeline in a Web Worker so the screen stays responsive. */
export class VisionClient {
  private readonly worker = new Worker(new URL("../vision/worker.ts", import.meta.url), {
    type: "module",
  });
  private readonly pending = new Map<
    number,
    { resolve: (page: RgbaImage) => void; reject: (error: Error) => void }
  >();
  private nextId = 1;

  constructor() {
    this.worker.addEventListener("message", (event: MessageEvent<FlattenResponse>) => {
      const response = event.data;
      const waiter = this.pending.get(response.id);
      if (!waiter) return;
      this.pending.delete(response.id);
      if (response.ok) waiter.resolve(response.page);
      else waiter.reject(new Error(response.error));
    });
    this.worker.addEventListener("error", (event) => {
      const error = new Error(event.message || "Vision worker failed");
      for (const waiter of this.pending.values()) waiter.reject(error);
      this.pending.clear();
    });
  }

  /** Flattens the page inside `corners`. The photo is copied, not moved. */
  flatten(photo: RgbaImage, corners: Corners): Promise<RgbaImage> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const request: FlattenRequest = { id, photo, corners };
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
      this.worker.postMessage(request);
    });
  }
}
