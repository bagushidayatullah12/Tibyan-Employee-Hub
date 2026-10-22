import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin, getShellForRoles } from '../../modules/auth/scopeResolver';
import { AdminShell } from './AdminShell';
import { EmployeeShell } from './EmployeeShell';
import { MandatoryAnnouncementModal } from '../announcements/MandatoryAnnouncementModal';
import { PushNotificationBanner } from '../notifications/PushNotificationBanner';
import { PwaUpdateToast } from '../feedback/PwaUpdateToast';
import { DevRoleFixtureModal } from '../dev/DevRoleFixtureModal';

export function AppShell() {
  const { roles, shellKind } = useAuthStore();
  const { activeViewMode } = useUIStore();

  // Strict verified shell from user role assignments (defense-in-depth)
  const verifiedShell = shellKind || getShellForRoles(roles);

  // Developer preview mode is STRICTLY restricted to Super Admin in DEV/TEST
  const canPreview = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );
  const effectiveShell = canPreview ? activeViewMode : verifiedShell;

  return (
    <>
      <PwaUpdateToast />
      <PushNotificationBanner />
      <MandatoryAnnouncementModal />
      <DevRoleFixtureModal />
      {effectiveShell === 'employee' ? <EmployeeShell /> : <AdminShell />}
    </>
  );
}
