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

export const CountUp = ({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = 1500,
  delay = 0,
  shouldStart = false,
}) => {
  const [ref, isInView] = useInViewObserver({ threshold: 0.3, once: true });
  const shouldReduceMotion = usePrefersReducedMotion();

  const active = shouldStart && isInView;
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (active && !started) {
      const timer = setTimeout(() => setStarted(true), delay * 1000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [active, started, delay]);

  const formatter = useCallback(
    (val) => formatCount(val, decimals, prefix, suffix),
    [decimals, prefix, suffix]
  );
  const display = useCountUp(value, duration, started, formatter);

  return (
    <span
      ref={ref}
      style={{ fontVariantNumeric: "tabular-nums", display: "inline-block" }}
    >
      {shouldReduceMotion ? formatCount(value, decimals, prefix, suffix) : display}
    </span>
  );
};
