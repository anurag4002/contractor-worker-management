import { lazy, Suspense, useEffect, useState } from "react";
import AppRoutes from "./routes/AppRoutes";

const Toast = lazy(() => import("./components/common/Toast.jsx"));

function App() {
  const [toastReady, setToastReady] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => setToastReady(true), { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(() => setToastReady(true), 500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <AppRoutes />
      {toastReady && (
        <Suspense fallback={null}>
          <Toast />
        </Suspense>
      )}
    </>
  );
}

export default App;
