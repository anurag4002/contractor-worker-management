import { useState, useEffect, useCallback } from "react";
import {
  useInViewObserver,
  usePrefersReducedMotion,
} from "../../hooks/useInViewObserver";
import useCountUp from "../../hooks/useCountUp";

const formatCount = (value, decimals, prefix, suffix) => {
  const num = Number(value);
  const formatted = decimals > 0 ? num.toFixed(decimals) : Math.floor(num).toLocaleString();
  return `${prefix}${formatted}${suffix}`;
};

export const AnimatedStat = ({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = 1600,
  delay = 0,
  formatter = null,
}) => {
  const [ref, isInView] = useInViewObserver({ threshold: 0.3, once: true });
  const shouldReduceMotion = usePrefersReducedMotion();

  const active = isInView && !shouldReduceMotion;
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (active && !started) {
      const timer = setTimeout(() => setStarted(true), delay * 1000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [active, started, delay]);

  const countFormatter = useCallback(
    (val) => (formatter ? formatter(val) : formatCount(val, decimals, prefix, suffix)),
    [formatter, decimals, prefix, suffix]
  );

  const display = useCountUp(value, duration, started, countFormatter);

  return (
    <span
      ref={ref}
      style={{ fontVariantNumeric: "tabular-nums", display: "inline-block" }}
    >
      {shouldReduceMotion
        ? formatter
          ? formatter(value)
          : formatCount(value, decimals, prefix, suffix)
        : display}
    </span>
  );
};
