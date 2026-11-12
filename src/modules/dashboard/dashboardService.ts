import { superAdminMetricService } from './services/superAdminMetricService';
import { pembinaMetricService } from './services/pembinaMetricService';
import { hrMetricService } from './services/hrMetricService';
import { payrollMetricService } from './services/payrollMetricService';
import { leaderMetricService } from './services/leaderMetricService';
import { unitMetricService } from './services/unitMetricService';
import { recruiterMetricService } from './services/recruiterMetricService';
import { employeeMetricService } from './services/employeeMetricService';

export {
  superAdminMetricService,
  pembinaMetricService,
  hrMetricService,
  payrollMetricService,
  leaderMetricService,
  unitMetricService,
  recruiterMetricService,
  employeeMetricService,
};

export const dashboardService = {
  // 1. Pembina Yayasan / Super Admin Dashboard
  async getPembinaDashboardMetrics(institutionId?: string) {
    const envelope = await pembinaMetricService.getMetrics(institutionId);
    return envelope.data;
  },
  async getPembinaDashboardEnvelope(institutionId?: string, isDemoSession = false) {
    return pembinaMetricService.getMetrics(institutionId, isDemoSession);
  },

  // 2. Admin HR Dashboard
  async getHRDashboardMetrics(institutionId: string) {
    const envelope = await hrMetricService.getMetrics(institutionId);
    return envelope.data;
  },
  async getHRDashboardEnvelope(institutionId: string, isDemoSession = false) {
    return hrMetricService.getMetrics(institutionId, isDemoSession);
  },

  // 3. Admin Payroll Dashboard
  async getPayrollDashboardMetrics(institutionId: string) {
    const envelope = await payrollMetricService.getMetrics(institutionId);
    return envelope.data;
  },
  async getPayrollDashboardEnvelope(institutionId: string, isDemoSession = false) {
    return payrollMetricService.getMetrics(institutionId, isDemoSession);
  },

  // 4. Kepala Divisi / Leader Dashboard
  async getLeaderDashboardMetrics(profileId: string, divisionId?: string) {
    const envelope = await leaderMetricService.getLeaderMetrics(profileId, divisionId);
    return envelope.data;
  },
  async getLeaderDashboardEnvelope(profileId: string, divisionId?: string, isDemoSession = false) {
    return leaderMetricService.getLeaderMetrics(profileId, divisionId, isDemoSession);
  },

  // 5. Branch Leader (Pimpinan Pesantren)
  async getBranchLeaderMetrics(institutionId: string) {
    const envelope = await leaderMetricService.getBranchLeaderMetrics(institutionId);
    return envelope.data;
  },
  async getBranchLeaderEnvelope(institutionId: string, isDemoSession = false) {
    return leaderMetricService.getBranchLeaderMetrics(institutionId, isDemoSession);
  },

  // 6. Unit Leader (Kepala Unit)
  async getUnitDashboardMetrics(profileId: string, unitId?: string) {
    const envelope = await unitMetricService.getMetrics(profileId, unitId);
    return envelope.data;
  },
  async getUnitDashboardEnvelope(profileId: string, unitId?: string, isDemoSession = false) {
    return unitMetricService.getMetrics(profileId, unitId, isDemoSession);
  },

  // 7. Super Admin Dashboard
  async getSuperAdminMetrics() {
    const envelope = await superAdminMetricService.getMetrics();
    return envelope.data;
  },
  async getSuperAdminEnvelope(isDemoSession = false) {
    return superAdminMetricService.getMetrics(isDemoSession);
  },

  // 8. Recruiter Dashboard
  async getRecruiterMetrics(institutionId?: string) {
    const envelope = await recruiterMetricService.getMetrics(institutionId);
    return envelope.data;
  },
  async getRecruiterEnvelope(institutionId?: string, isDemoSession = false) {
    return recruiterMetricService.getMetrics(institutionId, isDemoSession);
  },

  // 9. Employee Self Dashboard
  async getEmployeeDashboardMetrics(employeeId: string) {
    const envelope = await employeeMetricService.getMetrics(employeeId);
    return envelope.data;
  },
  async getEmployeeDashboardEnvelope(employeeId: string, isDemoSession = false) {
    return employeeMetricService.getMetrics(employeeId, isDemoSession);
  },
};
