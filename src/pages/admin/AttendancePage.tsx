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
      setActionMessage(`Heartbeat gateway ${device.name} berhasil diperbarui.`);
      void loadData();
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionMessage(`Heartbeat error: ${msg}`);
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
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-xl">
              <Clock className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Presensi & Jadwal Kerja Yayasan
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jadwal kantor tetap, jam mengajar, shift pagi/sore/malam, piket, dan laporan presensi harian/bulanan
              </p>
            </div>
          </div>
        </div>

        {/* Global Branch Filter & Refresh */}
        <div className="flex items-center gap-3">
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-medium">
            <button
              onClick={() => setSelectedBranch('all')}
              className={`px-3 py-1.5 rounded-lg transition ${
                selectedBranch === 'all'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm font-semibold'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Semua Cabang
            </button>
            <button
              onClick={() => setSelectedBranch('ikhwan')}
              className={`px-3 py-1.5 rounded-lg transition ${
                selectedBranch === 'ikhwan'
                  ? 'bg-emerald-600 text-white shadow-sm font-semibold'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Kampus Ikhwan
            </button>
            <button
              onClick={() => setSelectedBranch('akhwat')}
              className={`px-3 py-1.5 rounded-lg transition ${
                selectedBranch === 'akhwat'
                  ? 'bg-purple-600 text-white shadow-sm font-semibold'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Kampus Akhwat
            </button>
          </div>

          <button
            onClick={() => void loadData()}
            className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
            title="Muat Ulang"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-200 animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span className="font-medium">{actionMessage}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tepat Waktu (Hari Ini)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-emerald-600 dark:text-emerald-400">
            {onTimeCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Sesuai batas toleransi shift</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Terlambat</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-amber-600 dark:text-amber-400">
            {lateCount}
          </div>
          <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">Melebihi toleransi menit</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Lupa Check-out / Missing</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-rose-600 dark:text-rose-400">
            {missingCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Tap masuk tanpa tap pulang</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Izin / Cuti / Sakit / Dinas</span>
            <Calendar className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-indigo-600 dark:text-indigo-400">
            {leaveCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Terverifikasi sistem</div>
        </div>
      </div>

      {/* Main Tab Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Tab Headers */}
        <div className="border-b border-slate-200 dark:border-slate-800 px-6 pt-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex gap-6 overflow-x-auto">
            <button
              onClick={() => setActiveTab('daily')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'daily'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>Laporan Presensi Harian ({filteredDailyRows.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('monthly')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'monthly'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Rekapitulasi Bulanan ({filteredMonthlyRows.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('shifts')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'shifts'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>Konfigurasi Shift & Jadwal ({shifts.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('gateway')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'gateway'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <HardDrive className="w-4 h-4" />
              <span>Terminal Solution P208 LAN ({mappings.length} PIN)</span>
            </button>
          </div>

          {/* Action Tools based on active tab */}
          {activeTab === 'daily' && (
            <div className="pb-3 flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AttendanceStatusExpanded | 'all')}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none"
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
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari pegawai..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none w-36"
                />
              </div>
            </div>
          )}

          {activeTab === 'monthly' && (
            <div className="pb-3 flex items-center gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none"
              />
              <button
                onClick={handleExportMonthlyCsv}
                className="px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-xl transition flex items-center gap-1.5 shadow-sm"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Ekspor CSV</span>
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: DAILY ATTENDANCE REPORT */}
        {activeTab === 'daily' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-6">Pegawai</th>
                  <th className="py-3 px-4">Cabang & Unit</th>
                  <th className="py-3 px-4">Jadwal / Shift</th>
                  <th className="py-3 px-4">Jam Masuk</th>
                  <th className="py-3 px-4">Jam Pulang</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Keterlambatan</th>
                  <th className="py-3 px-4">Lembur</th>
                  <th className="py-3 px-6 text-right">Aksi HR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDailyRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-white">
                      <div className="font-semibold">{row.employeeName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{row.employeeCode}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium mr-1.5 ${
                          row.branch === 'ikhwan'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                        }`}
                      >
                        {row.branch.toUpperCase()}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{row.unitName}</span>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-700 dark:text-slate-300">
                      {row.shiftName}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-medium text-slate-800 dark:text-slate-200">
                      {row.checkInTime ? new Date(row.checkInTime).toLocaleTimeString('id-ID') : '-'}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-medium text-slate-800 dark:text-slate-200">
                      {row.checkOutTime ? new Date(row.checkOutTime).toLocaleTimeString('id-ID') : '-'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                          row.status === 'on_time'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                            : row.status === 'late'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                            : row.status === 'missing_checkout'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'
                            : row.status === 'leave' || row.status === 'permit'
                            ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {row.status.replace('_', ' ').toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {row.lateMinutes > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          +{row.lateMinutes} menit
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.overtimeMinutes > 0 ? (
                        <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                          +{row.overtimeMinutes} m
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <button
                        onClick={() => {
                          setSelectedRowForOverride(row);
                          setOverrideModalOpen(true);
                        }}
                        className="px-2.5 py-1 text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 rounded-lg border border-indigo-200 dark:border-indigo-800 transition flex items-center gap-1 ml-auto"
                      >
                        <Edit3 className="w-3 h-3" />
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
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500">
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
                  <th className="py-3 px-6 text-right">Jam Lembur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMonthlyRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-white">
                      <div className="font-semibold">{row.employeeName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{row.employeeCode}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          row.branch === 'ikhwan'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                        }`}
                      >
                        {row.branch.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                      <div>{row.unitName}</div>
                      <div className="text-[10px] text-slate-400">{row.positionName}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-medium text-slate-700 dark:text-slate-300">
                      {row.totalWorkDays} hari
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {row.presentDays} hari
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {row.onTimeCount}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.lateCount > 0 ? (
                        <div>
                          <span className="font-bold text-amber-600">{row.lateCount}x</span>
                          <span className="text-[10px] text-slate-400 block">({row.totalLateMinutes} m)</span>
                        </div>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.missingCheckoutCount > 0 ? (
                        <span className="font-bold text-rose-600">{row.missingCheckoutCount}x</span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                      {row.leaveDays + row.permitDays + row.sickDays + row.businessTripDays > 0 ? (
                        <span>
                          {row.leaveDays} cuti / {row.permitDays} izin / {row.sickDays} sakit
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.absentDays > 0 ? (
                        <span className="font-bold text-rose-600">{row.absentDays} hari</span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                      {row.overtimeHours} jam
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
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                Master Jadwal & Shift Kerja (Ponpes At Tibyan)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mendukung kantor tetap, jam mengajar, shift pagi/sore/malam, piket asrama, dan jadwal fleksibel
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {shifts.map((shift) => (
                <div
                  key={shift.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                        {shift.schedule_category.replace('_', ' ')}
                      </span>
                      <h4 className="font-bold text-slate-900 dark:text-white text-sm mt-1.5">
                        {shift.name}
                      </h4>
                    </div>
                    {shift.is_overnight ? (
                      <span className="p-1.5 rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400" title="Overnight Shift">
                        <Moon className="w-4 h-4" />
                      </span>
                    ) : (
                      <span className="p-1.5 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                        <Sun className="w-4 h-4" />
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">{shift.description}</p>

                  <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Jam Kerja:</span>
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {shift.start_time && shift.end_time
                          ? `${shift.start_time.slice(0, 5)} - ${shift.end_time.slice(0, 5)} WIB`
                          : 'Fleksibel (Min 8 Jam)'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Toleransi Terlambat:</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {shift.tolerance_late_minutes} menit
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Istirahat:</span>
                      <span className="text-slate-700 dark:text-slate-300">
                        {shift.break_duration_minutes} menit
                      </span>
                    </div>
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
                    className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden"
                  >
                    <div
                      className={`absolute top-0 left-0 right-0 h-1 ${
                        isIkhwan ? 'bg-emerald-500' : 'bg-purple-500'
                      }`}
                    />
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-900 dark:text-white">{device.name}</h3>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              device.status === 'online'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                            }`}
                          >
                            {device.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-400 mt-0.5">
                          Model: {device.vendor} {device.model} ({device.local_identifier})
                        </p>
                      </div>
                      <div className="text-right text-xs text-slate-500">
                        <div>LAN: {device.ip_address || '192.168.x.208'}</div>
                        <div className="font-mono text-[11px] text-slate-400">{device.firmware_version}</div>
                      </div>
                    </div>

                    {/* Quick Simulation Actions */}
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => void handleSimulateKnownPunch(device)}
                        className="px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-xl transition flex items-center gap-1.5"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>Simulasi Scan Pegawai</span>
                      </button>
                      <button
                        onClick={() => void handleSimulateUnknownPunch(device)}
                        className="px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 rounded-xl transition flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Simulasi ID Asing (Quarantine)</span>
                      </button>
                      <button
                        onClick={() => void handleSimulateHeartbeat(device)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Heartbeat</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quarantined Events Alert & Table */}
            {quarantinedEvents.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                    <h4 className="font-bold text-amber-900 dark:text-amber-200 text-xs">
                      Peringatan Karantina Event Fingerprint ({quarantinedEvents.length} Unknown ID)
                    </h4>
                  </div>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300">
                      <th className="py-2 px-3">Perangkat</th>
                      <th className="py-2 px-3">PIN / Device User ID</th>
                      <th className="py-2 px-3">Waktu Scan</th>
                      <th className="py-2 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100 dark:divide-amber-900/40">
                    {quarantinedEvents.map((event) => (
                      <tr key={event.id}>
                        <td className="py-2 px-3">{event.device?.name || 'Solution P208'}</td>
                        <td className="py-2 px-3 font-mono font-bold text-amber-700">
                          {event.device_user_id}
                        </td>
                        <td className="py-2 px-3 font-mono">
                          {new Date(event.occurred_at).toLocaleTimeString('id-ID')}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            onClick={() => {
                              setSelectedQuarantineEvent(event);
                              setMappingModalOpen(true);
                            }}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-medium text-xs"
                          >
                            Petakan ke Pegawai
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
