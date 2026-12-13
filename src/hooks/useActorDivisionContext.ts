import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '../stores/useAuthStore';
import { getStoredEmployees } from '../modules/employees/initialEmployees';
import { organizationService } from '../modules/organization/organizationService';
import { staffMasterConfigService } from '../services/staffMasterConfigService';
import {
  resolveActorEmployeeAndDivision,
  type ActorDivisionContext,
} from '../utils/permissionSyncUtils';

function readDirectorySnapshot(branchKey: 'ikhwan' | 'akhwat') {
  const primaryDivs = organizationService.getDivisions(branchKey);
  const masterDivisions =
    primaryDivs.length > 0
      ? primaryDivs
      : staffMasterConfigService
          .getDivisions('ikhwan')
          .concat(staffMasterConfigService.getDivisions('akhwat'));
  return {
    employees: getStoredEmployees(),
    masterDivisions,
  };
}

/**
 * Menghasilkan profil pegawai & konteks divisi aktif sesuai Menu Struktur Organisasi
 * yang otomatis tersinkronisasi ketika daftar pegawai atau struktur organisasi berubah.
 */
export function useActorDivisionContext(): ActorDivisionContext {
  const { profile, roles, activeInstitution } = useAuthStore();
  const branchKey = staffMasterConfigService.resolveBranchKey(
    activeInstitution || profile?.institution_id
  );
  const [directorySnapshot, setDirectorySnapshot] = useState(() =>
    readDirectorySnapshot(branchKey)
  );

  useEffect(() => {
    const refreshSnapshot = () => setDirectorySnapshot(readDirectorySnapshot(branchKey));
    refreshSnapshot();

    window.addEventListener('tibyan:employees-updated', refreshSnapshot);
    window.addEventListener('tibyan:org-divisions-updated', refreshSnapshot);
    window.addEventListener('tibyan:roles-updated', refreshSnapshot);
    window.addEventListener('tibyan:cloud-sync', refreshSnapshot);
    const unsubscribeMaster = staffMasterConfigService.subscribe(refreshSnapshot);

    return () => {
      window.removeEventListener('tibyan:employees-updated', refreshSnapshot);
      window.removeEventListener('tibyan:org-divisions-updated', refreshSnapshot);
      window.removeEventListener('tibyan:roles-updated', refreshSnapshot);
      window.removeEventListener('tibyan:cloud-sync', refreshSnapshot);
      unsubscribeMaster();
    };
  }, [branchKey]);

  return useMemo(() => {
    return resolveActorEmployeeAndDivision({
      profile,
      roles,
      employees: directorySnapshot.employees,
      masterDivisions: directorySnapshot.masterDivisions,
      getUnitMembers: (unit, emps) => organizationService.getUnitMembers(unit, emps),
    });
  }, [profile, roles, directorySnapshot]);
}
