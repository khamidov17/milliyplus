import { useSyncExternalStore } from "react";

export type ProductMode = "b2c" | "b2b";

/**
 * The server gates every B2B/superadmin route on PRODUCT_MODE
 * (src/server/app.ts). The client has to agree with it, and an unknown answer
 * must mean b2c: a missing or unreachable config can never be the reason a
 * student is shown a teacher or center-admin surface. Only an explicit "b2b"
 * from GET /api/auth/config widens the app.
 */
let mode: ProductMode = "b2c";
let requested = false;
const listeners = new Set<() => void>();

async function loadProductMode(): Promise<void> {
  try {
    const res = await fetch("/api/auth/config", { cache: "no-store" });
    if (!res.ok) return;
    const cfg = (await res.json()) as { productMode?: unknown; mode?: unknown } | null;
    const reported = cfg?.productMode ?? cfg?.mode;
    if (reported === "b2b") {
      mode = "b2b";
      listeners.forEach((listener) => listener());
    }
  } catch {
    // Unreachable config: stay in the restrictive mode rather than guessing.
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!requested) {
    requested = true;
    void loadProductMode();
  }
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): ProductMode => mode;

export const useProductMode = (): ProductMode => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

export const useIsB2C = (): boolean => useProductMode() === "b2c";
