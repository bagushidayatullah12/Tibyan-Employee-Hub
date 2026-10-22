export interface PembinaDashboardMetrics {
  totalEmployees: number;
  ikhwanCount: number;
  akhwatCount: number;
  activeContractsCount: number;
  expiringContractsCount: number; // in <= 60 days
  pendingLeaveApprovals: number;
  verifiedDocumentsCount: number;
  pendingDocumentsCount: number;
  latestPayrollPeriod: string;
  totalMonthlyPayrollNet: number;
  recentAuditCount: number;
}

export interface HRDashboardMetrics {
  totalEmployees: number;
  incompleteDataCount: number; // missing NIK or bank account
  pendingDocumentVerifications: number;
  expiredDocumentsCount: number;
  expiringContracts1Month: number;
  expiringContracts2Months: number;
  expiringContracts3Months: number;
  pendingLeaveApprovals: number;
  resignedThisYear: number;
}

export interface PayrollDashboardMetrics {
  activePeriodName: string;
  activePeriodCode: string;
  periodStatus: string;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  paychecksCount: number;
  lockedPaychecksCount: number;
  reissuedPaychecksCount: number;
  stagedImportsCount: number;
}

export interface LeaderDashboardMetrics {
  subordinatesCount: number;
  pendingTeamApprovals: number;
  onLeaveTodayCount: number;
  expiringTeamContractsCount: number;
}

export interface BranchLeaderDashboardMetrics {
  branchEmployeesCount: number;
  pendingBranchApprovals: number;
  expiringContractsCount: number;
  attendanceRateToday: number;
  activeShiftsCount: number;
}

export interface UnitDashboardMetrics {
  unitName?: string;
  unitMembersCount: number;
  pendingUnitApprovals: number;
  onLeaveTodayCount: number;
  presentTodayCount: number;
  attendanceRateToday: number;
}


export interface RecruiterDashboardMetrics {
  activeJobsCount: number;
  totalApplicationsCount: number;
  pendingScreeningCount: number;
  interviewStageCount: number;
  offeredCount: number;
  hiredCount: number;
}

export interface SuperAdminDashboardMetrics {
  totalInstitutions: number;
  totalActiveUsers: number;
  totalEmployees: number;
  deviceGatewayStatus: 'online' | 'degraded' | 'offline';
  onlineDevicesCount: number;
  totalDevicesCount: number;
  recentAuditCount: number;
  databaseHealth: 'healthy' | 'warning';
}

export interface EmployeeDashboardMetrics {
  profileCompletenessScore: number;
  pendingLeavesCount: number;
  remainingLeaveBalance: number;
  verifiedDocumentsCount: number;
  latestPaycheckNumber: string | null;
  latestPaycheckNet: number | null;
  latestPaycheckPeriod: string | null;
}

