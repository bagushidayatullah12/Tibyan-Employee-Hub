import { useUIStore } from '../../stores/useUIStore';
import { AdminShell } from './AdminShell';
import { EmployeeShell } from './EmployeeShell';
import { MandatoryAnnouncementModal } from '../announcements/MandatoryAnnouncementModal';
import { PushNotificationBanner } from '../notifications/PushNotificationBanner';

export function AppShell() {
  const { activeViewMode } = useUIStore();

  return (
    <>
      <PushNotificationBanner />
      <MandatoryAnnouncementModal />
      {activeViewMode === 'employee' ? <EmployeeShell /> : <AdminShell />}
    </>
  );
}
