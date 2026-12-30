import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ScrollReveal } from "./ScrollReveal";
import { usePrefersReducedMotion } from "../../hooks/useInViewObserver";
import { AnimatedStat } from "../../components/countup/AnimatedStat";
import { AnimatedNumber } from "../../components/countup/AnimatedNumber";
import {
  FiUsers,
  FiMapPin,
  FiCalendar,
  FiDollarSign,
  FiFileText,
  FiShield,
  FiArrowRight,
  FiCheckCircle,
  FiXCircle,
  FiActivity,
  FiMail,
  FiPhone,
  FiGithub,
  FiLinkedin,
  FiTwitter,
  FiSun,
  FiMoon,
  FiMenu,
  FiX,
} from "react-icons/fi";

import { useTheme } from "../../context/ThemeContext";

import {
  PageWrapper,
  Container,
  StickyHeader,
  NavInner,
  LogoGroup,
  LogoIcon,
  LogoText,
  NavMenu,
  NavActions,
  LandingThemeButton,
  MobileMenuButton,
  MobileNavPanel,
  MobileDrawerActions,
  HeaderLoginButton,
  HeaderRegisterButton,
  PrimaryButton,
  SecondaryButton,
  HeroSection,
  HeroBackground,
  Badge,
  HeroTitle,
  HeroDescription,
  HeroButtonGroup,
  DashboardMockWrapper,
  MockHeader,
  MockDots,
  MockTitle,
  MockBody,
  MockGrid,
  MockCard,
  MockTableCard,
  MockBadge,
  TrustSection,
  TrustGrid,
  TrustCard,
  SectionHeader,
  FeaturesSection,
  FeaturesGrid,
  FeatureCard,
  FeatureIconBox,
  FeatureCardTitle,
  FeatureCardDesc,
  ModulesSection,
  ModulesGrid,
  ModuleCard,
  WorkflowSection,
  WorkflowGrid,
  WorkflowStepCard,
  ComparisonSection,
  ComparisonGrid,
  ComparisonCard,
  ComparisonList,
  ComparisonItem,
  CTASection,
  CTABox,
  Footer,
  FooterGrid,
  FooterCol,
  SocialRow,
  FooterBottom,
} from "./LandingPage.style";

const features = [
  {
    icon: <FiUsers aria-hidden="true" />,
    title: "Worker Management",
    desc: "Maintain complete worker profiles including Aadhaar, PAN, ESIC, trade skill categories, and salary structures.",
  },
  {
    icon: <FiCalendar aria-hidden="true" />,
    title: "Attendance Management",
    desc: "Log and monitor daily site attendance with Present, Absent, Leave, Half Day, and Holiday classifications.",
  },
  {
    icon: <FiMapPin aria-hidden="true" />,
    title: "Site Management",
    desc: "Track multiple project sites, assign site supervisors, manage capacity limits, and monitor worker allocation.",
  },
  {
    icon: <FiDollarSign aria-hidden="true" />,
    title: "Wage & Payroll",
    desc: "Automate daily wage and monthly salary calculations, overtime allowances, deductions, and payment statuses.",
  },
  {
    icon: <FiFileText aria-hidden="true" />,
    title: "Reports & Analytics",
    desc: "Generate and export comprehensive site reports, worker attendance logs, and payroll summaries in PDF and Excel format.",
  },
  {
    icon: <FiShield aria-hidden="true" />,
    title: "Role Based Access Control",
    desc: "Enterprise-grade JWT authentication protecting sensitive financial calculations and admin management features.",
  },
];

const modules = [
  {
    icon: <FiUsers aria-hidden="true" />,
    title: "Worker Profile",
    tag: "Core Module",
    desc: "Comprehensive database storing identity docs, emergency contacts, bank details, and trade skills.",
  },
  {
    icon: <FiMapPin aria-hidden="true" />,
    title: "Site Management",
    tag: "Operations",
    desc: "Real-time tracking of active sites, client info, capacity utilization, and supervisor assignments.",
  },
  {
    icon: <FiCalendar aria-hidden="true" />,
    title: "Attendance Management",
    tag: "Daily Logs",
    desc: "Streamlined site attendance capture supporting daily wage calculations and holiday tagging.",
  },
  {
    icon: <FiDollarSign aria-hidden="true" />,
    title: "Wage Management",
    tag: "Payroll",
    desc: "Automated salary processing for daily & monthly workers with full financial transparency.",
  },
  {
    icon: <FiActivity aria-hidden="true" />,
    title: "Dashboard",
    tag: "Overview",
    desc: "Centralized analytics hub featuring active site counts, worker totals, and attendance trends.",
  },
  {
    icon: <FiFileText aria-hidden="true" />,
    title: "Reports",
    tag: "Exports",
    desc: "One-click export of structured attendance logs, site summaries, and payroll ledgers.",
  },
];

const workflowSteps = [
  {
    step: "1",
    title: "Add Worker Profile",
    desc: "Register worker details, trade skill level, daily wage rate, and identity documentation.",
  },
  {
    step: "2",
    title: "Assign to Site",
    desc: "Allocate workers to specific construction or project sites under designated supervisors.",
  },
  {
    step: "3",
    title: "Mark Daily Attendance",
    desc: "Log daily attendance status (Present, Absent, Half Day, Leave) with automated shift hours.",
  },
  {
    step: "4",
    title: "Generate Payroll",
    desc: "Calculate accurate net wages automatically and export official payroll reports with 1-click.",
  },
];

const LandingPage = () => {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { theme, toggleTheme } = useTheme();
  const shouldReduceMotion = usePrefersReducedMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef(null);
  const menuButtonRef = useRef(null);

  const handleLoginClick = () => {
    setMobileMenuOpen(false);
    navigate("/login");
  };

  const handleRegisterClick = () => {
    setMobileMenuOpen(false);
    navigate("/pricing");
  };

  const scrollToSection = (id) => {
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: shouldReduceMotion ? "auto" : "smooth" });
    }
  };

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    const handlePointerDown = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const desktopQuery = window.matchMedia("(min-width: 1025px)");
    const handleViewportChange = (event) => {
      if (event.matches) {
        setMobileMenuOpen(false);
      }
    };
    desktopQuery.addEventListener("change", handleViewportChange);
    return () => desktopQuery.removeEventListener("change", handleViewportChange);
  }, []);

  useEffect(() => {
    if (!hash) return undefined;
    const targetId = hash.slice(1);
    if (!targetId) return undefined;

    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(targetId);
      if (element) {
        element.scrollIntoView({ behavior: shouldReduceMotion ? "auto" : "smooth" });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [hash, shouldReduceMotion]);

  return (
    <PageWrapper>
      {/* STICKY NAVBAR */}
      <StickyHeader ref={headerRef}>
        <Container>
          <NavInner>
            <LogoGroup to="/">
              <LogoIcon aria-hidden="true">C</LogoIcon>
              <LogoText>
                <span>Contractor</span>
                <small>Worker Management</small>
              </LogoText>
            </LogoGroup>

            <NavMenu aria-label="Primary navigation">
              <a href="#features" onClick={(e) => { e.preventDefault(); scrollToSection("features"); }}>Features</a>
              <a href="#modules" onClick={(e) => { e.preventDefault(); scrollToSection("modules"); }}>Modules</a>
              <a href="#workflow" onClick={(e) => { e.preventDefault(); scrollToSection("workflow"); }}>Workflow</a>
              <a href="#why-choose-us" onClick={(e) => { e.preventDefault(); scrollToSection("why-choose-us"); }}>Why Choose Us</a>
              <a href="#contact" onClick={(e) => { e.preventDefault(); scrollToSection("contact"); }}>Contact</a>
            </NavMenu>

            <NavActions>
              <LandingThemeButton
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              >
                {theme === "light" ? <FiMoon size={18} aria-hidden="true" /> : <FiSun size={18} aria-hidden="true" />}
              </LandingThemeButton>
              <HeaderLoginButton type="button" onClick={handleLoginClick}>
                Login <FiArrowRight size={16} aria-hidden="true" />
              </HeaderLoginButton>
              <HeaderRegisterButton type="button" onClick={handleRegisterClick}>
                Register
              </HeaderRegisterButton>
              <MobileMenuButton
                ref={menuButtonRef}
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-expanded={mobileMenuOpen}
                aria-controls="landing-mobile-nav"
                aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              >
                {mobileMenuOpen ? <FiX size={20} aria-hidden="true" /> : <FiMenu size={20} aria-hidden="true" />}
              </MobileMenuButton>
            </NavActions>
          </NavInner>
        </Container>

        {mobileMenuOpen && (
          <MobileNavPanel id="landing-mobile-nav">
            <nav aria-label="Mobile navigation">
              <a href="#features" onClick={(e) => { e.preventDefault(); scrollToSection("features"); }}>Features</a>
              <a href="#modules" onClick={(e) => { e.preventDefault(); scrollToSection("modules"); }}>Modules</a>
              <a href="#workflow" onClick={(e) => { e.preventDefault(); scrollToSection("workflow"); }}>Workflow</a>
              <a href="#why-choose-us" onClick={(e) => { e.preventDefault(); scrollToSection("why-choose-us"); }}>Why Choose Us</a>
              <a href="#contact" onClick={(e) => { e.preventDefault(); scrollToSection("contact"); }}>Contact</a>
            </nav>
            <MobileDrawerActions>
              <SecondaryButton type="button" onClick={handleRegisterClick} style={{ width: "100%", justifyContent: "center", minHeight: "44px" }}>
                Register
              </SecondaryButton>
            </MobileDrawerActions>
          </MobileNavPanel>
        )}
      </StickyHeader>

      <main>
        {/* HERO SECTION */}
        <HeroSection>
          <HeroBackground aria-hidden="true">
            <picture>
              <source
                media="(max-width: 768px)"
                srcSet="/images/landing-construction-team-mobile.webp"
              />
              <img
                src="/images/landing-construction-team.webp"
                alt=""
                fetchPriority="high"
                decoding="sync"
                width="1280"
                height="720"
              />
            </picture>
          </HeroBackground>

          <Container>
            <Badge>
              <FiShield size={14} aria-hidden="true" /> Professional Contractor Management Platform
            </Badge>

            <HeroTitle>
              Manage Workers, Attendance, Sites &amp; Payroll from One Dashboard
            </HeroTitle>

            <HeroDescription>
              A high-performance SaaS platform designed for contractors and site supervisors to streamline workforce registration, daily site attendance, and automated payroll operations.
            </HeroDescription>

            <HeroButtonGroup>
              <PrimaryButton type="button" onClick={handleLoginClick} style={{ padding: "12px 24px", fontSize: "0.95rem" }}>
                Login to Dashboard <FiArrowRight size={18} aria-hidden="true" />
              </PrimaryButton>
              <SecondaryButton type="button" onClick={handleRegisterClick} style={{ padding: "12px 24px", fontSize: "0.95rem" }}>
                Create account
              </SecondaryButton>
              <SecondaryButton type="button" onClick={() => scrollToSection("features")} style={{ padding: "12px 24px", fontSize: "0.95rem" }}>
                Explore Features
              </SecondaryButton>
            </HeroButtonGroup>

            <DashboardMockWrapper>
              <MockHeader>
                <MockDots aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </MockDots>
                <MockTitle>CMS Admin Dashboard — System Overview</MockTitle>
                <div style={{ width: 40 }} aria-hidden="true" />
              </MockHeader>

              <MockBody>
                <MockGrid>
                  <MockCard>
                    <div className="meta">
                      <span>Total Workers</span>
                      <p className="mock-value"><AnimatedNumber value={148} /></p>
                    </div>
                    <div className="icon-box" style={{ background: "#eff6ff", color: "#2563eb" }} aria-hidden="true">
                      <FiUsers />
                    </div>
                  </MockCard>
                  <MockCard>
                    <div className="meta">
                      <span>Present Today</span>
                      <p className="mock-value"><AnimatedNumber value={126} /></p>
                    </div>
                    <div className="icon-box" style={{ background: "#dcfce7", color: "#16a34a" }} aria-hidden="true">
                      <FiCheckCircle />
                    </div>
                  </MockCard>
                  <MockCard>
                    <div className="meta">
                      <span>Active Sites</span>
                      <p className="mock-value"><AnimatedNumber value={12} /></p>
                    </div>
                    <div className="icon-box" style={{ background: "#fef3c7", color: "#d97706" }} aria-hidden="true">
                      <FiMapPin />
                    </div>
                  </MockCard>
                  <MockCard>
                    <div className="meta">
                      <span>Pending Payroll</span>
                      <p className="mock-value"><AnimatedNumber value={184500} format="currency" /></p>
                    </div>
                    <div className="icon-box" style={{ background: "#f3e8ff", color: "#7c3aed" }} aria-hidden="true">
                      <FiDollarSign />
                    </div>
                  </MockCard>
                </MockGrid>

                <MockTableCard
                  tabIndex={0}
                  role="region"
                  aria-label="Recent Site Activity and Attendance table"
                >
                  <p className="mock-table-title">Recent Site Activity &amp; Attendance</p>
                  <table>
                    <thead>
                      <tr>
                        <th>Site Name</th>
                        <th>Supervisor</th>
                        <th>Assigned Workers</th>
                        <th>Present Today</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Metro Station Line 3</strong></td>
                        <td>Rajesh Kumar</td>
                        <td>45 Workers</td>
                        <td>42 Present</td>
                        <td><MockBadge type="active">Active</MockBadge></td>
                      </tr>
                      <tr>
                        <td><strong>Commercial Tower B</strong></td>
                        <td>Amit Sharma</td>
                        <td>32 Workers</td>
                        <td>29 Present</td>
                        <td><MockBadge type="active">Active</MockBadge></td>
                      </tr>
                      <tr>
                        <td><strong>Residential Complex Alpha</strong></td>
                        <td>Suresh Verma</td>
                        <td>28 Workers</td>
                        <td>25 Present</td>
                        <td><MockBadge type="present">In Progress</MockBadge></td>
                      </tr>
                    </tbody>
                  </table>
                </MockTableCard>
              </MockBody>
            </DashboardMockWrapper>
          </Container>
        </HeroSection>

        {/* TRUST / STATS SECTION */}
        <TrustSection aria-label="Platform highlights">
          <Container>
            <TrustGrid>
              <ScrollReveal delay={0} fullHeight>
                <TrustCard>
                  <p className="trust-value"><AnimatedStat value={5000} suffix="+" /></p>
                  <p>Workers Managed</p>
                </TrustCard>
              </ScrollReveal>
              <ScrollReveal delay={0.05} fullHeight>
                <TrustCard>
                  <p className="trust-value"><AnimatedStat value={99.9} decimals={1} suffix="%" /></p>
                  <p>Attendance Accuracy</p>
                </TrustCard>
              </ScrollReveal>
              <ScrollReveal delay={0.1} fullHeight>
                <TrustCard>
                  <p className="trust-value"><AnimatedStat value={120} suffix="+" /></p>
                  <p>Active Project Sites</p>
                </TrustCard>
              </ScrollReveal>
              <ScrollReveal delay={0.15} fullHeight>
                <TrustCard>
                  <p className="trust-value"><AnimatedStat value={25000000} formatter={(val) => `₹${(val / 10000000).toFixed(1)}Cr+`} /></p>
                  <p>Payroll Processed</p>
                </TrustCard>
              </ScrollReveal>
            </TrustGrid>
          </Container>
        </TrustSection>

        {/* FEATURES SECTION */}
        <FeaturesSection id="features">
          <Container>
            <ScrollReveal delay={0}>
              <SectionHeader>
                <h2>Comprehensive SaaS Features</h2>
                <p>Everything you need to eliminate paperwork, avoid wage disputes, and run site operations smoothly.</p>
              </SectionHeader>
            </ScrollReveal>

            <FeaturesGrid>
              {features.map((item, idx) => (
                <ScrollReveal key={idx} delay={Math.min(idx * 0.04, 0.2)} fullHeight>
                  <FeatureCard>
                    <FeatureIconBox aria-hidden="true">{item.icon}</FeatureIconBox>
                    <FeatureCardTitle>{item.title}</FeatureCardTitle>
                    <FeatureCardDesc>{item.desc}</FeatureCardDesc>
                  </FeatureCard>
                </ScrollReveal>
              ))}
            </FeaturesGrid>
          </Container>
        </FeaturesSection>

        {/* MODULES SECTION */}
        <ModulesSection id="modules">
          <Container>
            <ScrollReveal delay={0}>
              <SectionHeader>
                <h2>Core System Modules</h2>
                <p>Built specifically around contractor workflow requirements and site management standards.</p>
              </SectionHeader>
            </ScrollReveal>

            <ModulesGrid>
              {modules.map((item, idx) => (
                <ScrollReveal key={idx} delay={Math.min(idx * 0.04, 0.2)} fullHeight>
                  <ModuleCard>
                    <div className="top">
                      <div className="module-icon" aria-hidden="true">{item.icon}</div>
                      <span className="tag">{item.tag}</span>
                    </div>
                    <h3>{item.title}</h3>
                    <p>{item.desc}</p>
                  </ModuleCard>
                </ScrollReveal>
              ))}
            </ModulesGrid>
          </Container>
        </ModulesSection>

        {/* WORKFLOW SECTION */}
        <WorkflowSection id="workflow">
          <Container>
            <ScrollReveal delay={0}>
              <SectionHeader>
                <h2>Simple 4-Step Site Workflow</h2>
                <p>Designed for rapid adoption by site managers with zero learning curve.</p>
              </SectionHeader>
            </ScrollReveal>

            <WorkflowGrid>
              {workflowSteps.map((item, idx) => (
                <ScrollReveal key={idx} delay={Math.min(idx * 0.05, 0.2)} fullHeight>
                  <WorkflowStepCard>
                    <div className="step-num" aria-hidden="true">{item.step}</div>
                    <h3>{item.title}</h3>
                    <p>{item.desc}</p>
                  </WorkflowStepCard>
                </ScrollReveal>
              ))}
            </WorkflowGrid>
          </Container>
        </WorkflowSection>

        {/* WHY CHOOSE US / COMPARISON SECTION */}
        <ComparisonSection id="why-choose-us">
          <Container>
            <ScrollReveal delay={0}>
              <SectionHeader>
                <h2>Why Choose Contractor Worker Management?</h2>
                <p>See how digital automation transforms traditional site operations into an efficient enterprise workflow.</p>
              </SectionHeader>
            </ScrollReveal>

            <ComparisonGrid>
              <ScrollReveal delay={0} fullHeight>
                <ComparisonCard type="traditional">
                  <h3>
                    <FiXCircle color="#dc2626" aria-hidden="true" /> Traditional Manual Method
                  </h3>
                  <ComparisonList>
                    <ComparisonItem type="traditional">
                      <FiXCircle className="icon" aria-hidden="true" />
                      <span>Manual paper registers prone to loss, damage, and unauthorized tampering.</span>
                    </ComparisonItem>
                    <ComparisonItem type="traditional">
                      <FiXCircle className="icon" aria-hidden="true" />
                      <span>Frequent wage calculation errors and disputes regarding daily rates &amp; overtime.</span>
                    </ComparisonItem>
                    <ComparisonItem type="traditional">
                      <FiXCircle className="icon" aria-hidden="true" />
                      <span>Days wasted every month manually compiling site attendance into Excel sheets.</span>
                    </ComparisonItem>
                    <ComparisonItem type="traditional">
                      <FiXCircle className="icon" aria-hidden="true" />
                      <span>No central visibility into active worker capacity or multi-site deployment.</span>
                    </ComparisonItem>
                  </ComparisonList>
                </ComparisonCard>
              </ScrollReveal>

              <ScrollReveal delay={0.05} fullHeight>
                <ComparisonCard type="modern">
                  <h3>
                    <FiCheckCircle color="#16a34a" aria-hidden="true" /> Contractor Worker Management System
                  </h3>
                  <ComparisonList>
                    <ComparisonItem type="modern">
                      <FiCheckCircle className="icon" aria-hidden="true" />
                      <span>Cloud-backed digital registration with full identity &amp; bank documentation.</span>
                    </ComparisonItem>
                    <ComparisonItem type="modern">
                      <FiCheckCircle className="icon" aria-hidden="true" />
                      <span>100% automated wage and payroll calculations with clear breakdown reports.</span>
                    </ComparisonItem>
                    <ComparisonItem type="modern">
                      <FiCheckCircle className="icon" aria-hidden="true" />
                      <span>Instant 1-click PDF &amp; Excel report exports for administrative audits.</span>
                    </ComparisonItem>
                    <ComparisonItem type="modern">
                      <FiCheckCircle className="icon" aria-hidden="true" />
                      <span>Real-time multi-site monitoring dashboard accessible anywhere.</span>
                    </ComparisonItem>
                  </ComparisonList>
                </ComparisonCard>
              </ScrollReveal>
            </ComparisonGrid>
          </Container>
        </ComparisonSection>

        {/* CALL TO ACTION */}
        <CTASection>
          <Container>
            <ScrollReveal delay={0}>
              <CTABox>
                <h2>Ready to Digitize Your Workforce?</h2>
                <p>Access your contractor admin portal to manage site workers, log daily attendance, and process payroll with complete accuracy.</p>
                <PrimaryButton type="button" onClick={handleLoginClick} style={{ padding: "12px 28px", fontSize: "0.95rem", backgroundColor: "#2563eb" }}>
                  Login to Dashboard <FiArrowRight size={18} aria-hidden="true" />
                </PrimaryButton>
              </CTABox>
            </ScrollReveal>
          </Container>
        </CTASection>
      </main>

      {/* FOOTER */}
      <Footer id="contact">
        <Container>
          <FooterGrid>
              <FooterCol>
                <LogoGroup to="/">
                  <LogoIcon style={{ background: "#2563eb" }} aria-hidden="true">C</LogoIcon>
                  <LogoText>
                    <span style={{ color: "#ffffff" }}>Contractor</span>
                    <small style={{ color: "#cbd5e1" }}>Worker Management System</small>
                  </LogoText>
                </LogoGroup>
                <p>
                  Enterprise SaaS platform designed for contractors, construction firms, and site supervisors to streamline workforce management, attendance, and payroll.
                </p>
                <SocialRow>
                  <a href="#github" aria-label="Github"><FiGithub aria-hidden="true" /></a>
                  <a href="#linkedin" aria-label="LinkedIn"><FiLinkedin aria-hidden="true" /></a>
                  <a href="#twitter" aria-label="Twitter"><FiTwitter aria-hidden="true" /></a>
                </SocialRow>
              </FooterCol>

              <FooterCol>
                <h2>Quick Links</h2>
                <ul>
                  <li><a href="#features" onClick={(e) => { e.preventDefault(); scrollToSection("features"); }}>Features</a></li>
                  <li><a href="#modules" onClick={(e) => { e.preventDefault(); scrollToSection("modules"); }}>Modules</a></li>
                  <li><a href="#workflow" onClick={(e) => { e.preventDefault(); scrollToSection("workflow"); }}>Workflow</a></li>
                  <li><a href="#why-choose-us" onClick={(e) => { e.preventDefault(); scrollToSection("why-choose-us"); }}>Why Choose Us</a></li>
                  <li><Link to="/privacy-policy">Privacy Policy</Link></li>
                </ul>
              </FooterCol>

              <FooterCol>
                <h2>Core Modules</h2>
                <ul>
                  <li><Link to="/login">Worker Profiles</Link></li>
                  <li><Link to="/login">Site Management</Link></li>
                  <li><Link to="/login">Attendance Logging</Link></li>
                  <li><Link to="/login">Payroll &amp; Wages</Link></li>
                </ul>
              </FooterCol>

              <FooterCol>
                <h2>Contact &amp; Access</h2>
                <ul>
                  <li style={{ color: "#cbd5e1", fontSize: "0.88rem", display: "flex", alignItems: "center", gap: 8 }}>
                    <FiMail aria-hidden="true" /> support@contractor-cms.com
                  </li>
                  <li style={{ color: "#cbd5e1", fontSize: "0.88rem", display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <FiPhone aria-hidden="true" /> +91 (800) 123-4567
                  </li>
                  <li style={{ marginTop: 16 }}>
                    <PrimaryButton type="button" onClick={handleLoginClick} style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
                      Login Portal
                    </PrimaryButton>
                  </li>
                  <li style={{ marginTop: 12 }}>
                    <Link to="/super-admin/login" style={{ color: "#cbd5e1", fontSize: "0.8rem", textDecoration: "none" }}>
                      Platform Admin
                    </Link>
                  </li>
                </ul>
              </FooterCol>
            </FooterGrid>

            <FooterBottom>
              <div>© {new Date().getFullYear()} Contractor Worker Management System. All rights reserved.</div>
              <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
                <Link to="/privacy-policy" style={{ color: "inherit", textDecoration: "none" }}>
                  Privacy Policy
                </Link>
                <span>Built for High Performance Site Operations</span>
              </div>
            </FooterBottom>
          </Container>
      </Footer>
    </PageWrapper>
  );
};

export default LandingPage;
