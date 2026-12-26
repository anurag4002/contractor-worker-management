import { lazy, Suspense, useEffect, useState } from "react";
import useSites from "../../hooks/useSites";
import RouteFallback from "../../components/common/RouteFallback";

const WorkerReport = lazy(() => import("../../components/reports/WorkerReport"));
const AttendanceReport = lazy(() => import("../../components/reports/AttendanceReport"));
const PayrollReport = lazy(() => import("../../components/reports/PayrollReport"));
const SiteReport = lazy(() => import("../../components/reports/SiteReport"));
const DashboardReport = lazy(() => import("../../components/reports/DashboardReport"));
const ExportPanel = lazy(() => import("../../components/reports/ExportPanel"));

import {
  ReportsContainer,
  Header,
  TitleSection,
  ActionSection,
  Section,
  Card,
} from "./Reports.style";

const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "workers", label: "Workers" },
  { id: "attendance", label: "Attendance" },
  { id: "payroll", label: "Payroll" },
  { id: "sites", label: "Sites" },
  { id: "export", label: "Export" },
];

const tabStyle = (active) => ({
  padding: "0.65rem 1.35rem",
  border: "none",
  borderRadius: "0.65rem",
  background: active ? "var(--primary)" : "var(--surface-hover)",
  color: active ? "var(--text-on-primary)" : "var(--text)",
  fontWeight: active ? 700 : 500,
  fontSize: "0.85rem",
  cursor: "pointer",
  transition: "0.2s",
  whiteSpace: "nowrap",
});

const Reports = () => {
  const [activeTab, setActiveTab] = useState("dashboard");
  const { sites, fetchSites } = useSites();

  useEffect(() => {
    if (!sites || sites.length === 0) fetchSites({ limit: 100 });
  }, []);

  const sitesData = Array.isArray(sites) ? sites : [];

  return (
    <ReportsContainer>
      <Header>
        <TitleSection>
          <h2>Reports</h2>
          <p>Worker, Attendance, Payroll & Site Reports from the backend</p>
        </TitleSection>
        <ActionSection>
          {/* Tab bar */}
          <div style={{ display: "flex", gap: "0.5rem", overflowX: "auto", paddingBottom: "0.25rem", width: "100%", WebkitOverflowScrolling: "touch" }}>
            {TABS.map((t) => (
              <button
                key={t.id}
                style={tabStyle(activeTab === t.id)}
                onClick={() => setActiveTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </ActionSection>
      </Header>

      <Section>
        <Card>
          <Suspense fallback={<RouteFallback label="Loading report..." />}>
            {activeTab === "dashboard" && <DashboardReport />}
            {activeTab === "workers" && <WorkerReport sites={sitesData} />}
            {activeTab === "attendance" && <AttendanceReport sites={sitesData} />}
            {activeTab === "payroll" && <PayrollReport sites={sitesData} />}
            {activeTab === "sites" && <SiteReport />}
            {activeTab === "export" && <ExportPanel />}
          </Suspense>
        </Card>
      </Section>
    </ReportsContainer>
  );
};

export default Reports;