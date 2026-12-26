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
        window.sessionStorage.removeItem(storageKey);
      }
      return module;
    } catch (error) {
      if (typeof window !== "undefined") {
        const alreadyRetried = window.sessionStorage.getItem(storageKey) === "1";
        if (!alreadyRetried) {
          window.sessionStorage.setItem(storageKey, "1");
          window.location.reload();
          return new Promise(() => {});
        }
      }
      throw error;
    }
  });

export default lazyWithRetry;
