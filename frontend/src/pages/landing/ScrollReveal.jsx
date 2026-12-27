import {
  useInViewObserver,
  usePrefersReducedMotion,
} from "../../hooks/useInViewObserver";

export const ScrollReveal = ({
  children,
  delay = 0,
  threshold = 0.01,
  rootMargin = "0px 0px 40px 0px",
  fullHeight = false,
}) => {
  const [ref, isInView] = useInViewObserver({
    threshold,
    rootMargin,
    once: true,
  });
  const shouldReduceMotion = usePrefersReducedMotion();
  const visible = isInView || shouldReduceMotion;

  return (
    <div
      ref={ref}
      style={{
        height: fullHeight ? "100%" : undefined,
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(24px)",
        transition: shouldReduceMotion
          ? "none"
          : `opacity 0.5s ease-out ${delay}s, transform 0.5s ease-out ${delay}s`,
      }}
    >
      {children}
    </div>
  );
};
