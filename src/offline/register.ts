/**
 * Registers the offline service worker in a built site, so the installed app
 * opens with no network. Not in the dev server, where it would serve stale
 * files. A browser without service workers simply stays online-only.
 */
export function registerOffline(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch((error: unknown) => {
    console.warn("Couldn't set up playing offline:", error);
  });
}
