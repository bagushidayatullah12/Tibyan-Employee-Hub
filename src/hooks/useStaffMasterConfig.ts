import { useState, useEffect, useCallback } from 'react';
import {
  staffMasterConfigService,
  type MasterPositionItem,
  type MasterPersonnelStatusItem,
  type MasterEmploymentStatusItem,
} from '../services/staffMasterConfigService';
import type { OrgDivisionNode, OrgUnitNode } from '../types/organization';

export interface UseStaffMasterConfigResult {
  divisions: OrgDivisionNode[];
  units: OrgUnitNode[];
  positions: MasterPositionItem[];
  personnelStatuses: MasterPersonnelStatusItem[];
  employmentStatuses: MasterEmploymentStatusItem[];
  // Option lists for dropdowns
  divisionOptions: { value: string; label: string; branchKey: string }[];
  unitOptions: { value: string; label: string; divisionId: string; divisionName: string }[];
  positionOptions: { value: string; label: string; category?: string }[];
  positionCategories: string[];
  personnelStatusOptions: { value: string; label: string }[];
  employmentStatusOptions: { value: string; label: string }[];
  // Helper lookup functions
  getEmploymentStatusLabel: (code: string | undefined | null, locale?: 'id' | 'ar') => string;
  getPersonnelStatusLabel: (codeOrName: string | undefined | null) => string;
  getPositionName: (idOrNameOrCode: string | undefined | null) => string;
  getDivisionName: (idOrName: string | undefined | null) => string;
  getUnitName: (idOrName: string | undefined | null) => string;
  reload: () => void;
}

/**
 * Custom hook to consume the 5 Master Staff Configuration columns
 * with automatic real-time reactivity whenever Admin HR updates the master records.
 */
export function useStaffMasterConfig(
  branchKey?: 'ikhwan' | 'akhwat',
  locale: 'id' | 'ar' = 'id'
): UseStaffMasterConfigResult {
  const [divisions, setDivisions] = useState<OrgDivisionNode[]>(() =>
    staffMasterConfigService.getDivisions(branchKey || 'ikhwan')
  );
  const [units, setUnits] = useState<OrgUnitNode[]>(() =>
    staffMasterConfigService.getUnits(branchKey || 'ikhwan')
  );
  const [positions, setPositions] = useState<MasterPositionItem[]>(() =>
    staffMasterConfigService.getPositions()
  );
  const [personnelStatuses, setPersonnelStatuses] = useState<MasterPersonnelStatusItem[]>(() =>
    staffMasterConfigService.getPersonnelStatuses()
  );
  const [employmentStatuses, setEmploymentStatuses] = useState<MasterEmploymentStatusItem[]>(() =>
    staffMasterConfigService.getEmploymentStatuses()
  );

  const reload = useCallback(() => {
    setDivisions(staffMasterConfigService.getDivisions(branchKey || 'ikhwan'));
    setUnits(staffMasterConfigService.getUnits(branchKey || 'ikhwan'));
    setPositions(staffMasterConfigService.getPositions());
    setPersonnelStatuses(staffMasterConfigService.getPersonnelStatuses());
    setEmploymentStatuses(staffMasterConfigService.getEmploymentStatuses());
  }, [branchKey]);

  useEffect(() => {
    // Initial fetch on mount or branchKey change
    reload();

    // Subscribe to live events
    const unsubscribe = staffMasterConfigService.subscribe(() => {
      reload();
    });

    return () => {
      unsubscribe();
    };
  }, [reload]);

  const divisionOptions = staffMasterConfigService.getDivisionOptions(branchKey);
  const unitOptions = staffMasterConfigService.getUnitOptions(branchKey);
  const positionOptions = staffMasterConfigService.getPositionOptions();
  const positionCategories = staffMasterConfigService.getPositionCategories();
  const personnelStatusOptions = staffMasterConfigService.getPersonnelStatusOptions();
  const employmentStatusOptions = staffMasterConfigService.getEmploymentStatusOptions(locale);

  const getEmploymentStatusLabel = useCallback(
    (code: string | undefined | null, overrideLocale?: 'id' | 'ar') =>
      staffMasterConfigService.getEmploymentStatusLabel(code, overrideLocale || locale),
    [locale]
  );

  const getPersonnelStatusLabel = useCallback(
    (codeOrName: string | undefined | null) =>
      staffMasterConfigService.getPersonnelStatusLabel(codeOrName),
    []
  );

  const getPositionName = useCallback(
    (idOrNameOrCode: string | undefined | null) =>
      staffMasterConfigService.getPositionName(idOrNameOrCode),
    []
  );

  const getDivisionName = useCallback(
    (idOrName: string | undefined | null) =>
      staffMasterConfigService.getDivisionName(idOrName, branchKey || 'ikhwan'),
    [branchKey]
  );

  const getUnitName = useCallback(
    (idOrName: string | undefined | null) =>
      staffMasterConfigService.getUnitName(idOrName, branchKey || 'ikhwan'),
    [branchKey]
  );

  return {
    divisions,
    units,
    positions,
    personnelStatuses,
    employmentStatuses,
    divisionOptions,
    unitOptions,
    positionOptions,
    positionCategories,
    personnelStatusOptions,
    employmentStatusOptions,
    getEmploymentStatusLabel,
    getPersonnelStatusLabel,
    getPositionName,
    getDivisionName,
    getUnitName,
    reload,
  };
}
