/**
 * Helpers and semantic class constants for seamless non-dashboard portal header
 * and top canvas blending across Employee and Admin/Operational portals.
 */

export const PORTAL_NON_DASHBOARD_CANVAS_CLASS = 'nx-portal-non-dashboard-canvas';
export const PORTAL_HEADER_MELT_CLASS = 'nx-header-melt';

/**
 * Returns true when the current router path points to the portal home/dashboard
 * route (`/`), which preserves its dedicated HeroBanner / Dashboard chrome.
 */
export function isPortalDashboardRoute(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === '/';
}
