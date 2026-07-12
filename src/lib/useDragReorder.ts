import { useRef, useCallback } from "react";

/**
 * ponytail: touch drag-to-reorder for a vertical list. Moves the dragged row
 * via transform (lift + follow finger). As the finger crosses a neighbor's
 * midpoint, that neighbor live-shifts (translateY transition) to open/close
 * a gap — same feel as native drag-and-drop, no more "teleport on release".
 * On release, the dragged row animates into its final slot, then onReorder
 * fires (state update happens after the animation, avoiding a visual jump).
 */
const SHIFT_MS = 180;

export function useDragReorder(onReorder: (from: number, to: number) => void) {
  const drag = useRef<{
    container: HTMLElement;
    items: HTMLElement[];
    el: HTMLElement;
    from: number;
    current: number; // index the dragged item currently occupies
    startY: number;
    slotH: number; // distance between item tops, includes gap
    total: number;
  } | null>(null);

  const getHandlers = useCallback(
    (idx: number, total: number) => ({
      onTouchStart: (e: React.TouchEvent) => {
        const el = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-drag-item]");
        const container = el?.parentElement;
        if (!el || !container) return;
        const items = Array.from(container.querySelectorAll<HTMLElement>("[data-drag-item]"));
        const slotH = items.length > 1 ? items[1].offsetTop - items[0].offsetTop : el.offsetHeight;
        drag.current = {
          container,
          items,
          el,
          from: idx,
          current: idx,
          startY: e.touches[0].clientY,
          slotH,
          total,
        };
        el.style.zIndex = "30";
        el.style.boxShadow = "0 8px 24px rgba(0,0,0,0.25)";
        el.style.transition = "none";
      },
      onTouchMove: (e: React.TouchEvent) => {
        const d = drag.current;
        if (!d) return;
        e.preventDefault();
        const dy = e.touches[0].clientY - d.startY;
        d.el.style.transform = `translateY(${dy}px)`;

        const target = Math.max(0, Math.min(d.total - 1, d.from + Math.round(dy / d.slotH)));
        if (target !== d.current) {
          // Shift every item between the old and new slot to reveal the gap.
          for (let i = 0; i < d.items.length; i++) {
            if (i === d.from) continue;
            const inOldRange = i > Math.min(d.from, d.current) && i <= Math.max(d.from, d.current);
            const inNewRange = i > Math.min(d.from, target) && i <= Math.max(d.from, target);
            if (inOldRange === inNewRange) continue;
            const item = d.items[i];
            item.style.transition = `transform ${SHIFT_MS}ms ease`;
            item.style.transform = inNewRange
              ? `translateY(${target > d.from ? -d.slotH : d.slotH}px)`
              : "";
          }
          d.current = target;
        }
      },
      onTouchEnd: () => {
        const d = drag.current;
        if (!d) return;
        const { el, from, current, items, slotH } = d;
        drag.current = null;

        // Animate the dragged item into its final slot, then commit state.
        el.style.transition = `transform ${SHIFT_MS}ms ease`;
        el.style.transform = `translateY(${(current - from) * slotH}px)`;
        window.setTimeout(() => {
          el.style.transition = "";
          el.style.transform = "";
          el.style.zIndex = "";
          el.style.boxShadow = "";
          for (const item of items) {
            item.style.transition = "";
            item.style.transform = "";
          }
          if (current !== from) onReorder(from, current);
        }, SHIFT_MS);
      },
      onTouchCancel: () => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        d.el.style.transition = "";
        d.el.style.transform = "";
        d.el.style.zIndex = "";
        d.el.style.boxShadow = "";
        for (const item of d.items) {
          item.style.transition = "";
          item.style.transform = "";
        }
      },
    }),
    [onReorder],
  );

  return getHandlers;
}
