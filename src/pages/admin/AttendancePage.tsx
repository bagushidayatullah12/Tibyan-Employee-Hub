// src/pages/admin/AttendancePage.tsx
// Work Schedules, Shifts, Daily & Monthly Attendance Reports, Overrides with Audit, and Solution P208 Gateway

import React, { useState, useEffect } from 'react';
import {
  FingerprintDevice,
  FingerprintMapping,
  RawFingerprintEvent,
} from '@/types/fingerprint';
import {
  AttendanceDailyReportRow,
  AttendanceMonthlyReportRow,
  ShiftType,
  AttendanceStatusExpanded,
} from '@/types/schedule';
import { fingerprintService } from '@/services/fingerprintService';
import { scheduleService } from '@/services/scheduleService';
import { exportToCsv, triggerBrowserDownload } from '@/modules/reports/reportExporter';
import { DeviceMappingModal } from '@/components/fingerprint/DeviceMappingModal';
import { AttendanceOverrideModal } from '@/components/attendance/AttendanceOverrideModal';
import { NativeSelect } from '@/components/ui';
import { TableRowSkeleton } from '@/components/feedback/LoadingSkeleton';
import {
  Activity,
  AlertTriangle,
  Clock,
  CheckCircle2,
  RefreshCw,
  Search,
  HardDrive,
  Send,
  Zap,
  Calendar,
  FileSpreadsheet,
  Edit3,
  Moon,
  Sun,
} from 'lucide-react';

export const AttendancePage: React.FC = () => {
  // Navigation & Filter State
  const [activeTab, setActiveTab] = useState<'daily' | 'monthly' | 'shifts' | 'gateway'>('daily');
  const [selectedBranch, setSelectedBranch] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const [selectedDate, setSelectedDate] = useState('2026-10-22');
  const [selectedMonth, setSelectedMonth] = useState('2026-10');
  const [statusFilter, setStatusFilter] = useState<AttendanceStatusExpanded | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  // Data State
  const [devices, setDevices] = useState<FingerprintDevice[]>([]);
  const [quarantinedEvents, setQuarantinedEvents] = useState<RawFingerprintEvent[]>([]);
  const [mappings, setMappings] = useState<FingerprintMapping[]>([]);
  const [dailyRows, setDailyRows] = useState<AttendanceDailyReportRow[]>([]);
  const [monthlyRows, setMonthlyRows] = useState<AttendanceMonthlyReportRow[]>([]);
  const [shifts, setShifts] = useState<ShiftType[]>([]);

  // Modals
  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [selectedQuarantineEvent, setSelectedQuarantineEvent] = useState<RawFingerprintEvent | null>(null);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [selectedRowForOverride, setSelectedRowForOverride] = useState<AttendanceDailyReportRow | null>(null);

  // Toast / Feedback
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [devList, qEvents, mapList, shiftList, dailyList, monthlyList] = await Promise.all([
        fingerprintService.getDevices(),
        fingerprintService.getQuarantinedEvents(),
        fingerprintService.getMappings(),
        scheduleService.getShiftTypes(),
        scheduleService.getDailyAttendanceReport({
          date: selectedDate,
          statusFilter: statusFilter !== 'all' ? statusFilter : undefined,
        }),
        scheduleService.getMonthlyAttendanceReport({ month: selectedMonth }),
      ]);

      setDevices(devList);
      setQuarantinedEvents(qEvents);
      setMappings(mapList);
      setShifts(shiftList);
      setDailyRows(dailyList);
      setMonthlyRows(monthlyList);
    } catch (err) {
      console.error('Failed to load attendance & schedule data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [selectedDate, selectedMonth, statusFilter]);

  // Handle Manual Override Save
  const handleSaveOverride = async (params: {
    employeeId: string;
    date: string;
    institutionId: string;
    newStatus: AttendanceStatusExpanded;
    reason: string;
    adjustedCheckIn?: string;
    adjustedCheckOut?: string;
  }) => {
    const res = await scheduleService.applyAttendanceOverride({
      employee_id: params.employeeId,
      date: params.date,
      institution_id: params.institutionId,
      override_type: 'hadir_manual',
      new_status: params.newStatus,
      reason: params.reason,
      adjusted_check_in: params.adjustedCheckIn,
      adjusted_check_out: params.adjustedCheckOut,
      approved_by: '00000000-0000-0000-0000-000000000001',
    });

    if (res.success) {
      setActionMessage('Override presensi berhasil diterapkan dan dicatat di Audit Trail!');
      void loadData();
      setTimeout(() => setActionMessage(null), 4000);
    }
  };

  // Simulate Known Employee Scan
  const handleSimulateKnownPunch = async (device: FingerprintDevice) => {
    try {
      const isIkhwan = device.local_identifier.includes('ikhwan');
      const userId = isIkhwan ? '017' : '025';
      const nowIso = new Date().toISOString();

      const result = await fingerprintService.ingestGatewayEvents({
        device_id: device.id,
        local_identifier: device.local_identifier,
        cursor: `cur-${Date.now()}`,
        idempotency_key: `batch-${Date.now()}`,
        events: [
          {
            transaction_id: `tx-${Date.now()}`,
            device_user_id: userId,
            occurred_at_local: nowIso,
            verification: 'fingerprint',
          },
        ],
      });

      setActionMessage(
        `Berhasil simulasi presensi! ${result.processed_count} diproses, ${result.duplicate_count} duplikat.`
      );
      void loadData();
      setTimeout(() => setActionMessage(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionMessage(`Error simulasi: ${msg}`);
    }
  };

  // Simulate Unknown Enroll PIN (Quarantine trigger)
  const handleSimulateUnknownPunch = async (device: FingerprintDevice) => {
    try {
      const unknownId = String(Math.floor(100 + Math.random() * 800));
      const nowIso = new Date().toISOString();

      const result = await fingerprintService.ingestGatewayEvents({
        device_id: device.id,
        local_identifier: device.local_identifier,
        cursor: `cur-${Date.now()}`,
        idempotency_key: `batch-${Date.now()}`,
        events: [
          {
            transaction_id: `tx-unknown-${Date.now()}`,
            device_user_id: unknownId,
            occurred_at_local: nowIso,
            verification: 'fingerprint',
          },
        ],
      });

      setActionMessage(
        `Simulasi ID asing berhasil! Event masuk karantina (${result.quarantined_count} quarantined).`
      );
      void loadData();
      setTimeout(() => setActionMessage(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionMessage(`Error simulasi: ${msg}`);
    }
  };

  // Simulate Gateway Heartbeat
  const handleSimulateHeartbeat = async (device: FingerprintDevice) => {
    try {
      await fingerprintService.recordHeartbeat({
        device_id: device.id,
        local_identifier: device.local_identifier,
        timestamp: new Date().toISOString(),
        firmware_version: device.firmware_version || 'P208-FW-v2.1.04',
        pending_outbox_count: 0,
        dead_letter_count: 0,
      });
      setActionMessage(`Koneksi mesin presensi ${device.name} berhasil diperiksa.`);
      void loadData();
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionMessage(`Pemeriksaan koneksi error: ${msg}`);
    }
  };

  // Resolve Quarantine mapping
  const handleResolveQuarantine = async (
    eventId: string,
    employeeId: string,
    employeeName: string,
    employeeCode: string
  ) => {
    const res = await fingerprintService.resolveQuarantinedEvent(
      eventId,
      employeeId,
      employeeName,
      employeeCode
    );
    if (res.success) {
      setActionMessage('Pemetaan PIN berhasil disimpan & presensi dinormalisasi!');
      void loadData();
      setTimeout(() => setActionMessage(null), 4000);
    }
  };

  // Export Monthly CSV
  const handleExportMonthlyCsv = () => {
    if (monthlyRows.length === 0) return;
    const headers = [
      'NIP',
      'Nama Pegawai',
      'Cabang',
      'Unit',
      'Jabatan',
      'Bulan',
      'Hari Kerja',
      'Hadir',
      'Tepat Waktu',
      'Terlambat (Kali)',
      'Total Menit Terlambat',
      'Pulang Cepat (Kali)',
      'Lupa Checkout',
      'Cuti',
      'Izin',
      'Sakit',
      'Dinas Luar',
      'Alpa',
      'Jam Lembur',
    ];

    const rows: (string | number)[][] = monthlyRows.map((r) => [
      r.employeeCode,
      r.employeeName,
      r.branch,
      r.unitName,
      r.positionName,
      r.periodMonth,
      r.totalWorkDays,
      r.presentDays,
      r.onTimeCount,
      r.lateCount,
      r.totalLateMinutes,
      r.earlyLeaveCount,
      r.missingCheckoutCount,
      r.leaveDays,
      r.permitDays,
      r.sickDays,
      r.businessTripDays,
      r.absentDays,
      r.overtimeHours,
    ]);

    const csvContent = exportToCsv(headers, rows);
    triggerBrowserDownload(csvContent, `Rekap_Presensi_Bulanan_${selectedMonth}.csv`, 'text/csv');
  };

  // Filtered Daily Rows
  const filteredDailyRows = dailyRows.filter((row) => {
    if (selectedBranch !== 'all' && row.branch !== selectedBranch) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = row.employeeName.toLowerCase().includes(q);
      const matchCode = row.employeeCode.toLowerCase().includes(q);
      if (!matchName && !matchCode) return false;
    }
    return true;
  });

  // Filtered Monthly Rows
  const filteredMonthlyRows = monthlyRows.filter((row) => {
    if (selectedBranch !== 'all' && row.branch !== selectedBranch) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = row.employeeName.toLowerCase().includes(q);
      const matchCode = row.employeeCode.toLowerCase().includes(q);
      if (!matchName && !matchCode) return false;
    }
    return true;
  });

  // KPI Calculations
  const onTimeCount = dailyRows.filter((r) => r.status === 'on_time').length;
  const lateCount = dailyRows.filter((r) => r.status === 'late').length;
  const missingCount = dailyRows.filter((r) => r.status === 'missing_checkout').length;
  const leaveCount = dailyRows.filter((r) => ['leave', 'permit', 'sick', 'business_trip'].includes(r.status)).length;

  return (
    <div className="space-y-6 w-full p-4 md:p-6 pb-20 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 sm:w-6 sm:h-6 text-[var(--nx-ink)] shrink-0" />
            <div>
              <h1 className="nx-display-title text-[var(--nx-ink)]">
                Presensi & Jadwal Kerja Yayasan
              </h1>
              <p className="nx-page-subtitle">
                Jadwal kantor tetap, jam mengajar, shift pagi/sore/malam, piket, dan laporan presensi harian/bulanan
              </p>
            </div>
          </div>
        </div>

        {/* Global Branch Filter & Refresh */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-[var(--nx-field)] p-1 rounded-full text-xs font-semibold border border-[var(--nx-hairline)]">
            <button
              type="button"
              onClick={() => setSelectedBranch('all')}
              className={`h-8 px-3 rounded-full transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                selectedBranch === 'all'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white font-semibold'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] font-medium'
              }`}
            >
              Semua Cabang
            </button>
            <button
              type="button"
              onClick={() => setSelectedBranch('ikhwan')}
              className={`h-8 px-3 rounded-full transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                selectedBranch === 'ikhwan'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white font-semibold'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] font-medium'
              }`}
            >
              Kampus Ikhwan
            </button>
            <button
              type="button"
              onClick={() => setSelectedBranch('akhwat')}
              className={`h-8 px-3 rounded-full transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                selectedBranch === 'akhwat'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white font-semibold'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] font-medium'
              }`}
            >
              Kampus Akhwat
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            className="w-9 h-9 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer text-[var(--nx-ink)] transition-colors shrink-0"
            title="Muat Ulang Data Presensi"
            aria-label="Muat Ulang Data Presensi"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[var(--nx-ink)]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionMessage && (
        <div className="p-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl flex items-center gap-3 text-sm text-[var(--nx-ink)] animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          <span className="font-semibold">{actionMessage}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)]">
            <span className="font-semibold">Tepat Waktu (Hari Ini)</span>
            <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-ink)] nx-tabular">
            {onTimeCount}
          </div>
          <div className="text-[11px] text-[var(--nx-ink)]">Sesuai batas toleransi shift</div>
        </div>

        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)]">
            <span className="font-semibold">Terlambat</span>
            <Clock className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-ink)] nx-tabular">
            {lateCount}
          </div>
          <div className="text-[11px] text-[var(--nx-ink)] font-medium">Melebihi toleransi menit</div>
        </div>

        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)]">
            <span className="font-semibold">Lupa Check-out / Missing</span>
            <AlertTriangle className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-ink)] nx-tabular">
            {missingCount}
          </div>
          <div className="text-[11px] text-[var(--nx-ink)]">Tap masuk tanpa tap pulang</div>
        </div>

        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)]">
            <span className="font-semibold">Izin / Cuti / Sakit / Dinas</span>
            <Calendar className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-ink)] nx-tabular">
            {leaveCount}
          </div>
          <div className="text-[11px] text-[var(--nx-ink)]">Terverifikasi sistem</div>
        </div>
      </div>

      {/* Main Tab Container */}
      <div className="bg-[var(--nx-surface)] rounded-2xl overflow-hidden border border-[var(--nx-hairline)]">
        {/* Tab Navigation Strip */}
        <div className="border-b border-[var(--nx-hairline)] px-4 sm:px-6 py-3 bg-transparent">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth">
            <button
              type="button"
              onClick={() => setActiveTab('daily')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
                activeTab === 'daily'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              <span>Laporan Presensi Harian</span>
              <span
                className={`text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'daily'
                    ? 'text-white'
                    : 'text-[var(--nx-ink)]'
                }`}
              >
                {filteredDailyRows.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('monthly')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
                activeTab === 'monthly'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Rekapitulasi Bulanan</span>
              <span
                className={`text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'monthly'
                    ? 'text-white'
                    : 'text-[var(--nx-ink)]'
                }`}
              >
                {filteredMonthlyRows.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('shifts')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
                activeTab === 'shifts'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>Konfigurasi Shift & Jadwal</span>
              <span
                className={`text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'shifts'
                    ? 'text-white'
                    : 'text-[var(--nx-ink)]'
                }`}
              >
                {shifts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('gateway')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
                activeTab === 'gateway'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>Terminal Solution P208 LAN</span>
              <span
                className={`text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'gateway'
                    ? 'text-white'
                    : 'text-[var(--nx-ink)]'
                }`}
              >
                {mappings.length} PIN
              </span>
            </button>
          </div>
        </div>

        {/* Dedicated Toolbar for Tab 1 (Laporan Presensi Harian) */}
        {activeTab === 'daily' && (
          <div className="px-4 sm:px-6 py-3.5 bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-ink)]">
              <Activity className="w-4 h-4 text-[var(--nx-ink)]" />
              <span>Filter Presensi Harian:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-[var(--nx-surface)] px-3 py-1.5 rounded-full border border-[var(--nx-hairline)] focus-within:border-[var(--nx-focus)]">
                <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="text-xs font-semibold bg-transparent text-[var(--nx-ink)] focus:outline-none cursor-pointer nx-tabular"
                  aria-label="Pilih Tanggal Presensi"
                />
              </div>

              <NativeSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AttendanceStatusExpanded | 'all')}
                className="w-40"
                aria-label="Filter Status Presensi"
              >
                <option value="all">Semua Status</option>
                <option value="on_time">Tepat Waktu</option>
                <option value="late">Terlambat</option>
                <option value="early_leave">Pulang Cepat</option>
                <option value="missing_checkout">Lupa Checkout</option>
                <option value="permit">Izin</option>
                <option value="sick">Sakit</option>
                <option value="leave">Cuti</option>
                <option value="business_trip">Dinas Luar</option>
                <option value="absent">Alpa</option>
              </NativeSelect>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari pegawai..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="ps-8 pe-3 py-2 text-xs font-medium rounded-full neuo-search-input w-44"
                />
              </div>

              {(statusFilter !== 'all' || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] rounded-full border border-[var(--nx-hairline)] transition cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}

        {/* Dedicated Toolbar for Tab 2 (Rekapitulasi Bulanan) */}
        {activeTab === 'monthly' && (
          <div className="px-4 sm:px-6 py-3.5 bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-ink)]">
              <FileSpreadsheet className="w-4 h-4 text-[var(--nx-ink)]" />
              <span>Periode & Ekspor Rekapitulasi:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-[var(--nx-surface)] px-3 py-1.5 rounded-full border border-[var(--nx-hairline)] focus-within:border-[var(--nx-focus)]">
                <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="text-xs font-semibold bg-transparent text-[var(--nx-ink)] focus:outline-none cursor-pointer nx-tabular"
                  aria-label="Pilih Bulan Presensi"
                />
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari di rekap..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="ps-8 pe-3 py-2 text-xs font-medium rounded-full neuo-search-input w-44"
                />
              </div>

              <button
                type="button"
                onClick={handleExportMonthlyCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-colors duration-150 cursor-pointer text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500"
                title="Ekspor data rekapitulasi bulanan ke CSV"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-white" />
                <span>Ekspor CSV</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: DAILY ATTENDANCE REPORT */}
        {activeTab === 'daily' && (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-ink)] uppercase tracking-wider text-[11px] font-semibold">
                  <th className="py-3 px-6">Pegawai</th>
                  <th className="py-3 px-4">Cabang & Unit</th>
                  <th className="py-3 px-4">Jadwal / Shift</th>
                  <th className="py-3 px-4">Jam Masuk</th>
                  <th className="py-3 px-4">Jam Pulang</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Keterlambatan</th>
                  <th className="py-3 px-4">Lembur</th>
                  <th className="py-3 px-6 text-end whitespace-nowrap">Aksi HR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-hairline)]">
                {loading ? (
                  <TableRowSkeleton columns={9} rows={5} label="Memuat data presensi harian..." />
                ) : (
                  filteredDailyRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                    <td className="py-3.5 px-6 font-medium text-[var(--nx-ink)]">
                      <div className="font-semibold">{row.employeeName}</div>
                      <div className="text-[11px] text-[var(--nx-ink)] font-mono nx-tabular">{row.employeeCode}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[11px] font-semibold text-[var(--nx-ink)] me-1.5">
                        {row.branch.toUpperCase()} &bull;
                      </span>
                      <span className="text-[var(--nx-ink)]">{row.unitName}</span>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[var(--nx-ink)]">
                      {row.shiftName}
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-medium text-[var(--nx-ink)]">
                      {row.checkInTime ? new Date(row.checkInTime).toLocaleTimeString('id-ID') : '-'}
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-medium text-[var(--nx-ink)]">
                      {row.checkOutTime ? new Date(row.checkOutTime).toLocaleTimeString('id-ID') : '-'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[11px] text-[var(--nx-ink)]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            row.status === 'on_time' || row.status === 'late' || row.status === 'missing_checkout'
                              ? 'bg-[var(--nx-ink)]'
                              : 'border border-[var(--nx-ink)] bg-transparent'
                          }`}
                        />
                        <span className="capitalize">{row.status.replace('_', ' ')}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {row.lateMinutes > 0 ? (
                        <span className="text-[var(--nx-ink)] font-semibold font-mono nx-tabular">
                          +{row.lateMinutes} menit
                        </span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.overtimeMinutes > 0 ? (
                        <span className="text-[var(--nx-ink)] font-semibold font-mono nx-tabular">
                          +{row.overtimeMinutes} m
                        </span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRowForOverride(row);
                          setOverrideModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-medium text-[var(--nx-ink)] transition-colors cursor-pointer"
                        title={`Koreksi atau override presensi ${row.employeeName}`}
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                        <span>Koreksi / Override</span>
                      </button>
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: MONTHLY ATTENDANCE RECAP */}
        {activeTab === 'monthly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-ink)] uppercase tracking-wider text-[11px] font-semibold">
                  <th className="py-3 px-6">Pegawai</th>
                  <th className="py-3 px-4">Cabang</th>
                  <th className="py-3 px-4">Unit Kerja</th>
                  <th className="py-3 px-4">Hari Kerja</th>
                  <th className="py-3 px-4">Hadir</th>
                  <th className="py-3 px-4">Tepat Waktu</th>
                  <th className="py-3 px-4">Terlambat</th>
                  <th className="py-3 px-4">Lupa Out</th>
                  <th className="py-3 px-4">Cuti/Izin/Sakit</th>
                  <th className="py-3 px-4">Alpa</th>
                  <th className="py-3 px-4 text-end">Jam Lembur</th>
                  <th className="py-3 px-6 text-end whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-hairline)]">
                {loading ? (
                  <TableRowSkeleton columns={12} rows={5} label="Memuat rekapitulasi presensi bulanan..." />
                ) : (
                  filteredMonthlyRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                    <td className="py-3.5 px-6 font-medium text-[var(--nx-ink)]">
                      <div className="font-semibold">{row.employeeName}</div>
                      <div className="text-[11px] text-[var(--nx-ink)] font-mono nx-tabular">{row.employeeCode}</div>
                    </td>
                    <td className="py-3.5 px-4 text-[11px] font-semibold text-[var(--nx-ink)]">
                      {row.branch.toUpperCase()}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--nx-ink)]">
                      <div className="font-medium text-[var(--nx-ink)]">{row.unitName}</div>
                      <div className="text-[10px] text-[var(--nx-ink)]">{row.positionName}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-medium text-[var(--nx-ink)]">
                      {row.totalWorkDays} hari
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-semibold text-[var(--nx-ink)]">
                      {row.presentDays} hari
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular text-[var(--nx-ink)]">
                      {row.onTimeCount}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.lateCount > 0 ? (
                        <div>
                          <span className="font-semibold text-[var(--nx-ink)] font-mono nx-tabular">{row.lateCount}x</span>
                          <span className="text-[10px] text-[var(--nx-ink)] block font-mono nx-tabular">({row.totalLateMinutes} m)</span>
                        </div>
                      ) : (
                        <span className="text-[var(--nx-ink)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.missingCheckoutCount > 0 ? (
                        <span className="font-semibold text-[var(--nx-ink)] font-mono nx-tabular">{row.missingCheckoutCount}x</span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--nx-ink)]">
                      {row.leaveDays + row.permitDays + row.sickDays + row.businessTripDays > 0 ? (
                        <span className="font-mono nx-tabular text-xs">
                          {row.leaveDays} cuti / {row.permitDays} izin / {row.sickDays} sakit
                        </span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.absentDays > 0 ? (
                        <span className="font-semibold text-[var(--nx-ink)] font-mono nx-tabular">{row.absentDays} hari</span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-end font-mono nx-tabular font-semibold text-[var(--nx-ink)]">
                      {row.overtimeHours} jam
                    </td>
                    <td className="py-3.5 px-6 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMonth(row.periodMonth);
                          setSearchQuery(row.employeeName);
                          setActiveTab('daily');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-ink)]"
                        title={`Lihat laporan harian ${row.employeeName}`}
                      >
                        <Activity className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                        <span>Lihat Harian</span>
                      </button>
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: SHIFTS & SCHEDULE CONFIGURATION */}
        {activeTab === 'shifts' && (
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[var(--nx-ink)] text-sm">
                  Master Jadwal & Shift Kerja (Ponpes At Tibyan)
                </h3>
                <p className="text-xs text-[var(--nx-ink)] mt-0.5">
                  Mendukung kantor tetap, jam mengajar, shift pagi/sore/malam, piket asrama, dan jadwal fleksibel
                </p>
              </div>
              <span className="text-xs font-semibold text-[var(--nx-ink)] nx-tabular shrink-0">
                {shifts.length} Pola Shift Aktif
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {shifts.map((shift) => (
                <div
                  key={shift.id}
                  className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-3.5 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[10px] uppercase font-semibold tracking-wider text-[var(--nx-ink)]">
                          {shift.schedule_category.replace('_', ' ')}
                        </span>
                        <h4 className="font-bold text-[var(--nx-ink)] text-sm mt-1">
                          {shift.name}
                        </h4>
                      </div>
                      {shift.is_overnight ? (
                        <span title="Overnight Shift" className="shrink-0">
                          <Moon className="w-4 h-4 text-[var(--nx-ink)]" />
                        </span>
                      ) : (
                        <Sun className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                      )}
                    </div>

                    <p className="text-xs text-[var(--nx-ink)] leading-relaxed">{shift.description}</p>

                    <div className="pt-2 border-t border-[var(--nx-hairline)] text-xs space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-[var(--nx-ink)]">Jam Kerja:</span>
                        <span className="font-mono nx-tabular font-semibold text-[var(--nx-ink)]">
                          {shift.start_time && shift.end_time
                            ? `${shift.start_time.slice(0, 5)} - ${shift.end_time.slice(0, 5)} WIB`
                            : 'Fleksibel (Min 8 Jam)'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--nx-ink)]">Toleransi Terlambat:</span>
                        <span className="font-semibold font-mono nx-tabular text-[var(--nx-ink)]">
                          {shift.tolerance_late_minutes} menit
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--nx-ink)]">Istirahat:</span>
                        <span className="text-[var(--nx-ink)] font-mono nx-tabular">
                          {shift.break_duration_minutes} menit
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--nx-hairline)] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono nx-tabular text-[var(--nx-ink)] font-semibold">
                      ID: {shift.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActionMessage(
                          `Ketentuan Shift "${shift.name}": Jam ${shift.start_time?.slice(0, 5) || '07:30'} - ${shift.end_time?.slice(0, 5) || '15:30'} WIB, Toleransi ${shift.tolerance_late_minutes} menit.`
                        );
                        setTimeout(() => setActionMessage(null), 4000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-ink)]"
                      title={`Lihat ketentuan jam dan toleransi shift ${shift.name}`}
                    >
                      <Clock className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                      <span>Rincian Ketentuan</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: GATEWAY & SOLUTION P208 HARDWARE STATUS */}
        {activeTab === 'gateway' && (
          <div className="p-6 space-y-6">
            {/* Terminal Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {devices.map((device) => {
                return (
                  <div
                    key={device.id}
                    className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] relative overflow-hidden space-y-4"
                  >
                    <div className="absolute top-0 inset-x-0 h-1.5 bg-[var(--nx-ink)]" />
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-[var(--nx-ink)] text-sm">{device.name}</h3>
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                device.status === 'online'
                                  ? 'bg-[var(--nx-ink)]'
                                  : 'border border-[var(--nx-ink)] bg-transparent'
                              }`}
                            />
                            <span>{device.status.toUpperCase()}</span>
                          </span>
                        </div>
                        <p className="text-xs font-mono text-[var(--nx-ink)] mt-0.5">
                          Model: {device.vendor} {device.model} ({device.local_identifier})
                        </p>
                      </div>
                      <div className="text-end text-xs text-[var(--nx-ink)]">
                        <div>LAN: <span className="font-mono nx-tabular font-semibold text-[var(--nx-ink)]">{device.ip_address || '192.168.x.208'}</span></div>
                        <div className="font-mono nx-tabular text-[11px] text-[var(--nx-ink)]">{device.firmware_version}</div>
                      </div>
                    </div>

                    {/* Quick Simulation Actions */}
                    <div className="pt-4 border-t border-[var(--nx-hairline)] space-y-2.5">
                      <div className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider">
                        Simulasi & Aksi Gateway Solution P208:
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSimulateKnownPunch(device)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-ink)]"
                          title="Simulasi scan presensi pegawai terdaftar pada mesin ini"
                        >
                          <Zap className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                          <span>Simulasi Scan Pegawai</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSimulateUnknownPunch(device)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-ink)]"
                          title="Simulasi scan ID Enroll baru yang memicu karantina"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                          <span>Simulasi ID Asing (Quarantine)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSimulateHeartbeat(device)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-ink)]"
                          title="Periksa status keterhubungan mesin presensi cabang"
                        >
                          <Send className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                          <span>Cek Koneksi</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quarantined Events Alert & Table */}
            {quarantinedEvents.length > 0 && (
              <div className="p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] space-y-3">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-[var(--nx-ink)]" />
                    <h4 className="font-bold text-[var(--nx-ink)] text-xs">
                      Peringatan Karantina Event Fingerprint ({quarantinedEvents.length} Unknown ID)
                    </h4>
                  </div>
                </div>
                <div className="bg-[var(--nx-surface)] overflow-x-auto rounded-2xl border border-[var(--nx-hairline)]">
                  <table className="w-full text-start text-xs">
                    <thead>
                      <tr className="border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-ink)] text-[11px] uppercase tracking-wider font-semibold">
                        <th className="py-2.5 px-3">Perangkat</th>
                        <th className="py-2.5 px-3">PIN / Device User ID</th>
                        <th className="py-2.5 px-3">Waktu Scan</th>
                        <th className="py-2.5 px-3 text-end whitespace-nowrap">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nx-hairline)]">
                      {quarantinedEvents.map((event) => (
                        <tr key={event.id} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                          <td className="py-2.5 px-3 text-[var(--nx-ink)] font-medium">{event.device?.name || 'Solution P208'}</td>
                          <td className="py-2.5 px-3 font-mono nx-tabular font-semibold text-[var(--nx-ink)]">
                            {event.device_user_id}
                          </td>
                          <td className="py-2.5 px-3 font-mono nx-tabular text-[var(--nx-ink)]">
                            {new Date(event.occurred_at).toLocaleTimeString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-end whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedQuarantineEvent(event);
                                setMappingModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors duration-150 cursor-pointer bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90"
                              title="Petakan PIN Solution P208 ini ke akun pegawai"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Petakan ke Pegawai</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quarantined ID Mapping Modal */}
      <DeviceMappingModal
        event={selectedQuarantineEvent}
        isOpen={mappingModalOpen}
        onClose={() => {
          setMappingModalOpen(false);
          setSelectedQuarantineEvent(null);
        }}
        onResolve={handleResolveQuarantine}
      />

      {/* Attendance Override Modal */}
      <AttendanceOverrideModal
        row={selectedRowForOverride}
        isOpen={overrideModalOpen}
        onClose={() => {
          setOverrideModalOpen(false);
          setSelectedRowForOverride(null);
        }}
        onSuccess={() => void loadData()}
        onSaveOverride={handleSaveOverride}
      />
    </div>
  );
};
