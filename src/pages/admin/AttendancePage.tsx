// src/pages/admin/AttendancePage.tsx
// Solution P208 Fingerprint Terminal, Gateway Health & Attendance Management

import React, { useState, useEffect } from 'react';
import {
  FingerprintDevice,
  FingerprintMapping,
  RawFingerprintEvent,
  AttendanceRecord,
} from '@/types/fingerprint';
import { fingerprintService } from '@/services/fingerprintService';
import { DeviceMappingModal } from '@/components/fingerprint/DeviceMappingModal';
import {
  Activity,
  AlertTriangle,
  Clock,
  CheckCircle2,
  RefreshCw,
  Search,
  HardDrive,
  Users,
  ShieldCheck,
  Send,
  Zap,
} from 'lucide-react';

export const AttendancePage: React.FC = () => {
  const [devices, setDevices] = useState<FingerprintDevice[]>([]);
  const [quarantinedEvents, setQuarantinedEvents] = useState<RawFingerprintEvent[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [mappings, setMappings] = useState<FingerprintMapping[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBranch, setSelectedBranch] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const [activeTab, setActiveTab] = useState<'attendance' | 'mappings' | 'gateway'>('attendance');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));

  // Modal State
  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [selectedQuarantineEvent, setSelectedQuarantineEvent] = useState<RawFingerprintEvent | null>(null);

  // Simulation Feedback
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [devList, qEvents, attList, mapList] = await Promise.all([
        fingerprintService.getDevices(),
        fingerprintService.getQuarantinedEvents(),
        fingerprintService.getAttendanceRecords({ date: selectedDate }),
        fingerprintService.getMappings(),
      ]);
      setDevices(devList);
      setQuarantinedEvents(qEvents);
      setAttendanceRecords(attList);
      setMappings(mapList);
    } catch (err) {
      console.error('Failed to load fingerprint data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [selectedDate]);

  // Simulate Normal Punch (Known Employee)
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

  // Simulate Unknown Punch (Quarantine Trigger)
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
      setActionMessage(`Pemetaan PIN berhasil disimpan & presensi dinormalisasi!`);
      void loadData();
      setTimeout(() => setActionMessage(null), 4000);
    }
  };

  const filteredAttendance = attendanceRecords.filter((rec) => {
    if (selectedBranch !== 'all') {
      const isIkhwan = rec.institution_id === '11111111-1111-1111-1111-111111111111';
      if (selectedBranch === 'ikhwan' && !isIkhwan) return false;
      if (selectedBranch === 'akhwat' && isIkhwan) return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = rec.employee?.full_name.toLowerCase().includes(q);
      const matchCode = rec.employee?.employee_code.toLowerCase().includes(q);
      if (!matchName && !matchCode) return false;
    }
    return true;
  });

  // KPI Calculations
  const onTimeCount = attendanceRecords.filter((r) => r.status === 'on_time').length;
  const lateCount = attendanceRecords.filter((r) => r.status === 'late').length;
  const earlyLeaveCount = attendanceRecords.filter((r) => r.status === 'early_leave').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-20">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-xl">
              <Clock className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Presensi & Gateway Solution P208
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Integrasi mesin fingerprint lokal LAN cabang Ikhwan & Akhwat via Gateway Service
              </p>
            </div>
          </div>
        </div>

        {/* Global Controls */}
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

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Terminal LAN</span>
            <HardDrive className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-slate-900 dark:text-white">
            {devices.filter((d) => d.status === 'online').length} / {devices.length}
          </div>
          <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Semua Mesin Online
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tepat Waktu</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-emerald-600 dark:text-emerald-400">
            {onTimeCount}
          </div>
          <div className="text-xs text-slate-400 mt-1">Sesuai jam kerja yayasan</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Terlambat / Pulang Awal</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-amber-600 dark:text-amber-400">
            {lateCount + earlyLeaveCount}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {lateCount} terlambat, {earlyLeaveCount} pulang awal
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Karantina Unknown ID</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-rose-600 dark:text-rose-400">
            {quarantinedEvents.length}
          </div>
          <div className="text-xs text-rose-500 mt-1">Perlu pemetaan admin HR</div>
        </div>
      </div>

      {/* Terminal Device Status Cards (Solution P208 Cabang Ikhwan & Akhwat) */}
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

              {/* Status details */}
              <div className="grid grid-cols-3 gap-2 mt-4 p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl text-xs border border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-slate-400 block">Heartbeat:</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {device.last_heartbeat ? 'Aktif (1m)' : 'Belum sync'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Outbox Pending:</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {device.pending_outbox_count} item
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Dead-Letter:</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {device.dead_letter_count} item
                  </span>
                </div>
              </div>

              {/* Quick Actions / Diagnostic Simulation */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void handleSimulateKnownPunch(device)}
                  className="px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl transition flex items-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Simulasi Scan Pegawai</span>
                </button>
                <button
                  onClick={() => void handleSimulateUnknownPunch(device)}
                  className="px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 rounded-xl transition flex items-center gap-1.5"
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

      {/* Quarantined Raw Events Banner & Action */}
      {quarantinedEvents.length > 0 && (
        <div className="p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 rounded-xl">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-amber-900 dark:text-amber-200 text-sm">
                  Peringatan Karantina Event Fingerprint ({quarantinedEvents.length} Unknown ID)
                </h3>
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Mesin membaca PIN yang belum dipetakan ke profil pegawai. Event tidak otomatis membuat pegawai.
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-300">
                  <th className="py-2 px-3">Perangkat</th>
                  <th className="py-2 px-3">PIN / Device User ID</th>
                  <th className="py-2 px-3">Waktu Scan</th>
                  <th className="py-2 px-3">Alasan Karantina</th>
                  <th className="py-2 px-3 text-right">Aksi Resolusi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100 dark:divide-amber-900/40">
                {quarantinedEvents.map((event) => (
                  <tr key={event.id} className="hover:bg-amber-100/40 dark:hover:bg-amber-900/20">
                    <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                      {event.device?.name || 'Solution P208'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-bold font-mono text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 rounded">
                        {event.device_user_id}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                      {new Date(event.occurred_at).toLocaleTimeString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-amber-700 dark:text-amber-400">
                      {event.quarantine_reason || 'Unknown ID'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={() => {
                          setSelectedQuarantineEvent(event);
                          setMappingModalOpen(true);
                        }}
                        className="px-3 py-1 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white rounded-lg font-medium shadow-sm transition"
                      >
                        Petakan ke Pegawai
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tabs & Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Tab Headers */}
        <div className="border-b border-slate-200 dark:border-slate-800 px-6 pt-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex gap-6">
            <button
              onClick={() => setActiveTab('attendance')}
              className={`pb-4 text-sm font-semibold border-b-2 transition flex items-center gap-2 ${
                activeTab === 'attendance'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>Log Presensi Harian ({filteredAttendance.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('mappings')}
              className={`pb-4 text-sm font-semibold border-b-2 transition flex items-center gap-2 ${
                activeTab === 'mappings'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Pemetaan PIN Mesin ({mappings.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('gateway')}
              className={`pb-4 text-sm font-semibold border-b-2 transition flex items-center gap-2 ${
                activeTab === 'gateway'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Spesifikasi Gateway & LAN</span>
            </button>
          </div>

          {/* Date Picker & Search for Attendance */}
          {activeTab === 'attendance' && (
            <div className="pb-3 flex items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none"
              />
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari pegawai..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none w-44"
                />
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: Attendance Table */}
        {activeTab === 'attendance' && (
          <div className="overflow-x-auto">
            {filteredAttendance.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Clock className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-sm font-medium">Belum ada rekaman presensi pada tanggal ini.</p>
                <p className="text-xs mt-1">
                  Gunakan tombol "Simulasi Scan Pegawai" di atas untuk mencoba aliran presensi.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-6">Pegawai</th>
                    <th className="py-3 px-6">Cabang</th>
                    <th className="py-3 px-6">Tipe Check</th>
                    <th className="py-3 px-6">Waktu Punch</th>
                    <th className="py-3 px-6">Status</th>
                    <th className="py-3 px-6">Keterlambatan</th>
                    <th className="py-3 px-6">Sumber</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAttendance.map((rec) => {
                    const isIkhwan = rec.institution_id === '11111111-1111-1111-1111-111111111111';
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-white">
                          <div className="font-semibold">{rec.employee?.full_name || 'Pegawai'}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {rec.employee?.employee_code || '-'}
                          </div>
                        </td>
                        <td className="py-3.5 px-6">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              isIkhwan
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                            }`}
                          >
                            {isIkhwan ? 'Ikhwan' : 'Akhwat'}
                          </span>
                        </td>
                        <td className="py-3.5 px-6">
                          <span className="font-medium text-slate-700 dark:text-slate-300 uppercase">
                            {rec.check_type.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 font-mono font-medium text-slate-800 dark:text-slate-200">
                          {new Date(rec.occurred_at).toLocaleTimeString('id-ID')}
                        </td>
                        <td className="py-3.5 px-6">
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                              rec.status === 'on_time'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                                : rec.status === 'late'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'
                            }`}
                          >
                            {rec.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3.5 px-6">
                          {rec.minutes_late > 0 ? (
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
                              +{rec.minutes_late} menit
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-3.5 px-6 text-slate-500 font-mono text-[11px]">
                          {rec.source}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 2: Fingerprint Mappings Table */}
        {activeTab === 'mappings' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-6">Mesin P208</th>
                  <th className="py-3 px-6">PIN / Enroll ID</th>
                  <th className="py-3 px-6">Pegawai Terdaftar</th>
                  <th className="py-3 px-6">Tanggal Verifikasi</th>
                  <th className="py-3 px-6">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {mappings.map((map) => (
                  <tr key={map.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-white">
                      {map.device?.name || 'Solution P208'}
                    </td>
                    <td className="py-3.5 px-6">
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800">
                        {map.device_user_id}
                      </span>
                    </td>
                    <td className="py-3.5 px-6">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {map.employee?.full_name}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {map.employee?.employee_code}
                      </div>
                    </td>
                    <td className="py-3.5 px-6 text-slate-500 font-mono">
                      {new Date(map.verified_at).toLocaleDateString('id-ID')}
                    </td>
                    <td className="py-3.5 px-6 text-slate-400">{map.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Gateway Architecture & Specifications */}
        {activeTab === 'gateway' && (
          <div className="p-6 space-y-4 text-xs text-slate-600 dark:text-slate-300">
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
              <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Arsitektur Adapter-First Solution P208
              </h4>
              <p>
                Sesuai dokumen arsitektur Yayasan Ponpes At Tibyan, browser tidak boleh terhubung langsung ke mesin fingerprint Solution P208. Gateway lokal berjalan pada komputer always-on di LAN masing-masing cabang.
              </p>
              <div className="font-mono text-[11px] bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto">
                P208 (LAN) &rarr; Mock/Vendor Adapter &rarr; Normalizer &rarr; Local SQLite Outbox &rarr; Retry Worker &rarr; HTTPS Ingestion &rarr; PostgreSQL (Supabase)
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h5 className="font-semibold text-slate-900 dark:text-white mb-2">
                  Aturan Keamanan & Karantina:
                </h5>
                <ul className="list-disc pl-4 space-y-1 text-slate-500 dark:text-slate-400">
                  <li>ID asing tidak otomatis dibuat menjadi pegawai baru.</li>
                  <li>Event unknown otomatis masuk antrean karantina.</li>
                  <li>Deduplikasi berbasis transaction_id mencegah presensi ganda.</li>
                  <li>Token gateway diisolasi dari frontend client.</li>
                </ul>
              </div>

              <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h5 className="font-semibold text-slate-900 dark:text-white mb-2">
                  Status Adapter Vendor Nyata:
                </h5>
                <p className="text-amber-600 dark:text-amber-400 font-semibold mb-1">
                  BLOCKED_AWAITING_VENDOR_SDK
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  Protokol dan port Solution P208 tidak ditebak. Adapter fisik akan diaktifkan setelah dokumentasi SDK/API vendor resmi diterima teknisi yayasan.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mapping Modal */}
      <DeviceMappingModal
        event={selectedQuarantineEvent}
        isOpen={mappingModalOpen}
        onClose={() => {
          setMappingModalOpen(false);
          setSelectedQuarantineEvent(null);
        }}
        onResolve={handleResolveQuarantine}
      />
    </div>
  );
};
