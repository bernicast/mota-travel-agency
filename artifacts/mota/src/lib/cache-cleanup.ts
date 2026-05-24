const MOTA_KEY_PREFIX = "mota_";

let cleanupRan = false;

function runCleanup(): void {
  if (cleanupRan) return;
  cleanupRan = true;

  try {
    const keysToRemove: string[] = [];

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(MOTA_KEY_PREFIX)) continue;

      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const entry = JSON.parse(raw) as { expiry?: number };
        if (typeof entry.expiry === "number" && Date.now() > entry.expiry) {
          keysToRemove.push(key);
        }
      } catch {
        // unparseable entry — leave it alone
      }
    }

    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // localStorage may be unavailable (private mode) — ignore
  }
}

export function scheduleCacheCleanup(): void {
  if (typeof window === "undefined") return;

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(() => runCleanup(), { timeout: 5000 });
  } else {
    setTimeout(runCleanup, 1000);
  }
}
