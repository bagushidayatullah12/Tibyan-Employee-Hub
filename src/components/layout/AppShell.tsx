import { useUIStore } from '../../stores/useUIStore';
import { AdminShell } from './AdminShell';
import { EmployeeShell } from './EmployeeShell';

export function AppShell() {
  const { activeViewMode } = useUIStore();

  if (activeViewMode === 'employee') {
    return <EmployeeShell />;
  }

  return <AdminShell />;
}
