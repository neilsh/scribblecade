const DAY_MS = 24 * 60 * 60 * 1000;

/** The start of `d`'s day, in local time. */
function midnight(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * When a level was last saved, in a kid's words: "Today", "Yesterday", or
 * a short date like "Dec 3" (with the year when it isn't this year).
 */
export function savedWhen(savedAt: number, now: number, locale?: string): string {
  const then = new Date(savedAt);
  const today = new Date(now);
  const days = Math.round((midnight(today) - midnight(then)) / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return then.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    ...(then.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}
