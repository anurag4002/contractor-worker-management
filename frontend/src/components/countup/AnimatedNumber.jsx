import { useRef, useState, useEffect } from "react";
import {
  useInViewObserver,
  usePrefersReducedMotion,
} from "../../hooks/useInViewObserver";

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

const formatValue = (value, format) => {
  if (format === "currency") {
    return `₹${new Intl.NumberFormat("en-IN").format(Math.round(value))}`;
  }
  return String(Math.round(value));
};

export const AnimatedNumber = ({
  value,
  format = "number",
  duration = 1400,
  delay = 0,
}) => {
  const [ref, isInView] = useInViewObserver({ threshold: 0.25, once: true });
  const shouldReduceMotion = usePrefersReducedMotion();
  const animationRef = useRef(null);
  const hasAnimated = useRef(false);

  const [display, setDisplay] = useState(() => formatValue(value, format));

  useEffect(() => {
    if (shouldReduceMotion || !isInView || hasAnimated.current) return undefined;

    const startAnimation = () => {
      if (hasAnimated.current) return;
      hasAnimated.current = true;

      const startTime = performance.now();
      const target = value;
      const formatter = (val) => formatValue(val, format);

      const animate = (timestamp) => {
        const elapsed = timestamp - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easedProgress = easeOutCubic(progress);
        const current = target * easedProgress;

        setDisplay(formatter(current));

        if (progress < 1) {
          animationRef.current = requestAnimationFrame(animate);
        } else {
          setDisplay(formatter(target));
          animationRef.current = null;
        }
      };

      animationRef.current = requestAnimationFrame(animate);
    };

    const timer = setTimeout(startAnimation, delay);

    return () => {
      clearTimeout(timer);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    };
  }, [shouldReduceMotion, isInView, value, duration, delay, format]);

  return (
    <span
      ref={ref}
      style={{ fontVariantNumeric: "tabular-nums", display: "inline-block" }}
    >
      {shouldReduceMotion ? formatValue(value, format) : display}
    </span>
  );
};
