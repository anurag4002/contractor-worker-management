import { useEffect, useRef, useState } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// Single shared passive scroll check for once-observers so fast scroll jumps
// or direct anchor navigations never leave elements above the viewport hidden.
const pendingScrollChecks = new Map();
let scrollRafId = null;
let scrollListenerAttached = false;

const runPendingScrollChecks = () => {
  scrollRafId = null;
  if (typeof window === "undefined") return;

  const viewportBottom = window.innerHeight || document.documentElement.clientHeight || 0;
  for (const [element, checkAndReveal] of Array.from(pendingScrollChecks.entries())) {
    if (!element.isConnected) {
      pendingScrollChecks.delete(element);
      continue;
    }
    const rect = element.getBoundingClientRect();
    if (rect.top < viewportBottom) {
      checkAndReveal();
    }
  }

  if (pendingScrollChecks.size === 0 && scrollListenerAttached) {
    window.removeEventListener("scroll", schedulePendingScrollChecks);
    window.removeEventListener("resize", schedulePendingScrollChecks);
    scrollListenerAttached = false;
  }
};

function schedulePendingScrollChecks() {
  if (scrollRafId !== null || typeof window === "undefined") return;
  scrollRafId = window.requestAnimationFrame(runPendingScrollChecks);
}

const registerScrollCheck = (element, onReveal) => {
  if (typeof window === "undefined") return;
  pendingScrollChecks.set(element, onReveal);

  if (!scrollListenerAttached) {
    window.addEventListener("scroll", schedulePendingScrollChecks, { passive: true });
    window.addEventListener("resize", schedulePendingScrollChecks, { passive: true });
    scrollListenerAttached = true;
  }
};

const unregisterScrollCheck = (element) => {
  pendingScrollChecks.delete(element);
  if (pendingScrollChecks.size === 0) {
    if (scrollRafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(scrollRafId);
      scrollRafId = null;
    }
    if (scrollListenerAttached && typeof window !== "undefined") {
      window.removeEventListener("scroll", schedulePendingScrollChecks);
      window.removeEventListener("resize", schedulePendingScrollChecks);
      scrollListenerAttached = false;
    }
  }
};

export const usePrefersReducedMotion = () => {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches
  );

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return undefined;
    }

    const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = (event) => setReduced(event.matches);
    mediaQuery.addEventListener("change", onChange);
    return () => mediaQuery.removeEventListener("change", onChange);
  }, []);

  return reduced;
};

export const useInViewObserver = ({
  threshold = 0.01,
  rootMargin = "0px",
  once = true,
} = {}) => {
  const ref = useRef(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;

    if (typeof IntersectionObserver === "undefined") {
      const frame = requestAnimationFrame(() => setIsInView(true));
      return () => cancelAnimationFrame(frame);
    }

    let observer;
    const revealOnce = () => {
      setIsInView(true);
      if (observer) {
        observer.disconnect();
      }
      unregisterScrollCheck(element);
    };

    try {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;

          const viewportBottom =
            entry.rootBounds?.bottom ??
            (typeof window !== "undefined" ? window.innerHeight : 0);
          const alreadyReached =
            entry.isIntersecting ||
            (once && entry.boundingClientRect.top < viewportBottom);

          if (alreadyReached) {
            if (once) {
              revealOnce();
            } else {
              setIsInView(true);
            }
          } else if (!once) {
            setIsInView(false);
          }
        },
        { threshold, rootMargin }
      );

      observer.observe(element);
    } catch {
      const frame = requestAnimationFrame(() => setIsInView(true));
      return () => cancelAnimationFrame(frame);
    }

    if (once) {
      registerScrollCheck(element, revealOnce);
    }

    return () => {
      if (observer) {
        observer.disconnect();
      }
      unregisterScrollCheck(element);
    };
  }, [threshold, rootMargin, once]);

  return [ref, isInView];
};
