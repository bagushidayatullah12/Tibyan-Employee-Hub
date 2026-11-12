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
import { DeviceMappingModal } from '@/components/fingerprint/DeviceMappingModal';
import { AttendanceOverrideModal } from '@/components/attendance/AttendanceOverrideModal';
import { NativeSelect } from '@/components/ui';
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

    const csvLines = [headers.join(',')];
    for (const r of monthlyRows) {
      csvLines.push(
        [
          r.employeeCode,
          `"${r.employeeName}"`,
          r.branch,
          `"${r.unitName}"`,
          `"${r.positionName}"`,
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
        ].join(',')
      );
    }

    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap_Presensi_Bulanan_${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
            <div className="w-11 h-11 rounded-2xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-[var(--nx-text)]">
                Presensi & Jadwal Kerja Yayasan
              </h1>
              <p className="text-xs text-[var(--nx-text-2)]">
                Jadwal kantor tetap, jam mengajar, shift pagi/sore/malam, piket, dan laporan presensi harian/bulanan
              </p>
            </div>
          </div>
        </div>

        {/* Global Branch Filter & Refresh */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center bg-[var(--nx-field)] p-1 rounded-full text-xs font-semibold border border-[var(--nx-hairline)]">
            <button
              type="button"
              onClick={() => setSelectedBranch('all')}
              className={`px-3 py-1.5 rounded-full transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                selectedBranch === 'all'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white font-semibold'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)] font-medium'
              }`}
            >
              Semua Cabang
            </button>
            <button
              type="button"
              onClick={() => setSelectedBranch('ikhwan')}
              className={`px-3 py-1.5 rounded-full transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                selectedBranch === 'ikhwan'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white font-semibold'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)] font-medium'
              }`}
            >
              Kampus Ikhwan
            </button>
            <button
              type="button"
              onClick={() => setSelectedBranch('akhwat')}
              className={`px-3 py-1.5 rounded-full transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                selectedBranch === 'akhwat'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white font-semibold'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)] font-medium'
              }`}
            >
              Kampus Akhwat
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            className="p-2.5 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] cursor-pointer text-[var(--nx-brand)] transition-colors"
            title="Muat Ulang Data Presensi"
            aria-label="Muat Ulang Data Presensi"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[var(--nx-brand)]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionMessage && (
        <div className="p-4 bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] rounded-2xl flex items-center gap-3 text-sm text-[var(--nx-text)] animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 text-[var(--nx-success)] shrink-0" />
          <span className="font-semibold">{actionMessage}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)]">
            <span className="font-semibold">Tepat Waktu (Hari Ini)</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4 text-[var(--nx-success)]" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-success)] nx-tabular">
            {onTimeCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)]">Sesuai batas toleransi shift</div>
        </div>

        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)]">
            <span className="font-semibold">Terlambat</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-warning-bg)] border border-[var(--nx-hairline)] flex items-center justify-center">
              <Clock className="w-4 h-4 text-[var(--nx-warning)]" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-warning)] nx-tabular">
            {lateCount}
          </div>
          <div className="text-[11px] text-[var(--nx-warning)] font-medium">Melebihi toleransi menit</div>
        </div>

        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)]">
            <span className="font-semibold">Lupa Check-out / Missing</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline)] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4 text-[var(--nx-danger)]" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-danger)] nx-tabular">
            {missingCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)]">Tap masuk tanpa tap pulang</div>
        </div>

        <div className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)]">
            <span className="font-semibold">Izin / Cuti / Sakit / Dinas</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] flex items-center justify-center">
              <Calendar className="w-4 h-4 text-[var(--nx-brand)]" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-[var(--nx-brand)] nx-tabular">
            {leaveCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)]">Terverifikasi sistem</div>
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
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              <span>Laporan Presensi Harian</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'daily'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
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
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Rekapitulasi Bulanan</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'monthly'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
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
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>Konfigurasi Shift & Jadwal</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'shifts'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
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
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>Terminal Solution P208 LAN</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold nx-tabular transition-colors ${
                  activeTab === 'gateway'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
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
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text-2)]">
              <Activity className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>Filter Presensi Harian:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-[var(--nx-surface)] px-3 py-1.5 rounded-full border border-[var(--nx-hairline)] focus-within:border-[var(--nx-focus)]">
                <Calendar className="w-3.5 h-3.5 text-[var(--nx-text-2)] shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="text-xs font-semibold bg-transparent text-[var(--nx-text)] focus:outline-none cursor-pointer nx-tabular"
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
                <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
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
                  className="px-3 py-1.5 text-xs font-semibold text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)] rounded-full border border-[var(--nx-hairline)] transition cursor-pointer"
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
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text-2)]">
              <FileSpreadsheet className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>Periode & Ekspor Rekapitulasi:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-[var(--nx-surface)] px-3 py-1.5 rounded-full border border-[var(--nx-hairline)] focus-within:border-[var(--nx-focus)]">
                <Calendar className="w-3.5 h-3.5 text-[var(--nx-text-2)] shrink-0" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="text-xs font-semibold bg-transparent text-[var(--nx-text)] focus:outline-none cursor-pointer nx-tabular"
                  aria-label="Pilih Bulan Presensi"
                />
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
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
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-100" />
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
                <tr className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-text-2)] uppercase tracking-wider text-[11px] font-semibold">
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
                {filteredDailyRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                    <td className="py-3.5 px-6 font-medium text-[var(--nx-text)]">
                      <div className="font-semibold">{row.employeeName}</div>
                      <div className="text-[11px] text-[var(--nx-text-3)] font-mono nx-tabular">{row.employeeCode}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)] me-1.5">
                        {row.branch.toUpperCase()}
                      </span>
                      <span className="text-[var(--nx-text-2)]">{row.unitName}</span>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[var(--nx-text-2)]">
                      {row.shiftName}
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-medium text-[var(--nx-text)]">
                      {row.checkInTime ? new Date(row.checkInTime).toLocaleTimeString('id-ID') : '-'}
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-medium text-[var(--nx-text)]">
                      {row.checkOutTime ? new Date(row.checkOutTime).toLocaleTimeString('id-ID') : '-'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium text-[11px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            row.status === 'on_time'
                              ? 'bg-emerald-600'
                              : row.status === 'late'
                              ? 'bg-amber-500'
                              : row.status === 'missing_checkout'
                              ? 'bg-rose-600'
                              : row.status === 'leave' || row.status === 'permit'
                              ? 'bg-sky-600'
                              : 'bg-slate-400'
                          }`}
                        />
                        <span className="capitalize">{row.status.replace('_', ' ')}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {row.lateMinutes > 0 ? (
                        <span className="text-[var(--nx-warning)] font-semibold font-mono nx-tabular">
                          +{row.lateMinutes} menit
                        </span>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.overtimeMinutes > 0 ? (
                        <span className="text-[var(--nx-brand)] font-semibold font-mono nx-tabular">
                          +{row.overtimeMinutes} m
                        </span>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRowForOverride(row);
                          setOverrideModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-xs font-medium text-[var(--nx-text)] transition-colors cursor-pointer"
                        title={`Koreksi atau override presensi ${row.employeeName}`}
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[var(--nx-text-2)]" />
                        <span>Koreksi / Override</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: MONTHLY ATTENDANCE RECAP */}
        {activeTab === 'monthly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-text-2)] uppercase tracking-wider text-[11px] font-semibold">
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
                {filteredMonthlyRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                    <td className="py-3.5 px-6 font-medium text-[var(--nx-text)]">
                      <div className="font-semibold">{row.employeeName}</div>
                      <div className="text-[11px] text-[var(--nx-text-3)] font-mono nx-tabular">{row.employeeCode}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                        {row.branch.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[var(--nx-text-2)]">
                      <div className="font-medium text-[var(--nx-text)]">{row.unitName}</div>
                      <div className="text-[10px] text-[var(--nx-text-3)]">{row.positionName}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-medium text-[var(--nx-text)]">
                      {row.totalWorkDays} hari
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular font-semibold text-[var(--nx-success)]">
                      {row.presentDays} hari
                    </td>
                    <td className="py-3.5 px-4 font-mono nx-tabular text-[var(--nx-text)]">
                      {row.onTimeCount}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.lateCount > 0 ? (
                        <div>
                          <span className="font-semibold text-[var(--nx-warning)] font-mono nx-tabular">{row.lateCount}x</span>
                          <span className="text-[10px] text-[var(--nx-text-3)] block font-mono nx-tabular">({row.totalLateMinutes} m)</span>
                        </div>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.missingCheckoutCount > 0 ? (
                        <span className="font-semibold text-[var(--nx-danger)] font-mono nx-tabular">{row.missingCheckoutCount}x</span>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--nx-text)]">
                      {row.leaveDays + row.permitDays + row.sickDays + row.businessTripDays > 0 ? (
                        <span className="font-mono nx-tabular text-xs">
                          {row.leaveDays} cuti / {row.permitDays} izin / {row.sickDays} sakit
                        </span>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.absentDays > 0 ? (
                        <span className="font-semibold text-[var(--nx-danger)] font-mono nx-tabular">{row.absentDays} hari</span>
                      ) : (
                        <span className="text-[var(--nx-text-3)]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-end font-mono nx-tabular font-semibold text-[var(--nx-brand)]">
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-brand)]"
                        title={`Lihat laporan harian ${row.employeeName}`}
                      >
                        <Activity className="w-3.5 h-3.5" />
                        <span>Lihat Harian</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: SHIFTS & SCHEDULE CONFIGURATION */}
        {activeTab === 'shifts' && (
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[var(--nx-text)] text-sm">
                  Master Jadwal & Shift Kerja (Ponpes At Tibyan)
                </h3>
                <p className="text-xs text-[var(--nx-text-2)] mt-0.5">
                  Mendukung kantor tetap, jam mengajar, shift pagi/sore/malam, piket asrama, dan jadwal fleksibel
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] nx-tabular shrink-0">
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
                        <span className="text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                          {shift.schedule_category.replace('_', ' ')}
                        </span>
                        <h4 className="font-bold text-[var(--nx-text)] text-sm mt-2">
                          {shift.name}
                        </h4>
                      </div>
                      {shift.is_overnight ? (
                        <div className="w-8 h-8 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-info)] shrink-0" title="Overnight Shift">
                          <Moon className="w-4 h-4" />
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-warning)] shrink-0">
                          <Sun className="w-4 h-4" />
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">{shift.description}</p>

                    <div className="pt-2 border-t border-[var(--nx-hairline)] text-xs space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-[var(--nx-text-2)]">Jam Kerja:</span>
                        <span className="font-mono nx-tabular font-semibold text-[var(--nx-text)]">
                          {shift.start_time && shift.end_time
                            ? `${shift.start_time.slice(0, 5)} - ${shift.end_time.slice(0, 5)} WIB`
                            : 'Fleksibel (Min 8 Jam)'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--nx-text-2)]">Toleransi Terlambat:</span>
                        <span className="font-semibold font-mono nx-tabular text-[var(--nx-success)]">
                          {shift.tolerance_late_minutes} menit
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--nx-text-2)]">Istirahat:</span>
                        <span className="text-[var(--nx-text-2)] font-mono nx-tabular">
                          {shift.break_duration_minutes} menit
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--nx-hairline)] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono nx-tabular text-[var(--nx-text-3)] font-semibold">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-brand)]"
                      title={`Lihat ketentuan jam dan toleransi shift ${shift.name}`}
                    >
                      <Clock className="w-3.5 h-3.5" />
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
                const isIkhwan = device.local_identifier.includes('ikhwan');
                return (
                  <div
                    key={device.id}
                    className="bg-[var(--nx-surface)] p-5 rounded-2xl border border-[var(--nx-hairline)] relative overflow-hidden space-y-4"
                  >
                    <div
                      className={`absolute top-0 inset-x-0 h-1.5 ${
                        isIkhwan ? 'bg-emerald-600' : 'bg-[var(--nx-brand)]'
                      }`}
                    />
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-[var(--nx-text)] text-sm">{device.name}</h3>
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                device.status === 'online' ? 'bg-emerald-500' : 'bg-rose-600'
                              }`}
                            />
                            <span>{device.status.toUpperCase()}</span>
                          </span>
                        </div>
                        <p className="text-xs font-mono text-[var(--nx-text-2)] mt-0.5">
                          Model: {device.vendor} {device.model} ({device.local_identifier})
                        </p>
                      </div>
                      <div className="text-end text-xs text-[var(--nx-text-2)]">
                        <div>LAN: <span className="font-mono nx-tabular font-semibold text-[var(--nx-text)]">{device.ip_address || '192.168.x.208'}</span></div>
                        <div className="font-mono nx-tabular text-[11px] text-[var(--nx-text-3)]">{device.firmware_version}</div>
                      </div>
                    </div>

                    {/* Quick Simulation Actions */}
                    <div className="pt-4 border-t border-[var(--nx-hairline)] space-y-2.5">
                      <div className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider">
                        Simulasi & Aksi Gateway Solution P208:
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSimulateKnownPunch(device)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-brand)]"
                          title="Simulasi scan presensi pegawai terdaftar pada mesin ini"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>Simulasi Scan Pegawai</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSimulateUnknownPunch(device)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-warning)]"
                          title="Simulasi scan ID Enroll baru yang memicu karantina"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Simulasi ID Asing (Quarantine)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSimulateHeartbeat(device)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-xs font-semibold transition-colors cursor-pointer text-[var(--nx-info)]"
                          title="Periksa status keterhubungan mesin presensi cabang"
                        >
                          <Send className="w-3.5 h-3.5" />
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
              <div className="p-5 rounded-2xl bg-[var(--nx-warning-bg)] border border-[var(--nx-hairline)] space-y-3">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-[var(--nx-warning)]" />
                    <h4 className="font-bold text-[var(--nx-text)] text-xs">
                      Peringatan Karantina Event Fingerprint ({quarantinedEvents.length} Unknown ID)
                    </h4>
                  </div>
                </div>
                <div className="bg-[var(--nx-surface)] overflow-x-auto rounded-2xl border border-[var(--nx-hairline)]">
                  <table className="w-full text-start text-xs">
                    <thead>
                      <tr className="border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-text-2)] text-[11px] uppercase tracking-wider font-semibold">
                        <th className="py-2.5 px-3">Perangkat</th>
                        <th className="py-2.5 px-3">PIN / Device User ID</th>
                        <th className="py-2.5 px-3">Waktu Scan</th>
                        <th className="py-2.5 px-3 text-end whitespace-nowrap">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nx-hairline)]">
                      {quarantinedEvents.map((event) => (
                        <tr key={event.id} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                          <td className="py-2.5 px-3 text-[var(--nx-text)] font-medium">{event.device?.name || 'Solution P208'}</td>
                          <td className="py-2.5 px-3 font-mono nx-tabular font-semibold text-[var(--nx-warning)]">
                            {event.device_user_id}
                          </td>
                          <td className="py-2.5 px-3 font-mono nx-tabular text-[var(--nx-text-2)]">
                            {new Date(event.occurred_at).toLocaleTimeString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-end whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedQuarantineEvent(event);
                                setMappingModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors duration-150 cursor-pointer text-white bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500"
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
