import { useUIStore } from '../../stores/useUIStore';
import { AdminShell } from './AdminShell';
import { EmployeeShell } from './EmployeeShell';
import { MandatoryAnnouncementModal } from '../announcements/MandatoryAnnouncementModal';
import { PushNotificationBanner } from '../notifications/PushNotificationBanner';
import { PwaUpdateToast } from '../feedback/PwaUpdateToast';

export function AppShell() {
  const { activeViewMode } = useUIStore();

  return (
    <>
      <PwaUpdateToast />
      <PushNotificationBanner />
      <MandatoryAnnouncementModal />
      {activeViewMode === 'employee' ? <EmployeeShell /> : <AdminShell />}
    </>
  );
}
