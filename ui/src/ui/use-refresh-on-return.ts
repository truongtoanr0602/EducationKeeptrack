import { useEffect, useRef } from "react";

/**
 * Reloads a screen's data when the teacher comes back to the tab (from Zalo, the bank app, another tab) after at
 * least `after` ms away. It replaces the "Tải lại …" buttons: the figures are fresh without asking for them.
 */
export function useRefreshOnReturn(refresh: () => unknown, after = 15_000) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    let hiddenAt = document.visibilityState === "hidden" ? Date.now() : 0;
    const change = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt >= after) void latest.current();
      hiddenAt = 0;
    };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, [after]);
}
