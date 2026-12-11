"use client";

// Offline support: registers the service worker (public/sw.js) in production, hands it the files
// this page already loaded so the first visit is enough to work offline, and shows an "Offline" note.

import { useEffect, useSyncExternalStore } from "react";

export const OFFLINE_NOTE = "You’re offline. Questions need a connection, but your log, workout mode, logging sets and pinned screens all work. Ask again when you’re back online.";

export function PwaSetup() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const sendLoaded = (sw: ServiceWorker | null | undefined) => {
      if (!sw) return;
      const urls = [
        location.pathname,
        ...performance.getEntriesByType("resource").map((e) => e.name),
        ...[...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src], link[href]")].map((el) => ("src" in el && el.src ? el.src : (el as HTMLLinkElement).href)),
      ].filter((u) => u && new URL(u, location.href).origin === location.origin && !new URL(u, location.href).pathname.startsWith("/api/"));
      sw.postMessage({ type: "cache-urls", urls: [...new Set(urls)] });
    };
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(async (reg) => {
        await navigator.serviceWorker.ready;
        sendLoaded(reg.active);
      })
      .catch(() => {
        // no service worker (private mode, old browser): the app still works online
      });
  }, []);
  return null;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

export function OfflineBadge() {
  const online = useOnline();
  if (online) return null;
  return (
    <span className="offline-pill" role="status" title="Logging and workout mode work offline. Questions need a connection.">
      Offline
    </span>
  );
}
