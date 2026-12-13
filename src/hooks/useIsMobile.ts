import { useState, useEffect } from 'react';

/**
 * Evaluates whether the current viewport is below the given Tailwind breakpoint.
 * Uses window.matchMedia when available so Chromium/WebView does not force
 * synchronous layout geometry reads via window.innerWidth.
 */
export function readIsMobileViewport(breakpoint = 768): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches;
  }
  return window.innerWidth < breakpoint;
}

/**
 * useIsMobile hook to dynamically detect screen width against Tailwind breakpoints.
 * Default breakpoint is 768px (Tailwind 'md').
 */
export function useIsMobile(breakpoint = 768): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => readIsMobileViewport(breakpoint));

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
      setIsMobile(mql.matches);
      const handleMediaChange = (event: MediaQueryListEvent) => {
        setIsMobile(event.matches);
      };

      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleMediaChange);
        return () => {
          mql.removeEventListener('change', handleMediaChange);
        };
      }

      mql.addListener(handleMediaChange);
      return () => {
        mql.removeListener(handleMediaChange);
      };
    }

    const handleResize = () => {
      setIsMobile(window.innerWidth < breakpoint);
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [breakpoint]);

  return isMobile;
}
