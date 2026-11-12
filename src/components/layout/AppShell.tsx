import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin, getShellForRoles } from '../../modules/auth/scopeResolver';
import { AdminShell } from './AdminShell';
import { EmployeeShell } from './EmployeeShell';
import { PortalJumperBanner } from './PortalJumperBanner';
import { PushNotificationBanner } from '../notifications/PushNotificationBanner';
import { PwaUpdateToast } from '../feedback/PwaUpdateToast';
import { DevRoleFixtureModal } from '../dev/DevRoleFixtureModal';

export function AppShell() {
  const { roles, shellKind } = useAuthStore();
  const { activeViewMode } = useUIStore();

  // Strict verified shell from user active role lens assignments (defense-in-depth)
  const verifiedShell = shellKind || getShellForRoles(roles);

  // Dev preview override is strictly restricted to Super Admin
  const isSuperAdminDev = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );
  const effectiveShell = isSuperAdminDev ? activeViewMode : verifiedShell;

  return (
    <>
      <PortalJumperBanner />
      <PwaUpdateToast />
      <PushNotificationBanner />
      <DevRoleFixtureModal />
      {effectiveShell === 'employee' ? <EmployeeShell /> : <AdminShell />}
    </>
  );
}
