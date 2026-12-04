import { findPageCorners } from "../vision/find-page";
import type { Corners } from "../vision/flatten";
import type { RgbaImage } from "../vision/image";
import { type ReadPage, readPage } from "../vision/read-level";
import type { VisionRequest, VisionResponse, VisionResult, VisionTask } from "../vision/worker";

/** Reading a page takes about a second; past this the worker is presumed gone. */
const TIMEOUT_MS = 15_000;

interface Waiter {
  resolve: (result: VisionResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Runs the vision pipeline in a Web Worker so the screen stays responsive.
 *
 * If the worker can't load (say, a stale tab after a redeploy), crashes, or
 * stops answering, the client gives up on it and works on the main thread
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
    this.worker.addEventListener("message", (event: MessageEvent<VisionResponse>) => {
      const response = event.data;
      const waiter = this.pending.get(response.id);
      if (!waiter) return;
      this.pending.delete(response.id);
      clearTimeout(waiter.timer);
      if (response.ok) waiter.resolve(response);
      else waiter.reject(new Error(response.error));
    });
    this.worker.addEventListener("error", (event) => {
      this.abandonWorker(new Error(event.message || "Vision worker failed"));
    });
  }

  /** Guesses the page's corners in `photo`; `null` if no page shows. */
  async findCorners(photo: RgbaImage): Promise<Corners | null> {
    const answer = await this.ask({ kind: "find", photo }, () => ({
      kind: "find",
      corners: findPageCorners(photo),
    }));
    return answer.kind === "find" ? answer.corners : null;
  }

  /**
   * Flattens the page inside `corners` and reads it into a level map. The
   * photo is copied, not moved.
   */
  async readPage(photo: RgbaImage, corners: Corners): Promise<ReadPage> {
    const answer = await this.ask({ kind: "read", photo, corners }, () => ({
      kind: "read",
      ...readPage(photo, corners),
    }));
    if (answer.kind !== "read") throw new Error("The worker answered the wrong question.");
    return { page: answer.page, evenPage: answer.evenPage, map: answer.map };
  }

  /** Gives `task` to the worker, or does it here with `here` if the worker is gone. */
  private async ask(task: VisionTask, here: () => VisionResult): Promise<VisionResult> {
    const worker = this.worker;
    if (!worker) return here();
    try {
      return await new Promise<VisionResult>((resolve, reject) => {
        const id = this.nextId++;
        const timer = setTimeout(() => {
          this.abandonWorker(new Error("Vision worker timed out"));
        }, TIMEOUT_MS);
        this.pending.set(id, { resolve, reject, timer });
        const request: VisionRequest = { ...task, id };
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
        worker.postMessage(request);
      });
    } catch (error) {
      if (this.worker) throw error;
      // The worker is gone; do the work here instead.
      console.error(error);
      return here();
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
