import { useEffect } from "react";
import { Link } from "react-router-dom";
import { FiArrowLeft, FiCalendar, FiGlobe, FiMoon, FiShield, FiSun } from "react-icons/fi";

import { useTheme } from "../../context/ThemeContext";
import { ThemeToggle } from "../../layouts/header/Header.style";
import {
  PageWrapper,
  Container,
  StickyHeader,
  NavInner,
  BrandLink,
  LogoIcon,
  LogoText,
  NavActions,
  BackHomeLink,
  HeroBanner,
  HeroBadge,
  PageTitle,
  HeroSubtitle,
  MetaRow,
  MetaItem,
  MainLayout,
  ContentGrid,
  TocAside,
  TocTitle,
  TocList,
  TocLink,
  PolicyArticle,
  PolicySection,
  CalloutBox,
  DataTableWrapper,
  PolicyFooter,
  PolicyFooterInner,
  FooterLinks,
} from "./PrivacyPolicy.style";

const LAST_UPDATED = "December 26, 2026";
const APP_URL = "https://contractor-worker-management.vercel.app";

const SECTIONS = [
  { id: "introduction", label: "1. Introduction" },
  { id: "information-we-collect", label: "2. Information We Collect" },
  { id: "google-user-data", label: "3. Google Sign-In & Google User Data" },
  { id: "how-we-use-information", label: "4. How We Use Your Information" },
  { id: "worker-contractor-info", label: "5. Worker and Contractor Information" },
  { id: "attendance-payroll-data", label: "6. Attendance and Payroll Data" },
  { id: "payment-subscription-info", label: "7. Payment and Subscription Information" },
  { id: "data-storage-security", label: "8. Data Storage and Security" },
  { id: "cookies-browser-storage", label: "9. Cookies and Browser Storage" },
  { id: "third-party-services", label: "10. Third-Party Services" },
  { id: "data-sharing-disclosure", label: "11. Data Sharing and Disclosure" },
  { id: "data-retention", label: "12. Data Retention" },
  { id: "user-rights", label: "13. User Rights" },
  { id: "deletion-requests", label: "14. Account & Data Deletion Requests" },
  { id: "childrens-privacy", label: "15. Children's Privacy" },
  { id: "policy-changes", label: "16. Changes to This Privacy Policy" },
  { id: "contact-information", label: "17. Contact Information" },
];

const PAGE_TITLE = "Privacy Policy | Contractor Worker Management System";
const PAGE_DESCRIPTION =
  "Privacy Policy for the Contractor Worker Management System explaining how account, Google OAuth, worker, attendance, payroll, and subscription data are handled.";

const PrivacyPolicy = () => {
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = PAGE_TITLE;

    let metaDesc = document.querySelector('meta[name="description"]');
    const createdMeta = !metaDesc;
    const previousContent = metaDesc?.getAttribute("content") ?? null;

    if (!metaDesc) {
      metaDesc = document.createElement("meta");
      metaDesc.setAttribute("name", "description");
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute("content", PAGE_DESCRIPTION);

    return () => {
      document.title = previousTitle;
      if (createdMeta && metaDesc.parentNode) {
        metaDesc.parentNode.removeChild(metaDesc);
      } else if (metaDesc && previousContent !== null) {
        metaDesc.setAttribute("content", previousContent);
      }
    };
  }, []);

  return (
    <PageWrapper>
      <StickyHeader>
        <Container>
          <NavInner>
            <BrandLink to="/" aria-label="Contractor Worker Management Home">
              <LogoIcon aria-hidden="true">C</LogoIcon>
              <LogoText>
                <span>Contractor</span>
                <small>Worker Management</small>
              </LogoText>
            </BrandLink>

            <NavActions>
              <ThemeToggle
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title={
                  theme === "light" ? "Switch to dark mode" : "Switch to light mode"
                }
              >
                {theme === "light" ? <FiMoon size={18} /> : <FiSun size={18} />}
              </ThemeToggle>
              <BackHomeLink to="/">
                <FiArrowLeft size={16} aria-hidden="true" />
                Back to Home
              </BackHomeLink>
            </NavActions>
          </NavInner>
        </Container>
      </StickyHeader>

      <HeroBanner>
        <Container>
          <HeroBadge>
            <FiShield size={14} aria-hidden="true" />
            Privacy &amp; Data Practices
          </HeroBadge>
          <PageTitle>Privacy Policy</PageTitle>
          <HeroSubtitle>
            This Privacy Policy describes how the Contractor Worker Management
            System collects, processes, stores, and protects account, workforce,
            attendance, payroll, subscription, and Google Sign-In information.
          </HeroSubtitle>
          <MetaRow>
            <MetaItem>
              <FiCalendar size={15} aria-hidden="true" />
              <span>
                Last Updated: <strong>{LAST_UPDATED}</strong>
              </span>
            </MetaItem>
            <MetaItem>
              <FiGlobe size={15} aria-hidden="true" />
              <span>
                Service URL:{" "}
                <a href={APP_URL} target="_blank" rel="noopener noreferrer">
                  {APP_URL}
                </a>
              </span>
            </MetaItem>
          </MetaRow>
        </Container>
      </HeroBanner>

      <MainLayout>
        <Container>
          <ContentGrid>
            <TocAside aria-label="Table of contents">
              <TocTitle>Table of Contents</TocTitle>
              <TocList>
                {SECTIONS.map((section) => (
                  <li key={section.id}>
                    <TocLink href={`#${section.id}`}>{section.label}</TocLink>
                  </li>
                ))}
              </TocList>
            </TocAside>

            <PolicyArticle>
              <PolicySection id="introduction" aria-labelledby="heading-introduction">
                <h2 id="heading-introduction">1. Introduction</h2>
                <p>
                  Welcome to the Contractor Worker Management System (accessible at{" "}
                  <a href={APP_URL} target="_blank" rel="noopener noreferrer">
                    {APP_URL}
                  </a>
                  ). This platform helps contractors, construction firms, and site
                  supervisors manage contractor organizations (tenants), project sites,
                  worker records, daily attendance, payroll calculations, and
                  subscriptions.
                </p>
                <p>
                  This Privacy Policy explains what information the application
                  handles when you visit the website, register a contractor account,
                  sign in with email/password or Google Sign-In, link a Google
                  account, or manage workforce and payroll records inside your
                  workspace.
                </p>
              </PolicySection>

              <PolicySection
                id="information-we-collect"
                aria-labelledby="heading-information-we-collect"
              >
                <h2 id="heading-information-we-collect">2. Information We Collect</h2>
                <p>
                  Depending on how you use the application, the system collects and
                  processes the following categories of information:
                </p>
                <ul>
                  <li>
                    <strong>Account &amp; Authentication Information:</strong> Full
                    name, email address, mobile number, optional username, role and
                    tenant association, account status, email/mobile verification flags,
                    hashed password, hashed refresh tokens, login timestamps, failed
                    login attempt counters, and—when you choose to link or register
                    with Google—your Google account identifier (<code>googleId</code>).
                  </li>
                  <li>
                    <strong>Contractor Organization (Tenant) Information:</strong>{" "}
                    Company name, organization contact email and mobile number, and
                    optional office address fields (street address, city, district,
                    state, and pincode).
                  </li>
                  <li>
                    <strong>Operational Workforce Data:</strong> Worker profiles, site
                    records, daily attendance entries, payroll calculations, wage
                    payments, and system notifications created by authorized users in a
                    tenant workspace.
                  </li>
                  <li>
                    <strong>Subscription &amp; Billing Metadata:</strong> Selected
                    subscription plan, billing cycle (monthly or yearly), trial and
                    subscription dates, and payment transaction metadata returned by
                    the payment gateway.
                  </li>
                  <li>
                    <strong>Technical &amp; Security Logs:</strong> Request metadata
                    such as IP address (used for rate limiting login, registration, and
                    Google authentication endpoints), HTTP request logs, and
                    diagnostic error logs.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection
                id="google-user-data"
                aria-labelledby="heading-google-user-data"
              >
                <h2 id="heading-google-user-data">
                  3. Google Sign-In and Google User Data
                </h2>
                <p>
                  The application offers optional integration with Google Identity
                  Services (Google Sign-In) for signing in, initiating contractor
                  registration, and explicitly linking a Google account to an existing
                  profile.
                </p>

                <h3>Google Data Accessed</h3>
                <p>
                  When you sign in with Google, the frontend receives a signed Google
                  ID token (<code>credential</code>) in React memory and sends it to
                  our backend server, which verifies the token directly with Google
                  using the configured OAuth Client ID and extracts only these claims:
                </p>
                <ul>
                  <li>
                    <strong>Google Account Identifier (<code>sub</code>):</strong> Your
                    unique, immutable Google user ID.
                  </li>
                  <li>
                    <strong>Verified Email Address (<code>email</code>):</strong>{" "}
                    Accepted only when Google confirms <code>email_verified</code> is{" "}
                    <code>true</code>.
                  </li>
                  <li>
                    <strong>Google Profile Name (<code>name</code>):</strong> Your
                    display name from the verified Google token payload, when provided.
                  </li>
                  <li>
                    <strong>Google Profile Picture (<code>picture</code>):</strong> Your
                    profile image URL from the verified Google token payload, when
                    available.
                  </li>
                </ul>

                <h3>Temporarily Processed vs. Permanently Stored Google Information</h3>
                <DataTableWrapper
                  tabIndex={0}
                  role="region"
                  aria-label="Google user data processing and storage table"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Google Data Element</th>
                        <th>How It Is Used</th>
                        <th>Storage Behavior</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Google ID Token (<code>credential</code>)</td>
                        <td>
                          Verified on the backend for login, registration, or manual
                          account linking.
                        </td>
                        <td>
                          <strong>Temporarily processed only.</strong> Held in React
                          memory during the action and cleared on completion,
                          cancellation, or expiry; never stored in{" "}
                          <code>localStorage</code>, <code>sessionStorage</code>, URLs,
                          or the database.
                        </td>
                      </tr>
                      <tr>
                        <td>Google Account Identifier (<code>googleId</code>)</td>
                        <td>
                          Identifies your linked Google account on future Google
                          Sign-In attempts.
                        </td>
                        <td>
                          <strong>Permanently stored</strong> on your{" "}
                          <code>User</code> record only if you register via Google or
                          explicitly link your Google account with your current
                          password. Kept hidden by default (<code>select: false</code>)
                          and omitted from API user responses.
                        </td>
                      </tr>
                      <tr>
                        <td>Verified Email Address</td>
                        <td>
                          Prefills and locks the registration email during
                          Google-assisted registration, verifies email ownership during
                          account linking, and marks <code>isEmailVerified</code> as{" "}
                          <code>true</code>.
                        </td>
                        <td>
                          <strong>Permanently stored</strong> as your account{" "}
                          <code>email</code> upon registration or matched against your
                          existing account email during linking.
                        </td>
                      </tr>
                      <tr>
                        <td>Google Profile Name</td>
                        <td>
                          Prefills the Full Name input during Google-assisted
                          contractor registration (editable before submission).
                        </td>
                        <td>
                          <strong>Temporarily processed</strong> in React memory
                          during registration; only the full name you submit is saved
                          to your <code>User</code> profile.
                        </td>
                      </tr>
                      <tr>
                        <td>Google Profile Picture URL</td>
                        <td>
                          Extracted into the temporary registration state in React
                          memory when available.
                        </td>
                        <td>
                          <strong>Not permanently stored.</strong> The application{" "}
                          <code>User</code> database schema does not store Google
                          profile picture URLs.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </DataTableWrapper>

                <h3>Authentication, Linking, and Session Behavior</h3>
                <ul>
                  <li>
                    <strong>No Automatic Account Linking:</strong> If you sign in with
                    Google using an email that already belongs to an unlinked
                    password-based account, the system does <em>not</em> automatically
                    link the accounts. You must sign in with your password and
                    explicitly confirm linking from your Profile page.
                  </li>
                  <li>
                    <strong>Explicit Linking Verification:</strong> Linking from the
                    Profile page requires your current application password, a fresh
                    verified Google credential, and an exact email match between your
                    registered account email and verified Google email.
                  </li>
                  <li>
                    <strong>Application Sessions:</strong> Once Google authentication
                    succeeds, the backend issues application-specific JWT access and
                    refresh tokens. Linking a Google account preserves your existing
                    authenticated session without changing your role or tenant.
                  </li>
                  <li>
                    <strong>No External Sharing of Google Data:</strong> Google user
                    data is used strictly for authentication, registration prefilling,
                    and account linking inside this application and is not sold,
                    rented, or used for advertising.
                  </li>
                </ul>

                <CalloutBox>
                  <strong>Managing and Revoking Google Access</strong>
                  You can review or revoke this application&apos;s access to your Google
                  account at any time from your Google Account Third-Party Connections
                  page:{" "}
                  <a
                    href="https://myaccount.google.com/connections"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    https://myaccount.google.com/connections
                  </a>
                  .
                </CalloutBox>
              </PolicySection>

              <PolicySection
                id="how-we-use-information"
                aria-labelledby="heading-how-we-use-information"
              >
                <h2 id="how-we-use-information">4. How We Use Your Information</h2>
                <p>The application uses collected data strictly to operate the service:</p>
                <ul>
                  <li>
                    Authenticate users, enforce role-based and tenant-isolated access
                    control, and protect accounts against unauthorized access and brute
                    force attempts.
                  </li>
                  <li>
                    Create and manage contractor organizations, trial periods, and paid
                    subscriptions.
                  </li>
                  <li>
                    Enable contractors and supervisors to maintain worker records,
                    manage sites, record attendance, calculate payroll, and export
                    reports (PDF/Excel).
                  </li>
                  <li>
                    Process password reset requests (including dispatching a reset link
                    when an email webhook is configured) and display in-app
                    notifications.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection
                id="worker-contractor-info"
                aria-labelledby="heading-worker-contractor-info"
              >
                <h2 id="worker-contractor-info">
                  5. Worker and Contractor Information
                </h2>
                <p>
                  Authorized contractor users enter and manage workforce data within
                  their isolated tenant workspace. Based on the application data
                  models, worker records may include:
                </p>
                <ul>
                  <li>
                    <strong>Personal &amp; Contact Details:</strong> Employee code,
                    full name, father&apos;s name, mobile and alternate mobile numbers,
                    optional email address, gender, date of birth, blood group, and
                    residential address details.
                  </li>
                  <li>
                    <strong>Government &amp; Statutory Identifiers:</strong> Aadhaar
                    number, and optional PAN, ESIC, and PF numbers entered by the
                    contractor for compliance and workforce administration.
                  </li>
                  <li>
                    <strong>Employment &amp; Financial Details:</strong> Trade and
                    skill level, department, assigned site, joining date, salary type
                    (daily or monthly), wage/salary rates, emergency contact details,
                    and optional bank account details (bank name, account number, IFSC
                    code, UPI ID) and document references (photo, Aadhaar, PAN, bank
                    passbook).
                  </li>
                </ul>
                <p>
                  Contractors and tenant administrators are responsible for ensuring
                  they have an appropriate legal basis and worker consent before
                  entering worker personal or identification information into their
                  workspace.
                </p>
              </PolicySection>

              <PolicySection
                id="attendance-payroll-data"
                aria-labelledby="heading-attendance-payroll-data"
              >
                <h2 id="attendance-payroll-data">6. Attendance and Payroll Data</h2>
                <p>
                  To support site operations and wage calculations, the platform stores
                  tenant-scoped operational records including:
                </p>
                <ul>
                  <li>
                    <strong>Attendance Logs:</strong> Worker and site associations,
                    attendance date, status (Present, Absent, Half Day, Leave, Holiday),
                    check-in/check-out timestamps, regular and overtime hours, and
                    supervisor remarks.
                  </li>
                  <li>
                    <strong>Payroll &amp; Wage Payments:</strong> Monthly attendance
                    summaries, daily wage and overtime rates, basic salary, overtime
                    amount, bonuses, deductions, advance deductions, gross and net
                    salary, payment status, and wage disbursement records.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection
                id="payment-subscription-info"
                aria-labelledby="heading-payment-subscription-info"
              >
                <h2 id="payment-subscription-info">
                  7. Payment and Subscription Information
                </h2>
                <p>
                  Contractor organizations can subscribe to monthly or yearly plans.
                  Online subscription payments are processed via third-party payment
                  gateway integration (configured with Razorpay).
                </p>
                <ul>
                  <li>
                    The application stores subscription status, plan references,
                    billing cycle, currency, transaction amount, payment timestamps,
                    failure reasons (if any), and gateway reference identifiers (such as
                    order ID, payment ID, and verification signature).
                  </li>
                  <li>
                    Sensitive card numbers, UPI PINs, or net-banking credentials are
                    entered directly into the payment gateway&apos;s checkout interface
                    and are not stored on our application servers.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection
                id="data-storage-security"
                aria-labelledby="heading-data-storage-security"
              >
                <h2 id="data-storage-security">8. Data Storage and Security</h2>
                <p>
                  Application data is stored in MongoDB databases and served through an
                  Express.js backend API. The codebase implements the following
                  technical safeguards:
                </p>
                <ul>
                  <li>
                    <strong>Password &amp; Token Hashing:</strong> Account passwords,
                    refresh tokens, and password reset tokens are hashed using{" "}
                    <code>bcryptjs</code> before persistence; plaintext passwords are
                    never stored or returned in API responses.
                  </li>
                  <li>
                    <strong>Field Projection &amp; Sanitization:</strong> Sensitive
                    fields such as password hashes, refresh token hashes, reset token
                    hashes, and <code>googleId</code> are marked{" "}
                    <code>select: false</code> in the user schema and stripped before
                    returning user payloads to clients.
                  </li>
                  <li>
                    <strong>Access Controls &amp; Rate Limiting:</strong> Protected
                    endpoints require signed JWT authentication, enforce tenant and
                    role checks, and apply rate limiting and temporary account lockouts
                    on repeated failed authentication attempts.
                  </li>
                </ul>
                <p>
                  No method of electronic transmission or storage can be guaranteed to
                  be completely secure. Specific hosting-region, encryption-at-rest, and
                  operational security certifications depend on the deployed production
                  infrastructure and should be confirmed by the platform operator.
                </p>
              </PolicySection>

              <PolicySection
                id="cookies-browser-storage"
                aria-labelledby="heading-cookies-browser-storage"
              >
                <h2 id="cookies-browser-storage">9. Cookies and Browser Storage</h2>
                <p>
                  The frontend application primarily uses browser{" "}
                  <code>localStorage</code> rather than tracking cookies to maintain
                  session continuity and user preferences:
                </p>
                <ul>
                  <li>
                    <strong>Authentication Session:</strong> Stores your JWT access
                    token (<code>token</code>, <code>accessToken</code>), refresh token
                    (<code>refreshToken</code>), and sanitized profile summary (
                    <code>user</code>) in <code>localStorage</code> so you remain signed
                    in across page reloads. These items are cleared when you log out or
                    when a session expires.
                  </li>
                  <li>
                    <strong>Theme Preference:</strong> Stores your selected UI theme (
                    <code>theme</code>: dark or light) in <code>localStorage</code>.
                  </li>
                  <li>
                    <strong>Temporary Sign-In/Checkout State:</strong> Google Sign-In
                    and payment widgets loaded in your browser (such as Google Identity
                    Services and Razorpay) may set their own cookies or storage entries
                    governed by their respective providers&apos; policies.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection
                id="third-party-services"
                aria-labelledby="heading-third-party-services"
              >
                <h2 id="third-party-services">10. Third-Party Services</h2>
                <p>
                  Depending on deployment configuration, the application interacts with
                  the following third-party services:
                </p>
                <ul>
                  <li>
                    <strong>Google Identity Services / Google OAuth:</strong> Used for
                    optional Google Sign-In, registration prefilling, and account
                    linking. Subject to Google&apos;s Privacy Policy and Terms of
                    Service.
                  </li>
                  <li>
                    <strong>Razorpay:</strong> Used to process subscription checkout
                    payments when enabled. Subject to Razorpay&apos;s privacy and
                    security terms.
                  </li>
                  <li>
                    <strong>Hosting &amp; Database Infrastructure:</strong> The web
                    application is hosted at{" "}
                    <a href={APP_URL} target="_blank" rel="noopener noreferrer">
                      {APP_URL}
                    </a>{" "}
                    alongside backend API and MongoDB database hosting infrastructure,
                    plus an optional password-reset email webhook if configured by the
                    operator.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection
                id="data-sharing-disclosure"
                aria-labelledby="heading-data-sharing-disclosure"
              >
                <h2 id="data-sharing-disclosure">11. Data Sharing and Disclosure</h2>
                <p>
                  We do not sell personal data or Google user data to third parties.
                  Information is shared only in the following circumstances:
                </p>
                <ul>
                  <li>
                    <strong>Within Your Organization:</strong> Authorized users within
                    the same tenant workspace can access worker, site, attendance, and
                    payroll records according to their assigned role permissions.
                  </li>
                  <li>
                    <strong>Service Providers:</strong> With infrastructure, identity
                    verification (Google), payment processing (Razorpay), or email
                    delivery services strictly as needed to provide application
                    functionality.
                  </li>
                  <li>
                    <strong>Legal Requirements:</strong> When required to comply with
                    applicable law, regulation, legal process, or enforceable
                    governmental request.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection id="data-retention" aria-labelledby="heading-data-retention">
                <h2 id="data-retention">12. Data Retention</h2>
                <p>
                  Account, tenant, worker, attendance, payroll, and subscription records
                  are retained in the database while an account or organization remains
                  active or as required by the platform operator&apos;s operational and
                  legal obligations.
                </p>
                <p>
                  The codebase uses soft-deletion flags (<code>isDeleted</code> and{" "}
                  <code>deletedAt</code>) on core records, which means deactivated or
                  soft-deleted records may remain in database storage until purged by an
                  administrator. Specific retention durations and automated purge
                  schedules are subject to confirmation by the platform owner.
                </p>
              </PolicySection>

              <PolicySection id="user-rights" aria-labelledby="heading-user-rights">
                <h2 id="user-rights">13. User Rights</h2>
                <p>
                  Subject to applicable law and your role within a contractor
                  organization, you may:
                </p>
                <ul>
                  <li>
                    <strong>Access &amp; Review:</strong> View your account profile
                    information and connected Google account status on the Profile page.
                  </li>
                  <li>
                    <strong>Update &amp; Correct:</strong> Update your profile details
                    (full name, mobile number, username) and password directly from your
                    Profile settings, or update worker records through tenant
                    administration workflows.
                  </li>
                  <li>
                    <strong>Revoke Google Access:</strong> Revoke this
                    application&apos;s access to your Google account at{" "}
                    <a
                      href="https://myaccount.google.com/connections"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      https://myaccount.google.com/connections
                    </a>
                    .
                  </li>
                  <li>
                    <strong>Request Deletion:</strong> Request deactivation or permanent
                    deletion of your account and associated personal data as described
                    below.
                  </li>
                </ul>
              </PolicySection>

              <PolicySection
                id="deletion-requests"
                aria-labelledby="heading-deletion-requests"
              >
                <h2 id="deletion-requests">14. Account and Data Deletion Requests</h2>
                <p>
                  Currently, the user interface does not provide an automated
                  self-service button to permanently delete a user account or unlink a
                  previously linked Google identifier.
                </p>
                <ul>
                  <li>
                    <strong>To revoke Google access immediately:</strong> Remove the
                    application from{" "}
                    <a
                      href="https://myaccount.google.com/connections"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      https://myaccount.google.com/connections
                    </a>
                    .
                  </li>
                  <li>
                    <strong>To request account or data deletion:</strong> Submit a
                    deletion request through the Contact channels listed below,
                    specifying your registered email address and company name so the
                    platform administrator can verify ownership and process your request.
                  </li>
                </ul>
                <p>
                  Note: Standard deletion processing timelines and backup purge windows
                  must be confirmed by the platform owner prior to final publication.
                </p>
              </PolicySection>

              <PolicySection
                id="childrens-privacy"
                aria-labelledby="heading-childrens-privacy"
              >
                <h2 id="childrens-privacy">15. Children&apos;s Privacy</h2>
                <p>
                  The Contractor Worker Management System is a business workforce
                  management platform intended for adult contractors, administrators,
                  and authorized site personnel. It is not directed at children, and we
                  do not knowingly collect personal information from individuals under
                  the age required by applicable law.
                </p>
              </PolicySection>

              <PolicySection
                id="policy-changes"
                aria-labelledby="heading-policy-changes"
              >
                <h2 id="policy-changes">16. Changes to This Privacy Policy</h2>
                <p>
                  We may update this Privacy Policy from time to time to reflect changes
                  in application features, third-party integrations, or legal
                  requirements. Any updates will be posted on this page with a revised
                  &ldquo;Last Updated&rdquo; date.
                </p>
              </PolicySection>

              <PolicySection
                id="contact-information"
                aria-labelledby="heading-contact-information"
              >
                <h2 id="contact-information">17. Contact Information</h2>
                <p>
                  If you have questions about this Privacy Policy, how your data is
                  handled, or wish to submit an access, correction, or deletion request,
                  please reach out through the Contact section on our homepage:
                </p>
                <ul>
                  <li>
                    <strong>Application Website:</strong>{" "}
                    <a href={APP_URL} target="_blank" rel="noopener noreferrer">
                      {APP_URL}
                    </a>
                  </li>
                  <li>
                    <strong>Contact Page Section:</strong>{" "}
                    <Link to="/#contact">Homepage Contact Section</Link>
                  </li>
                </ul>
                <CalloutBox>
                  <strong>Owner Confirmation Pending</strong>
                  Official legal entity name, dedicated privacy contact email address,
                  and registered business address are pending final confirmation by the
                  application owner before public distribution.
                </CalloutBox>
              </PolicySection>
            </PolicyArticle>
          </ContentGrid>
        </Container>
      </MainLayout>

      <PolicyFooter>
        <Container>
          <PolicyFooterInner>
            <div>
              &copy; {new Date().getFullYear()} Contractor Worker Management System. All
              rights reserved.
            </div>
            <FooterLinks>
              <Link to="/">Home</Link>
              <Link to="/login">Login</Link>
              <Link to="/register">Register</Link>
            </FooterLinks>
          </PolicyFooterInner>
        </Container>
      </PolicyFooter>
    </PageWrapper>
  );
};

export default PrivacyPolicy;
