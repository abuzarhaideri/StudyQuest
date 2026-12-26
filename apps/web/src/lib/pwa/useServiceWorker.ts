'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Registers the service worker in production builds and tells when a newer version
 * is ready. The new worker takes over only after `applyUpdate`, which then reloads
 * this tab once.
 */
export function useServiceWorker(): {
  updateReady: boolean;
  applyUpdate: () => void;
} {
  const [updateReady, setUpdateReady] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloading = useRef(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const { serviceWorker } = navigator;

    if (process.env.NODE_ENV !== 'production') {
      // A worker left by a production build on this port would serve stale pages.
      void serviceWorker
        .getRegistrations()
        .then((all) => all.forEach((registration) => void registration.unregister()));
      return;
    }

    const cleanups: (() => void)[] = [];
    let cancelled = false;
    // Without a controller this is the first install, which is not an update.
    let controlled = serviceWorker.controller !== null;

    const onControllerChange = () => {
      // Another tab applied the update: this one still runs the old version.
      if (controlled) setUpdateReady(true);
      controlled = true;
    };
    serviceWorker.addEventListener('controllerchange', onControllerChange);
    cleanups.push(() =>
      serviceWorker.removeEventListener('controllerchange', onControllerChange),
    );

    void serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        if (cancelled) return;
        registrationRef.current = registration;
        if (registration.waiting && serviceWorker.controller) setUpdateReady(true);

        const onUpdateFound = () => {
          const worker = registration.installing;
          worker?.addEventListener('statechange', () => {
            if (worker.state === 'installed' && serviceWorker.controller) {
              setUpdateReady(true);
            }
          });
        };
        registration.addEventListener('updatefound', onUpdateFound);
        cleanups.push(() =>
          registration.removeEventListener('updatefound', onUpdateFound),
        );

        // register() does not look for a new version of a known worker, and an
        // installed app can stay open for days, so check now and then hourly.
        let lastCheck = 0;
        const checkForUpdate = () => {
          if (document.visibilityState !== 'visible') return;
          if (Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
          lastCheck = Date.now();
          registration.update().catch(() => undefined);
        };
        checkForUpdate();
        document.addEventListener('visibilitychange', checkForUpdate);
        cleanups.push(() =>
          document.removeEventListener('visibilitychange', checkForUpdate),
        );
      })
      .catch(() => {
        // The app works without offline support; the next visit tries again.
      });

    return () => {
      cancelled = true;
      cleanups.forEach((cleanup) => cleanup());
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (reloading.current) return;
    reloading.current = true;
    const waiting = registrationRef.current?.waiting;
    if (!waiting) {
      window.location.reload();
      return;
    }
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => window.location.reload(),
      { once: true },
    );
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }, []);

  return { updateReady, applyUpdate };
}
