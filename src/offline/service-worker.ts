/**
 * The service worker that lets the installed app run offline, as source
 * text: the build writes it to `sw.js` with the list of built files, so it
 * stays plain JavaScript with no imports.
 *
 * It keeps every listed file in a cache named for this build. Each request
 * for one is answered from the cache first; a page load (navigation) with no
 * network gets the cached index page. A new build's cache replaces the old
 * one once the new worker takes over, which waits until every open tab of
 * the old build is closed: an open tab may still load its build's files
 * (like the vision worker), so the old cache must outlive it.
 */
export function serviceWorkerSource(files: readonly string[], version: string): string {
  return `// Built by Scribblecade's offline plugin (src/offline/service-worker.ts).
const CACHE = ${JSON.stringify(`scribblecade-${version}`)};
const FILES = ${JSON.stringify(["./", ...files])};

self.addEventListener("install", (event) => {
  event.waitUntil(
    // "reload" skips the browser's HTTP cache, so a just-deployed build never
    // caches the previous build's index page.
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("scribblecade-") && name !== CACHE)
            .map((name) => caches.delete(name)),
        ),
      ),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("./", { cacheName: CACHE })));
    return;
  }
  event.respondWith(
    caches.match(request, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(request)),
  );
});
`;
}

/** A short name for a build, from its file list, so each build gets its own cache. */
export function buildVersion(files: readonly string[]): string {
  let hash = 2_166_136_261;
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the app lib lacks toSorted
  for (const char of [...files].sort().join("\n")) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16_777_619) >>> 0;
  }
  return hash.toString(36);
}
