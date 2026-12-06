import { type Doubt, findCorners } from "../vision/doubts";
import type { Corners } from "../vision/flatten";
import type { RgbaImage } from "../vision/image";
import type { LevelMap } from "../level/level-map";
import type { ColorKey } from "../vision/read-colors";
import { readColors } from "../vision/read-colors";
import { buildLevel, type PageColors, readPageColors } from "../vision/read-level";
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

  /**
   * Guesses the page's corners in `photo` (`null` if no page shows), and
   * why the guess may be wrong.
   */
  async findCorners(
    photo: RgbaImage,
  ): Promise<{ readonly corners: Corners | null; readonly doubts: readonly Doubt[] }> {
    const answer = await this.ask({ kind: "find", photo }, () => ({
      kind: "find",
      ...findCorners(photo),
    }));
    if (answer.kind !== "find") throw new Error("The worker answered the wrong question.");
    return { corners: answer.corners, doubts: answer.doubts };
  }

  /**
   * Flattens the page inside `corners`, finds its color key, reads its
   * colors and builds the level map. The photo is copied, not moved.
   */
  async readPage(
    photo: RgbaImage,
    corners: Corners,
  ): Promise<PageColors & { readonly map: LevelMap }> {
    const answer = await this.ask({ kind: "read", photo, corners }, () => {
      const read = readPageColors(photo, corners);
      return { kind: "read", ...read, map: buildLevel(read.colors) };
    });
    if (answer.kind !== "read") throw new Error("The worker answered the wrong question.");
    return answer;
  }

  /**
   * Reads the colors of an evened-out page again with `colorKey`, and builds
   * the level map. The page is copied, not moved.
   */
  async recolor(
    light: RgbaImage,
    colorKey: ColorKey,
  ): Promise<{ readonly colors: LevelMap; readonly map: LevelMap }> {
    const answer = await this.ask({ kind: "recolor", light, colorKey }, () => {
      const colors = readColors(light, colorKey);
      return { kind: "recolor", colors, map: buildLevel(colors) };
    });
    if (answer.kind !== "recolor") throw new Error("The worker answered the wrong question.");
    return answer;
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
