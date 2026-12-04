import { useState, useEffect, useCallback, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function useAppUpdate() {
  const [hasFallbackUpdate, setHasFallbackUpdate] = useState<boolean>(false);
  const swIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const visibilityHandlerRef = useRef<(() => void) | null>(null);
  const userInitiatedUpdateRef = useRef<boolean>(false);

  // Hook officiel vite-plugin-pwa (mode prompt)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      if (swIntervalRef.current) {
        clearInterval(swIntervalRef.current);
      }
      if (visibilityHandlerRef.current) {
        document.removeEventListener('visibilitychange', visibilityHandlerRef.current);
      }

      swIntervalRef.current = setInterval(() => {
        registration.update().catch((err) => {
          console.debug('Vérification mise à jour SW :', err);
        });
      }, 60 * 1000);

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      };
      visibilityHandlerRef.current = handleVisibilityChange;
      document.addEventListener('visibilitychange', handleVisibilityChange);
    },
    onRegisterError(error) {
      console.warn('Erreur enregistrement SW :', error);
    }
  });

  // Nettoyage des timers/listeners créés par onRegisteredSW lors du démontage
  useEffect(() => {
    return () => {
      if (swIntervalRef.current) {
        clearInterval(swIntervalRef.current);
        swIntervalRef.current = null;
      }
      if (visibilityHandlerRef.current) {
        document.removeEventListener('visibilitychange', visibilityHandlerRef.current);
        visibilityHandlerRef.current = null;
      }
    };
  }, []);

  // Détection native par navigator.serviceWorker avec nettoyage complet
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;
    let refreshing = false;
    let observedRegistration: ServiceWorkerRegistration | null = null;
    let observedWorker: ServiceWorker | null = null;

    const handleControllerChange = () => {
      if (!refreshing && userInitiatedUpdateRef.current) {
        refreshing = true;
        window.location.reload();
      }
    };

    const handleStateChange = () => {
      if (observedWorker && observedWorker.state === 'installed' && navigator.serviceWorker.controller) {
        setHasFallbackUpdate(true);
      }
    };

    const handleUpdateFound = () => {
      if (!observedRegistration) return;
      const newWorker = observedRegistration.installing;
      if (!newWorker) return;
      if (observedWorker) {
        observedWorker.removeEventListener('statechange', handleStateChange);
      }
      observedWorker = newWorker;
      newWorker.addEventListener('statechange', handleStateChange);
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    navigator.serviceWorker.ready
      .then((reg) => {
        if (cancelled) return;
        observedRegistration = reg;
        reg.addEventListener('updatefound', handleUpdateFound);
        if (reg.waiting && navigator.serviceWorker.controller) {
          setHasFallbackUpdate(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      if (observedRegistration) {
        observedRegistration.removeEventListener('updatefound', handleUpdateFound);
      }
      if (observedWorker) {
        observedWorker.removeEventListener('statechange', handleStateChange);
      }
    };
  }, []);

  const hasUpdate = Boolean(needRefresh || hasFallbackUpdate);

  const applyUpdate = useCallback(() => {
    userInitiatedUpdateRef.current = true;
    try {
      updateServiceWorker(true);
    } catch {
      window.location.reload();
    }
  }, [updateServiceWorker]);

  const dismissUpdate = useCallback(() => {
    setNeedRefresh(false);
    setHasFallbackUpdate(false);
  }, [setNeedRefresh]);

  return {
    hasUpdate,
    applyUpdate,
    dismissUpdate
  };
}
