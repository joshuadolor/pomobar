import { useEffect, useRef } from "react";
import type { PomobarApi } from "@shared/ipc";

interface VideoPanelProps {
  api: PomobarApi;
  visible: boolean;
}

/**
 * Placeholder for the main-process YouTube view. The real page is a native
 * WebContentsView layered on top of this box, so the element only needs to
 * report its rect (and its visibility) over IPC.
 */
export function VideoPanel({ api, visible }: VideoPanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!visible) {
      api.player.setVisible(false);
      api.window.setExpanded(false);
      return;
    }

    const element = ref.current;
    api.window.setExpanded(true);
    api.player.setVisible(true);
    if (element === null) return;

    let frame = 0;
    let last = "";

    const send = (): void => {
      frame = 0;
      const node = ref.current;
      if (node === null) {
        api.player.setVisible(false);
        return;
      }
      const rect = node.getBoundingClientRect();
      const next = {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
      const key = `${next.x},${next.y},${next.width},${next.height}`;
      if (key === last) return;
      last = key;
      api.player.setBounds(next);
    };

    const schedule = (): void => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(send);
    };

    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    schedule();
    // The window resize may not have reached the renderer yet when the first
    // frame runs, so re-measure once the expanded bounds have settled.
    const settle = window.setTimeout(schedule, 120);

    return () => {
      window.clearTimeout(settle);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      if (frame !== 0) window.cancelAnimationFrame(frame);
      api.player.setVisible(false);
      api.window.setExpanded(false);
    };
  }, [api, visible]);

  if (!visible) return null;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="flex w-full shrink-0 items-center justify-center overflow-hidden rounded-[14px] border border-line bg-input"
      style={{ aspectRatio: "16 / 9", maxHeight: 200 }}
    >
      <span className="text-[10px] font-medium tracking-[0.12em] text-faint uppercase">
        YouTube
      </span>
    </div>
  );
}
