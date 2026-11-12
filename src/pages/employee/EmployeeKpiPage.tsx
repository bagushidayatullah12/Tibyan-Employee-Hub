import { useState, useEffect, useMemo } from 'react';
import {
  Target,
  Printer,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { kpiService } from '../../services/kpiService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import type { EmployeeKpiRecord } from '../../types/kpi';
import { Button } from '../../components/ui';
import { EmptyState } from '../../components/feedback/EmptyState';
import { CardSkeleton } from '../../components/feedback/LoadingSkeleton';

export function EmployeeKpiPage() {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [records, setRecords] = useState<EmployeeKpiRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');

  // Resolve matching employee profile
  const currentEmployee = useMemo(() => {
    const stored = getStoredEmployees();
    return stored.find(
      (e) =>
        (profile?.employee_id && e.id === profile.employee_id) ||
        (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
        (profile?.full_name && e.full_name.toLowerCase() === profile.full_name.toLowerCase())
    );
  }, [profile]);

  const employeeName = currentEmployee?.full_name || profile?.full_name || 'Pegawai Ponpes At Tibyan';
  const employeeCode = currentEmployee?.employee_code || '-';

  const loadData = async () => {
    setIsLoading(true);
    try {
      // STRICT PRIVACY: Hanya mengambil KPI milik pegawai terkait
      const myRecords = await kpiService.getMyKpiRecords({
        employeeId: profile?.employee_id || currentEmployee?.id,
        employeeCode: currentEmployee?.employee_code,
        fullName: profile?.full_name || currentEmployee?.full_name,
        email: profile?.email,
      });

      setRecords(myRecords);
      if (myRecords.length > 0 && !selectedRecordId) {
        setSelectedRecordId(myRecords[0].id);
      }
    } catch (err) {
      console.error('Failed to load employee KPI records:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [profile?.employee_id, profile?.email, currentEmployee?.id]);

  const activeRecord = useMemo(() => {
    if (!records.length) return null;
    return records.find((r) => r.id === selectedRecordId) || records[0];
  }, [records, selectedRecordId]);

  return (
    <div className="space-y-6 w-full pb-16 animate-fadeIn">
      {/* Top Warm Gold Wash Header */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
              <Target className="w-6 h-6" />
            </div>
            <div className="space-y-1 min-w-0">
              <span className="nx-eyebrow block">
                {isAr ? 'مؤشرات الأداء' : 'Evaluasi Kinerja Mandiri'}
              </span>
              <h1 className="nx-display-title">
                {isAr ? 'مؤشرات الأداء الرئيسية الخاصة بي (KPI)' : 'Key Performance Indicators (KPI) Saya'}
              </h1>
              <p className="text-sm text-[var(--nx-text-2)] leading-relaxed">
                {isAr
                  ? 'متابعة تقييم الأداء الفردي والنتائج الدورية الخاصة بك بمعهد التبيان'
                  : 'Pantau target kerja individu, bobot penilaian, dan capaian kinerja resmi Anda di Ponpes At Tibyan'}
              </p>
            </div>
          </div>

          {activeRecord && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
              className="self-start sm:self-auto shrink-0 print:hidden"
              title="Cetak Rapor KPI A4"
            >
              <Printer className="w-4 h-4" />
              <span>{isAr ? 'طباعة تقرير KPI' : 'Cetak Rapor A4'}</span>
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
          <p className="text-xs text-center text-[var(--nx-text-3)]">
            {isAr ? 'جارٍ تحميل بيانات الأداء...' : 'Memuat data KPI Anda...'}
          </p>
        </div>
      ) : records.length === 0 ? (
        <EmptyState
          icon={<Target className="w-10 h-10 stroke-[1.5]" />}
          title="Belum Ada Evaluasi KPI yang Diterbitkan"
          description={`Data target indikator kinerja (KPI) untuk akun Anda (${employeeName} - ${employeeCode}) belum diterbitkan atau sedang dalam tahap penyusunan oleh Admin HR dan Kepala Divisi. Hasil evaluasi resmi akan tampil di sini begitu selesai ditetapkan.`}
        />
      ) : (
        <div className="space-y-6">
          {/* Periode Selector (Jika memiliki lebih dari 1 periode KPI) */}
          {records.length > 1 && (
            <div className="nx-segmented overflow-x-auto max-w-full">
              {records.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRecordId(r.id)}
                  className="nx-segmented-item whitespace-nowrap nx-tabular"
                  data-active={activeRecord?.id === r.id ? 'true' : 'false'}
                >
                  {r.period_name} ({r.total_score})
                </button>
              ))}
            </div>
          )}

          {activeRecord && (
            <>
              {/* Main Score Banner */}
              <div className="nx-hero rounded-[24px] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
                  <div className="space-y-1">
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-medium bg-white/15 border border-white/20 text-white">
                      {activeRecord.period_name}
                    </span>
                    <h2 className="text-xl sm:text-2xl font-medium tracking-tight text-white pt-1">
                      Rapor Capaian KPI Mandiri
                    </h2>
                    <p className="text-xs text-white/80">
                      {employeeName} &bull; {activeRecord.position_name || 'Pegawai Ponpes'} &bull; NIP: {employeeCode}
                    </p>
                    <p className="text-[11px] text-white/70">
                      Penilai: {activeRecord.evaluator_name || 'Admin HR At Tibyan'}
                    </p>
                  </div>

                  <div className="flex items-center gap-5 bg-white/15 px-6 py-4 rounded-[20px] border border-white/20 shrink-0 self-start sm:self-center">
                    <div className="text-center">
                      <div className="text-[11px] uppercase tracking-wider font-medium text-white/75">
                        Total Skor
                      </div>
                      <div className="text-3xl sm:text-4xl font-medium nx-tabular text-white mt-0.5">
                        {activeRecord.total_score}
                      </div>
                    </div>
                    <div className="h-10 w-px bg-white/20" />
                    <div className="text-center">
                      <div className="text-[11px] uppercase tracking-wider font-medium text-white/75">
                        Predikat
                      </div>
                      <div className="text-2xl sm:text-3xl font-medium nx-tabular mt-0.5 text-[var(--nx-gold)]">
                        {activeRecord.grade}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Summary Notes */}
                {activeRecord.summary_notes && (
                  <div className="p-3.5 rounded-[16px] bg-white/10 border border-white/15 text-xs text-white/90 relative z-10 leading-relaxed">
                    <span className="font-semibold">Umpan Balik & Evaluasi Pimpinan: </span>
                    <span>{activeRecord.summary_notes}</span>
                  </div>
                )}
              </div>

              {/* Rincian Indikator KPI */}
              <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3.5 gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--nx-text)]">
                      Rincian Indikator Penilaian
                    </h3>
                    <p className="text-xs text-[var(--nx-text-2)] mt-0.5">
                      Evaluasi capaian aktual terhadap target indikator yang telah ditetapkan
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[var(--nx-brand-soft)] text-xs font-medium text-[var(--nx-brand)] nx-tabular shrink-0">
                    {activeRecord.indicators_json?.length || 0} Indikator
                  </span>
                </div>

                <div className="space-y-3">
                  {activeRecord.indicators_json?.map((ind, idx) => {
                    const ratio = Math.min(
                      100,
                      Math.round(((ind.actual_value || 0) / (ind.target_value || 1)) * 100)
                    );
                    return (
                      <div
                        key={ind.id || idx}
                        className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3 transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div>
                            <span className="text-[11px] font-medium text-[var(--nx-brand)] uppercase tracking-wider block">
                              Indikator #{idx + 1} &bull; Bobot {ind.weight}%
                            </span>
                            <h4 className="text-sm font-semibold text-[var(--nx-text)] mt-0.5">
                              {ind.title}
                            </h4>
                          </div>

                          <div className="flex items-center gap-3 self-end sm:self-center">
                            <div className="text-end">
                              <span className="text-xs font-semibold nx-tabular text-[var(--nx-text)]">
                                {ind.actual_value} / {ind.target_value} {ind.unit}
                              </span>
                              <span className="block text-[11px] text-[var(--nx-text-3)] nx-tabular">
                                Skor Tertimbang: {ind.score}
                              </span>
                            </div>
                            <span className="text-xs font-semibold nx-tabular text-[var(--nx-brand)] bg-[var(--nx-brand-soft)] px-3 py-1 rounded-full">
                              {ratio}%
                            </span>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-[var(--nx-surface)] rounded-full h-2 overflow-hidden border border-[var(--nx-hairline)]">
                          <div
                            className="bg-[var(--nx-brand)] h-2 rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, ratio)}%` }}
                          />
                        </div>

                        {ind.notes && (
                          <p className="text-xs text-[var(--nx-text-2)] italic">
                            Catatan: {ind.notes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
