import { LoaderCircle, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";

export function PullToRefresh({ onRefresh }: { onRefresh: () => Promise<unknown> }) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  useEffect(() => {
    let start: { x: number; y: number } | undefined;
    let distance = 0;
    const reset = () => {
      start = undefined;
      distance = 0;
      setPull(0);
    };
    const begin = (event: TouchEvent) => {
      reset();
      if (refreshing || window.scrollY > 0 || event.touches.length !== 1) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest(
        "input, textarea, select, .sheet-scrim, .bottom-nav, .collection-strip, .barcode-scanner-overlay, canvas",
      )) return;
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY };
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      if (event.touches.length !== 1 || window.scrollY > 0) return reset();
      const touch = event.touches[0];
      const delta = touch.clientY - start.y;
      const horizontal = Math.abs(touch.clientX - start.x);
      if (delta < -8 || (horizontal > 8 && horizontal > delta)) return reset();
      distance = Math.min(86, Math.max(0, delta) * 0.42);
      setPull(distance);
    };
    const end = () => {
      const shouldRefresh = distance >= 54 && !refreshing;
      reset();
      if (shouldRefresh) {
        setRefreshing(true);
        void refresh.current().finally(() => setRefreshing(false));
      }
    };
    document.addEventListener("touchstart", begin, { passive: true });
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", reset, { passive: true });
    return () => {
      document.removeEventListener("touchstart", begin);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", reset);
    };
  }, [refreshing]);

  return <div
    className={`pull-refresh ${pull > 2 ? "is-visible" : ""} ${refreshing ? "is-refreshing" : ""}`}
    role="status"
    aria-label={t(refreshing ? "Refreshing" : "Pull to refresh")}
    style={{ "--pull": `${refreshing ? 44 : pull}px` } as React.CSSProperties}
  >
    {refreshing
      ? <LoaderCircle className="spin" />
      : <RefreshCw style={{ transform: `rotate(${Math.min(180, pull * 3)}deg)` }} />}
  </div>;
}
