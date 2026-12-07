import { useEffect, type RefObject } from "react";

// A row of tabs that scrolls sideways on a phone. Two things the strip did not do on its own:
// - the current tab could sit cut off past the right edge (Học tập, the fourth of five class sections);
// - nothing showed that more tabs were hidden, other than a word cut in half.
// The strip scrolls the current tab into view (sideways only, so the page does not jump) and marks the edges that
// hide more tabs with data-more-start / data-more-end, which the CSS fades.
export function useScrollStrip(
  ref: RefObject<HTMLElement | null>,
  key: unknown,
) {
  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const current = strip.querySelector<HTMLElement>('[aria-current="page"]');
    if (current) {
      const box = strip.getBoundingClientRect();
      const tab = current.getBoundingClientRect();
      const margin = 24;
      if (tab.left < box.left + margin)
        strip.scrollLeft -= box.left + margin - tab.left;
      else if (tab.right > box.right - margin)
        strip.scrollLeft += tab.right - (box.right - margin);
    }
    const mark = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      strip.toggleAttribute("data-more-start", strip.scrollLeft > 1);
      strip.toggleAttribute("data-more-end", strip.scrollLeft < max - 1);
    };
    mark();
    strip.addEventListener("scroll", mark, { passive: true });
    const resize = new ResizeObserver(mark);
    resize.observe(strip);
    return () => {
      strip.removeEventListener("scroll", mark);
      resize.disconnect();
    };
  }, [ref, key]);
}
