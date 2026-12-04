import type { Corners } from "../vision/flatten";
import type { RgbaImage } from "../vision/image";
import { type ReadPage, readPage } from "../vision/read-level";
import type { ReadPageRequest, ReadPageResponse } from "../vision/worker";

/** Reading a page takes about a second; past this the worker is presumed gone. */
const TIMEOUT_MS = 15_000;

interface Waiter {
  resolve: (result: ReadPage) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Runs the vision pipeline in a Web Worker so the screen stays responsive.
 *
 * If the worker can't load (say, a stale tab after a redeploy), crashes, or
 * stops answering, the client gives up on it and reads on the main thread
 * instead, so the kid never gets stuck waiting.
 */
export class VisionClient {
  private worker: Worker | undefined;
  private readonly pending = new Map<number, Waiter>();
  private nextId = 1;

  constructor() {
    try {
      this.worker = new Worker(new URL("../vision/worker.ts", import.meta.url), {
        type: "module",
      });
    } catch (error) {
      console.error(error);
      return;
    }
    this.worker.addEventListener("message", (event: MessageEvent<ReadPageResponse>) => {
      const response = event.data;
      const waiter = this.pending.get(response.id);
      if (!waiter) return;
      this.pending.delete(response.id);
      clearTimeout(waiter.timer);
      if (response.ok) {
        waiter.resolve({ page: response.page, evenPage: response.evenPage, map: response.map });
      } else waiter.reject(new Error(response.error));
    });
    this.worker.addEventListener("error", (event) => {
      this.abandonWorker(new Error(event.message || "Vision worker failed"));
    });
  }

  /**
   * Flattens the page inside `corners` and reads it into a level map. The
   * photo is copied, not moved.
   */
  async readPage(photo: RgbaImage, corners: Corners): Promise<ReadPage> {
    const worker = this.worker;
    if (!worker) return readPage(photo, corners);
    try {
      return await new Promise<ReadPage>((resolve, reject) => {
        const id = this.nextId++;
        const timer = setTimeout(() => {
          this.abandonWorker(new Error("Vision worker timed out"));
        }, TIMEOUT_MS);
        this.pending.set(id, { resolve, reject, timer });
        const request: ReadPageRequest = { id, photo, corners };
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
        worker.postMessage(request);
      });
    } catch (error) {
      if (this.worker) throw error;
      // The worker is gone; do the work here instead.
      console.error(error);
      return readPage(photo, corners);
    }
  }

  /** Stops using the worker and fails everything still waiting on it. */
  private abandonWorker(error: Error): void {
    console.error(error);
    this.worker?.terminate();
    this.worker = undefined;
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.pending.clear();
  }
}
