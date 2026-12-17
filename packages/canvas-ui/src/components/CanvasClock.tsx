import { useEffect, useRef, useState } from "react";

const timeFormat = new Intl.DateTimeFormat("es", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});
const dateFormat = new Intl.DateTimeFormat("es", {
  weekday: "long", day: "numeric", month: "long"
});

// Each numeral occupies a 74 × 182 cell, keeping the clock stable at minute changes.
const numerals = [
  "M37 1Q72 1 72 47V135Q72 181 37 181T2 135V47Q2 1 37 1ZM37 30Q30 30 30 41V141Q30 152 37 152T44 141V41Q44 30 37 30Z",
  "M10 24Q26 21 28 4H58V151H71V179H6V151H28V52L10 57Z",
  "M3 46Q4 1 37 1Q71 1 71 42Q71 62 61 86L33 151H71V179H3V155L36 74Q43 55 43 40Q43 29 36 29Q28 29 28 51Z",
  "M3 46Q3 1 37 1Q71 1 71 44Q71 81 54 87Q72 94 72 133Q72 181 36 181Q2 181 2 137L29 132Q29 153 37 153Q45 153 45 130Q45 102 31 102H24V75H31Q44 75 44 49Q44 29 37 29Q29 29 29 51Z",
  "M2 115L38 4H65V115H73V141H65V179H38V141H2ZM23 115H38V55Z",
  "M6 4H69V31H31L30 70Q36 63 46 63Q72 63 72 110V134Q72 181 37 181Q2 181 2 138L29 133Q29 153 37 153Q45 153 45 135V110Q45 91 37 91Q30 91 29 104H3Z",
  "M71 40L45 45Q45 28 37 28Q29 28 29 47V75Q35 66 46 66Q72 66 72 113V135Q72 181 37 181Q2 181 2 132V53Q2 1 38 1Q69 1 71 40ZM37 93Q29 93 29 110V137Q29 154 37 154Q45 154 45 137V110Q45 93 37 93Z",
  "M2 4H72V30L35 179H5L44 32H2Z",
  "M37 1Q71 1 71 46Q71 78 56 87Q72 97 72 133Q72 181 37 181T2 133Q2 97 18 87Q3 78 3 46Q3 1 37 1ZM37 27Q30 27 30 49T37 71T44 49T37 27ZM37 102Q29 102 29 128T37 154T45 128T37 102Z",
  "M3 142L29 137Q29 154 37 154Q45 154 45 135V107Q39 116 28 116Q2 116 2 69V47Q2 1 37 1Q72 1 72 50V129Q72 181 36 181Q5 181 3 142ZM37 89Q45 89 45 72V45Q45 28 37 28Q29 28 29 45V72Q29 89 37 89Z"
];

export function CanvasClock() {
  const clock = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => new Date());
  const [compact, setCompact] = useState(false);

  // Keep the time out of the dock's path, including long status messages.
  useEffect(() => {
    const el = clock.current;
    const dock = el?.closest(".rq-shell")?.querySelector(".rq-dock-top");
    const time = el?.querySelector("time b");
    if (!compact || !el || !dock || !time) return;
    const measure = () => {
      el.style.visibility = dock.getBoundingClientRect().right + 8 > time.getBoundingClientRect().left
        ? "hidden" : "";
    };
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    observer.observe(time);
    window.addEventListener("resize", measure);
    el.addEventListener("transitionend", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      el.removeEventListener("transitionend", measure);
      el.style.visibility = "";
    };
  }, [compact]);

  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      setNow(new Date());
      timer = window.setTimeout(refresh, 60000 - Date.now() % 60000 + 20);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    const root = clock.current?.closest(".react-flow");
    const layer = root?.querySelector(".react-flow__nodes");
    if (!root || !layer) return;
    const visible = new Set<Element>();
    const tracked = new Set<Element>();
    // Observe the stationary wrapper so the entrance effect cannot retrigger itself.
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const node = entry.target;
        if (!tracked.has(node)) continue;
        const inside = entry.isIntersecting && entry.intersectionRect.width > 0 &&
          entry.intersectionRect.height > 0;
        if (inside) visible.add(node);
        else visible.delete(node);
        if (inside && !node.hasAttribute("data-rq-in-view")) node.setAttribute("data-rq-in-view", "");
      }
      setCompact(visible.size > 0);
    }, { root, threshold: [0, 0.000001] });
    function sync() {
      for (const node of tracked) {
        if (!layer?.contains(node)) {
          observer.unobserve(node);
          tracked.delete(node);
          visible.delete(node);
        }
      }
      layer?.querySelectorAll(".react-flow__node").forEach(node => {
        if (tracked.has(node)) return;
        tracked.add(node);
        observer.observe(node);
      });
      setCompact(visible.size > 0);
    }
    const changes = new MutationObserver(sync);
    changes.observe(layer, { childList: true });
    sync();
    return () => {
      changes.disconnect();
      observer.disconnect();
    };
  }, []);

  const value = timeFormat.format(now);
  return (
    <div ref={clock} className="rq-clock" data-compact={compact}>
      <time dateTime={now.toISOString()} aria-label={value}>
        <svg viewBox="0 0 366 184" aria-hidden="true" fill="currentColor">
          {[0, 1, 3, 4].map((index, slot) => (
            <path key={slot} transform={`translate(${[2, 80, 212, 290][slot]} 1)`}
              d={numerals[Number(value[index])]} className={slot < 2 ? "rq-hours" : undefined}
              fillRule="evenodd" stroke="currentColor" strokeLinejoin="round" strokeWidth="3" />
          ))}
          <circle cx="183" cy="46" r="18" />
          <circle cx="183" cy="138" r="18" />
        </svg>
        <b>{value}</b>

      </time>
      <span>{dateFormat.format(now)}</span>
    </div>
  );
}
