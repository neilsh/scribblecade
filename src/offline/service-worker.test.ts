import { describe, expect, it } from "vitest";
import { buildVersion, serviceWorkerSource } from "./service-worker";

describe("the offline service worker", () => {
  it("caches the index page and every built file under the build's name", () => {
    const source = serviceWorkerSource(["assets/index-abc.js", "icon.svg"], "v1");
    expect(source).toContain('const CACHE = "scribblecade-v1";');
    expect(source).toContain('const FILES = ["./","assets/index-abc.js","icon.svg"];');
  });

  it("is valid JavaScript", () => {
    // oxlint-disable-next-line typescript/no-implied-eval -- only parses the generated source, never runs it
    expect(() => new Function(serviceWorkerSource(["a.js"], "v1"))).not.toThrow();
  });

  it("names a build by its files, whatever their order", () => {
    expect(buildVersion(["a.js", "b.css"])).toBe(buildVersion(["b.css", "a.js"]));
    expect(buildVersion(["a.js"])).not.toBe(buildVersion(["a2.js"]));
  });
});
