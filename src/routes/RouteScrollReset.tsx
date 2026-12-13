// src/routes/RouteScrollReset.tsx
// Guarantees scroll resets cleanly once a lazy-loaded route finishes resolving from Suspense,
// and prevents jarring sub-130ms skeleton flashes when chunks resolve near-instantaneously.

import { Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { PageLoadingSkeleton } from '../components/feedback/LoadingSkeleton';
import { scheduleRouteScrollReset } from '../utils/scrollReset';

function isTestRuntime(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test')
  );
}

function DeferredRouteFallback({
  children,
  delayMs = 130,
}: {
  children: ReactNode;
  delayMs?: number;
}) {
  const [visible, setVisible] = useState<boolean>(() => isTestRuntime() || delayMs <= 0);

  useEffect(() => {
    if (visible) return;
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [visible, delayMs]);

  if (!visible) {
    return <div className="w-full min-h-[45vh]" aria-hidden="true" />;
  }

  return <div className="w-full nx-skeleton-fade-in">{children}</div>;
}

function ResolvedRouteScrollReset({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    return scheduleRouteScrollReset();
  }, []);

  return <>{children}</>;
}

/**
 * Wraps lazy-loaded route elements so scroll position resets cleanly the instant the resolved
 * page component mounts into the DOM while suppressing harsh sub-130ms skeleton flashes.
 */
export function LazyRouteSuspense({
  fallback = <PageLoadingSkeleton />,
  children,
}: {
  fallback?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<DeferredRouteFallback>{fallback}</DeferredRouteFallback>}>
      <ResolvedRouteScrollReset>{children}</ResolvedRouteScrollReset>
    </Suspense>
  );
}
