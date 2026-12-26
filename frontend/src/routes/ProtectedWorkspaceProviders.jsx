import { SubscriptionProvider } from "../context/SubscriptionContext";
import { WorkerProvider } from "../context/WorkerContext";
import { SiteProvider } from "../context/SiteContext";
import { AttendanceProvider } from "../context/AttendanceContext";
import { PayrollProvider } from "../context/PayrollContext";
import ReportProvider from "../context/ReportContext";
import NotificationProvider from "../context/NotificationContext";
import { SearchProvider } from "../context/SearchContext";
import ProtectedRoute from "./ProtectedRoute";

const ProtectedWorkspaceProviders = () => (
  <SubscriptionProvider>
    <WorkerProvider>
      <SiteProvider>
        <AttendanceProvider>
          <PayrollProvider>
            <ReportProvider>
              <NotificationProvider>
                <SearchProvider>
                  <ProtectedRoute />
                </SearchProvider>
              </NotificationProvider>
            </ReportProvider>
          </PayrollProvider>
        </AttendanceProvider>
      </SiteProvider>
    </WorkerProvider>
  </SubscriptionProvider>
);

export default ProtectedWorkspaceProviders;
