import { Suspense, useEffect, useRef, useState } from "react";
import { Outlet } from "react-router-dom";

import SuperAdminSidebar from "./SuperAdminSidebar";
import ErrorBoundary from "../../components/common/ErrorBoundary";
import RouteFallback from "../../components/common/RouteFallback";

import {
  LayoutWrapper,
  ContentWrapper,
  MainContent,
  TopBar,
  TopBarTitle,
  TopBarToggle,
} from "./SuperAdminLayout.style";

const MOBILE_QUERY = "(max-width: 768px)";

const SuperAdminLayout = () => {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_QUERY).matches : false
  );
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? !window.matchMedia(MOBILE_QUERY).matches : true
  );
  const toggleRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia(MOBILE_QUERY);
    const handler = (e) => {
      setIsMobile(e.matches);
      setSidebarOpen(!e.matches);
    };
    if (mq.addEventListener) mq.addEventListener("change", handler);
    else mq.addListener(handler);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", handler);
      else mq.removeListener(handler);
    };
  }, []);

  useEffect(() => {
    if (!isMobile || !sidebarOpen) {
      document.body.style.overflow = "";
      return undefined;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMobile, sidebarOpen]);

  const toggleSidebar = () => {
    setSidebarOpen((prev) => !prev);
  };

  return (
    <LayoutWrapper>
      <SuperAdminSidebar
        sidebarOpen={sidebarOpen}
        isMobile={isMobile}
        toggleRef={toggleRef}
        onClose={() => setSidebarOpen(false)}
      />
      <ContentWrapper
        inert={isMobile && sidebarOpen ? "" : undefined}
        aria-hidden={isMobile && sidebarOpen ? "true" : undefined}
      >
        <TopBar>
          <TopBarToggle
            ref={toggleRef}
            type="button"
            onClick={toggleSidebar}
            aria-label="Toggle sidebar"
            aria-expanded={sidebarOpen}
            aria-controls="super-admin-sidebar"
          >
            ☰
          </TopBarToggle>
          <TopBarTitle>Platform Administration</TopBarTitle>
        </TopBar>
        <MainContent>
          <ErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </MainContent>
      </ContentWrapper>
    </LayoutWrapper>
  );
};

export default SuperAdminLayout;
