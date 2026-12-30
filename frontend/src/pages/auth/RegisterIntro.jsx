import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, useAnimation } from "framer-motion";
import { FiCheckCircle } from "react-icons/fi";

import {
  BrandGroup,
  LogoIcon,
  LogoText,
  StepsSection,
  StepsConnector,
  DashboardPreview,
  DashboardPreviewTitle,
  DashboardStats,
  DashboardStat,
  DashboardStatLabel,
  DashboardStatValue,
} from "./Register.style";

import useCountUp from "../../hooks/useCountUp";

/* ============================================================
   ANIMATION VARIANTS
   ============================================================ */

const reducedMotionQuery = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
);

const headingCharVariants = {
  hidden: { opacity: 0, y: 10, filter: "blur(4px)" },
  visible: { opacity: 1, y: 0, filter: "blur(0px)" },
};

const headingContainerVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.045, delayChildren: 0.1 },
  },
};

const descriptionVariants = {
  hidden: { opacity: 0, y: -15, filter: "blur(3px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.7, ease: "easeOut" },
  },
};

const featureItemVariants = {
  hidden: { opacity: 0, x: -14 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.45, ease: "easeOut" },
  },
};

const checkIconVariants = {
  hidden: { opacity: 0, scale: 0.5 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.35, ease: "backOut(1.4)" },
  },
};

const stepContainerVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.18, delayChildren: 0.05 },
  },
};

const stepNumberVariants = {
  hidden: { opacity: 0, scale: 0.75 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.4, ease: "backOut(1.5)" },
  },
};

const stepContentVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: "easeOut" },
  },
};

const dashboardPreviewVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.6, ease: "easeOut" },
  },
};

/* ============================================================
   HELPERS
   ============================================================ */

const splitIntoWords = (text, lineIndex) => {
  const words = [];
  let currentWord = "";

  for (const char of text) {
    if (char === " ") {
      if (currentWord) words.push(currentWord);
      currentWord = "";
    } else {
      currentWord += char;
    }
  }
  if (currentWord) words.push(currentWord);

  return words.map((word, wordIndex) => ({
    id: `heading-line-${lineIndex}-word-${wordIndex}`,
    chars: [
      ...word.split("").map((char, charIndex) => ({
        id: `heading-line-${lineIndex}-word-${wordIndex}-char-${charIndex}`,
        char,
      })),
      ...(wordIndex < words.length - 1
        ? [{ id: `heading-line-${lineIndex}-word-${wordIndex}-space`, char: "\u00A0" }]
        : []),
    ],
  }));
};

const HEADING_LINES = ["Build Your Workforce", "Management Workspace"];

const FEATURES = [
  "Manage workers and workforce records",
  "Track daily attendance across all sites",
  "Manage site assignments and worker allocation",
  "Simplify payroll and payment tracking",
];

const ONBOARDING_STEPS = [
  {
    number: "01",
    title: "Create your administrator account",
    desc: "Fill in your account details below.",
  },
  {
    number: "02",
    title: "Add your organization details",
    desc: "Configure your workspace settings.",
  },
  {
    number: "03",
    title: "Start managing your workforce",
    desc: "Access your dashboard and begin.",
  },
];

const useReducedMotion = () => {
  const [reduced, setReduced] = useState(() => reducedMotionQuery.matches);

  useEffect(() => {
    const handler = (e) => setReduced(e.matches);
    reducedMotionQuery.addEventListener("change", handler);
    return () => reducedMotionQuery.removeEventListener("change", handler);
  }, []);

  return reduced;
};

const useWindowWidth = () => {
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 0));
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => setWidth(window.innerWidth);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);
  return width;
};

/* ============================================================
   ANIMATED HEADING
   ============================================================ */

const AnimatedHeading = ({ animate, loop }) => {
  const headingLines = useMemo(
    () => HEADING_LINES.map((line, lineIdx) => splitIntoWords(line, lineIdx)),
    []
  );
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion || !loop) return;

    let mounted = true;

    const runOnce = async () => {
      await animate.start("visible");
      if (!mounted) return;
    };

    runOnce();

    return () => {
      mounted = false;
      animate.stop();
    };
  }, [loop, animate, reducedMotion]);

  if (reducedMotion) {
    return (
      <div style={{ display: "block", maxWidth: "100%" }}>
        {headingLines.map((words, lineIdx) => (
          <div
            key={lineIdx}
            style={{
              display: "block",
              whiteSpace: "normal",
              wordBreak: "normal",
              overflowWrap: "break-word",
              font: "inherit",
              fontWeight: 800,
              fontSize: "clamp(1.5rem, 5.5vw, 2.8rem)",
              lineHeight: 1.18,
              color: "var(--text)",
              maxWidth: "100%",
            }}
          >
            {words.map((word) => (
              <span key={word.id} style={{ display: "inline-block", whiteSpace: "nowrap" }}>
                {word.chars.map(({ id, char }) => (
                  <span key={id} style={{ display: "inline-block", whiteSpace: "pre" }}>{char}</span>
                ))}
              </span>
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <motion.div
      variants={headingContainerVariants}
      initial="hidden"
      animate={animate}
      style={{ display: "block", maxWidth: "100%" }}
    >
      {headingLines.map((words, lineIdx) => (
        <div
          key={lineIdx}
          style={{
            display: "block",
            whiteSpace: "normal",
            wordBreak: "normal",
            overflowWrap: "break-word",
            font: "inherit",
            fontWeight: 800,
            fontSize: "clamp(1.5rem, 5.5vw, 2.8rem)",
            lineHeight: 1.18,
            color: "var(--text)",
            maxWidth: "100%",
          }}
        >
          {words.map((word) => (
            <span key={word.id} style={{ display: "inline-block", whiteSpace: "nowrap" }}>
              {word.chars.map(({ id, char }) => (
                <motion.span
                  key={id}
                  variants={headingCharVariants}
                  style={{ display: "inline-block", whiteSpace: "pre" }}
                >
                  {char}
                </motion.span>
              ))}
            </span>
          ))}
        </div>
      ))}
    </motion.div>
  );
};

/* ============================================================
   ANIMATED DESCRIPTION
   ============================================================ */

const AnimatedDescription = ({ animate }) => {
  if (animate === "hidden") {
    return (
      <p
        style={{
          margin: "0 0 1.85rem",
          maxWidth: "36rem",
          fontSize: "1rem",
          lineHeight: 1.65,
          color: "var(--text-secondary)",
          opacity: 0,
          transform: "translateY(-15px)",
          filter: "blur(3px)",
        }}
      >
        Create your administrator account and start managing workers,
        attendance, sites, and payroll from one centralized platform.
      </p>
    );
  }

  return (
    <motion.p
      variants={descriptionVariants}
      initial="hidden"
      animate={animate}
      style={{
        margin: "0 0 1.85rem",
        maxWidth: "36rem",
        fontSize: "1rem",
        lineHeight: 1.65,
        color: "var(--text-secondary)",
      }}
    >
      Create your administrator account and start managing workers,
      attendance, sites, and payroll from one centralized platform.
    </motion.p>
  );
};

/* ============================================================
   ANIMATED FEATURE ITEM
   ============================================================ */

const AnimatedFeatureItem = ({ text, animate }) => {
  if (animate === "hidden") {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.7rem",
          fontSize: "0.95rem",
          color: "var(--text-secondary)",
          opacity: 0,
          transform: "translateX(-14px)",
        }}
      >
        <FiCheckCircle
          style={{ color: "var(--success)", fontSize: "1.2rem", flexShrink: 0 }}
        />
        {text}
      </div>
    );
  }

  return (
    <motion.div variants={featureItemVariants} initial="hidden" animate={animate}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.7rem",
          fontSize: "0.95rem",
          color: "var(--text-secondary)",
        }}
      >
        <motion.span variants={checkIconVariants} initial="hidden" animate={animate}>
          <FiCheckCircle
            style={{ color: "var(--success)", fontSize: "1.2rem", flexShrink: 0 }}
          />
        </motion.span>
        {text}
      </div>
    </motion.div>
  );
};

/* ============================================================
   ANIMATED FEATURE LIST
   ============================================================ */

const AnimatedFeatureList = ({ visibleCount }) => {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "0.85rem",
        marginBottom: "2rem",
      }}
    >
      {FEATURES.map((text, i) => (
        <AnimatedFeatureItem
          key={text}
          text={text}
          animate={i < visibleCount ? "visible" : "hidden"}
        />
      ))}
    </div>
  );
};

/* ============================================================
   TRAVELING LIGHT
   ============================================================ */

const TravelingLight = ({ step, containerRef }) => {
  const reducedMotion = useReducedMotion();
  const [position, setPosition] = useState({ top: 0 });

  useEffect(() => {
    if (!containerRef.current || reducedMotion || step < 0) return;

    const measure = () => {
      const stepEls = containerRef.current.querySelectorAll("[data-step]");
      const stepEl = stepEls[step];
      if (stepEl) {
        const rect = stepEl.getBoundingClientRect();
        const containerRect = containerRef.current.getBoundingClientRect();
        setPosition({
          top: rect.top - containerRect.top + rect.height * 0.15,
        });
      }
    };

    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step, reducedMotion, containerRef]);

  if (reducedMotion) return null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.5 }}
      animate={
        step < 0
          ? { opacity: 0, scale: 0.5 }
          : { opacity: 1, scale: 1, top: position.top }
      }
      transition={{ duration: 0.7, ease: "easeInOut" }}
      style={{
        position: "absolute",
        left: "0.85rem",
        width: "0.5rem",
        height: "0.5rem",
        borderRadius: "50%",
        background: "#60a5fa",
        boxShadow: "0 0 8px #3b82f6, 0 0 18px rgba(59,130,246,0.45)",
        zIndex: 3,
        pointerEvents: "none",
      }}
    />
  );
};

/* ============================================================
   ANIMATED STEP
   ============================================================ */

const AnimatedStep = ({ stepData, index, animate, width }) => {
  const isMobile = width <= 768;

  if (animate === "hidden") {
    return (
      <div
        data-step={index}
        style={{
          position: "relative",
          paddingLeft: isMobile ? "0" : "2.6rem",
          paddingBottom: "1.15rem",
          opacity: 0,
          transform: "translateX(-10px)",
        }}
      >
        <span
          style={{
            position: isMobile ? "static" : "absolute",
            left: isMobile ? "0" : "0.3rem",
            top: isMobile ? "0" : "0.1rem",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "2rem",
            height: "2rem",
            borderRadius: "0.6rem",
            background: "var(--primary-light)",
            color: "var(--primary)",
            fontSize: "0.85rem",
            fontWeight: 700,
            zIndex: 2,
            marginBottom: isMobile ? "0.3rem" : "0",
          }}
        >
          {stepData.number}
        </span>
        <div>
          <span
            style={{
              display: "block",
              fontSize: "0.95rem",
              fontWeight: 600,
              color: "var(--text)",
            }}
          >
            {stepData.title}
          </span>
          <span
            style={{
              marginTop: "0.15rem",
              display: "block",
              fontSize: "0.82rem",
              color: "var(--text-secondary)",
            }}
          >
            {stepData.desc}
          </span>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      variants={stepContainerVariants}
      initial="hidden"
      animate={animate}
      data-step={index}
      style={{
        position: "relative",
        paddingLeft: isMobile ? "0" : "2.6rem",
        paddingBottom: "1.15rem",
      }}
    >
      <motion.span variants={stepNumberVariants}>
        <span
          style={{
            position: isMobile ? "static" : "absolute",
            left: isMobile ? "0" : "0.3rem",
            top: isMobile ? "0" : "0.1rem",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "2rem",
            height: "2rem",
            borderRadius: "0.6rem",
            background: "var(--primary-light)",
            color: "var(--primary)",
            fontSize: "0.85rem",
            fontWeight: 700,
            zIndex: 2,
            marginBottom: isMobile ? "0.3rem" : "0",
          }}
        >
          {stepData.number}
        </span>
      </motion.span>
      <div>
        <motion.span variants={stepContentVariants}>
          <span
            style={{
              display: "block",
              fontSize: "0.95rem",
              fontWeight: 600,
              color: "var(--text)",
            }}
          >
            {stepData.title}
          </span>
        </motion.span>
        <motion.span variants={stepContentVariants}>
          <span
            style={{
              marginTop: "0.15rem",
              display: "block",
              fontSize: "0.82rem",
              color: "var(--text-secondary)",
            }}
          >
            {stepData.desc}
          </span>
        </motion.span>
      </div>
    </motion.div>
  );
};

/* ============================================================
   ANIMATED STEPS
   ============================================================ */

const AnimatedSteps = ({ visibleCount }) => {
  const reducedMotion = useReducedMotion();
  const containerRef = useRef(null);
  const width = useWindowWidth();
  const connectorProgress =
    visibleCount >= ONBOARDING_STEPS.length
      ? 1
      : visibleCount > 0
        ? visibleCount / ONBOARDING_STEPS.length
        : 0;

  const connector = (
    <StepsConnector $progress={connectorProgress}>
      <motion.div
        initial={false}
        animate={{ scaleY: connectorProgress }}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "100%",
          background: "var(--primary)",
          borderRadius: "2px",
          transformOrigin: "top",
        }}
      />
    </StepsConnector>
  );

  if (reducedMotion) {
    return (
      <StepsSection ref={containerRef} aria-label="Registration overview">
        {connector}
        {ONBOARDING_STEPS.map((step, i) => (
          <AnimatedStep key={i} stepData={step} index={i} animate="visible" width={width} />
        ))}
      </StepsSection>
    );
  }

  return (
    <StepsSection ref={containerRef} aria-label="Registration overview">
      {connector}
      <TravelingLight step={visibleCount > 0 ? visibleCount - 1 : -1} containerRef={containerRef} />
      {ONBOARDING_STEPS.map((step, i) => (
        <AnimatedStep
          key={i}
          stepData={step}
          index={i}
          animate={i < visibleCount ? "visible" : "hidden"}
          width={width}
        />
      ))}
    </StepsSection>
  );
};

/* ============================================================
   ANIMATED STAT
   ============================================================ */

const AnimatedStat = ({ label, value, duration, delay, popDelay, labelDelay, isCurrency }) => {
  const [started, setStarted] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (started) return;
    const timer = setTimeout(() => setStarted(true), delay || 0);
    return () => clearTimeout(timer);
  }, [delay, started]);

  const formatter = useCallback(
    isCurrency
      ? (v) => `₹${Number(Math.round(v)).toLocaleString("en-IN")}`
      : (v) => String(Math.round(v)),
    [isCurrency]
  );

  const display = useCountUp(value, duration, started, formatter);

  if (shouldReduceMotion) {
    return (
      <DashboardStat>
        <DashboardStatLabel $labelDelay={labelDelay}>{label}</DashboardStatLabel>
        <DashboardStatValue $popDelay={popDelay}>{display}</DashboardStatValue>
      </DashboardStat>
    );
  }

  return (
    <motion.div
      animate={{ y: [0, -6, 0] }}
      transition={{
        duration: 3,
        delay: (delay || 0) / 1000,
        repeat: Infinity,
        ease: "easeInOut",
      }}
    >
      <DashboardStat>
        <DashboardStatLabel $labelDelay={labelDelay}>{label}</DashboardStatLabel>
        <DashboardStatValue $popDelay={popDelay}>{display}</DashboardStatValue>
      </DashboardStat>
    </motion.div>
  );
};

/* ============================================================
   MAIN EXPORT
   ============================================================ */

const RegisterIntro = ({ onIntroComplete }) => {
  const headingControls = useAnimation();
  const [phase, setPhase] = useState(0);
  const [visibleFeatures, setVisibleFeatures] = useState(0);
  const [visibleSteps, setVisibleSteps] = useState(0);
  const [loopHeading, setLoopHeading] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      const frame = requestAnimationFrame(() => {
        setPhase(10);
        setVisibleFeatures(4);
        setVisibleSteps(3);
        setLoopHeading(true);
        if (typeof onIntroComplete === 'function') {
          onIntroComplete();
        }
      });
      return () => cancelAnimationFrame(frame);
    }

    let mounted = true;

    const runSequence = async () => {
      try {
        // Phase 0: Heading
        setPhase(0);
        await headingControls.start("visible");
        if (!mounted) return;

        // Short transition after heading
        await new Promise((r) => setTimeout(r, 180));
        if (!mounted) return;

        // Phase 1: Description
        setPhase(1);
        await new Promise((r) => setTimeout(r, 500));
        if (!mounted) return;

        // Phase 2-5: Features one by one
        for (let i = 0; i < FEATURES.length; i++) {
          setPhase(2 + i);
          setVisibleFeatures(i + 1);
          await new Promise((r) => setTimeout(r, 120));
          if (!mounted) return;
        }

        // Phase 6-8: Steps one by one
        for (let i = 0; i < ONBOARDING_STEPS.length; i++) {
          setPhase(6 + i);
          setVisibleSteps(i + 1);
          await new Promise((r) => setTimeout(r, 180));
          if (!mounted) return;
        }

        // Complete
        setPhase(9);
        setLoopHeading(true);
        if (typeof onIntroComplete === 'function') {
          onIntroComplete();
        }
      } catch (error) {
        console.error("Registration intro animation failed:", error);
        setPhase(9);
        setVisibleFeatures(4);
        setVisibleSteps(3);
        setLoopHeading(true);
        if (typeof onIntroComplete === 'function') {
          onIntroComplete();
        }
      }
    };

    runSequence();

    return () => {
      mounted = false;
    };
  }, [reducedMotion, headingControls]);

  const showDescription = phase >= 1;
  const dashboardVisible = phase === 9;

  return (
    <>
      <BrandGroup>
        <LogoIcon aria-label="Contractor Worker Management">C</LogoIcon>
        <LogoText>
          <h2>Contractor</h2>
          <p>Worker Management</p>
        </LogoText>
      </BrandGroup>

      <div style={{ marginBottom: "0.8rem" }}>
        <AnimatedHeading animate={headingControls} loop={loopHeading} />
      </div>

      <AnimatedDescription animate={showDescription ? "visible" : "hidden"} />

      <AnimatedFeatureList visibleCount={visibleFeatures} />

      <AnimatedSteps visibleCount={visibleSteps} />

      {dashboardVisible && (
        <motion.div
          variants={dashboardPreviewVariants}
          initial="hidden"
          animate="visible"
        >
          <DashboardPreview aria-label="Platform overview preview">
            <DashboardPreviewTitle>Platform Overview</DashboardPreviewTitle>
            <DashboardStats>
              <AnimatedStat
                label="Total Workers"
                value={155}
                duration={1800}
                delay={200}
                popDelay={700}
                labelDelay={150}
              />
              <AnimatedStat
                label="Active Sites"
                value={23}
                duration={1800}
                delay={450}
                popDelay={900}
                labelDelay={400}
              />
              <AnimatedStat
                label="Present Today"
                value={140}
                duration={1800}
                delay={700}
                popDelay={1200}
                labelDelay={650}
              />
              <AnimatedStat
                label="Pending Payroll"
                value={4328843}
                duration={1800}
                delay={950}
                popDelay={1600}
                labelDelay={900}
                isCurrency
              />
            </DashboardStats>
          </DashboardPreview>
        </motion.div>
      )}
    </>
  );
};

export default RegisterIntro;
