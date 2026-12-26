import {
  useInViewObserver,
  usePrefersReducedMotion,
} from "../../hooks/useInViewObserver";

export const ScrollReveal = ({ children, delay = 0 }) => {
  const [ref, isInView] = useInViewObserver({ threshold: 0.12, once: true });
  const shouldReduceMotion = usePrefersReducedMotion();
  const visible = isInView || shouldReduceMotion;

  return (
    <div
      ref={ref}
      style={{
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
