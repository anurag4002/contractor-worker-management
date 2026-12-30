import { lazy } from "react";

/**
 * Wraps React.lazy with a single automatic page reload if a stale chunk fails
 * to fetch after a new deployment, preventing infinite reload loops.
 */
export const lazyWithRetry = (importer, chunkName) =>
  lazy(async () => {
    const storageKey = `cwm_chunk_retry_${chunkName}`;
    try {
      const module = await importer();
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.removeItem(storageKey);
        } catch {
          // Ignore inaccessible sessionStorage.
        }
      }
      return module;
    } catch (error) {
      if (typeof window !== "undefined") {
        try {
          const alreadyRetried = window.sessionStorage.getItem(storageKey) === "1";
          if (!alreadyRetried) {
            window.sessionStorage.setItem(storageKey, "1");
            window.location.reload();
            return new Promise(() => {});
          }
        } catch {
          // Ignore inaccessible sessionStorage and rethrow original import error.
        }
      }
      throw error;
    }
  });

export default lazyWithRetry;
