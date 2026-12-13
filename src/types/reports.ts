export type ReportType =
  | 'employees'
  | 'documents'
  | 'contracts'
  | 'leave'
  | 'payroll'
  | 'attendance'
  | 'performance'
  | 'recruitment'
  | 'audit';

export type ExportFormat = 'excel' | 'csv' | 'pdf' | 'print';

export interface ReportFilterOptions {
  institutionId?: string;
  divisionId?: string;
  unitId?: string;
  positionId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  hijriYear?: number;
  hijriMonth?: number;
  periodId?: string;
  search?: string;
  maskSensitiveData?: boolean;
}

export interface ReportColumnDefinition<T> {
  key: keyof T | string;
  label: string;
  sensitive?: boolean;
  format?: (row: T) => string | number;
}
