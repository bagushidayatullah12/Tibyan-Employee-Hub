import { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  Clock,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  FileText,
  Eye,
  X,
  RefreshCw,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { disciplinaryService } from '../../services/disciplinaryService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { ModalPortal } from '../../components/common/ModalPortal';
import { Button } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { CardSkeleton } from '../../components/feedback/LoadingSkeleton';
import {
  getPemutihanDetails,
  isSpEligibleForPemutihan,
} from '../../utils/pemutihanUtils';
import type {
  DisciplinaryRecord,
  DisciplinarySeverity,
  DisciplinaryStatus,
} from '../../types/disciplinary';
import { DISCIPLINARY_SEVERITIES } from '../../types/disciplinary';

export function EmployeeDisciplinaryPage() {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [records, setRecords] = useState<DisciplinaryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [detailRecord, setDetailRecord] = useState<DisciplinaryRecord | null>(null);

  // Resolve employee identifier
  const currentEmployee = useMemo(() => {
    const stored = getStoredEmployees();
    return stored.find(
      (e) =>
        (profile?.employee_id && e.id === profile.employee_id) ||
        (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
        (profile?.full_name && e.full_name.toLowerCase() === profile.full_name.toLowerCase())
    );
  }, [profile]);

  const targetEmployeeId = profile?.employee_id || currentEmployee?.id;
  const targetEmployeeName =
    currentEmployee?.full_name || profile?.full_name || 'Pegawai Ponpes At Tibyan';
  const targetEmployeeCode = currentEmployee?.employee_code || '-';

  const loadData = async () => {
    setIsLoading(true);
    try {
      if (!targetEmployeeId) {
        // Fallback: load records and filter by name/email if no employee_id linked
        const allRecords = await disciplinaryService.getDisciplinaryRecords();
        const myRecords = allRecords.filter(
          (r) =>
            (profile?.email && r.employee_name.toLowerCase().includes(profile.email.toLowerCase())) ||
            (profile?.full_name && r.employee_name.toLowerCase() === profile.full_name.toLowerCase())
        );
        setRecords(myRecords);
      } else {
        const myRecords = await disciplinaryService.getDisciplinaryRecords({
          employeeId: targetEmployeeId,
        });
        setRecords(myRecords);
      }
    } catch (err) {
      console.error('Failed to load employee disciplinary records:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [targetEmployeeId, profile?.email, profile?.full_name]);

  // Sanksi SP aktif yang memiliki masa pemutihan berjalan
  const activeSpRecords = useMemo(() => {
    return records.filter((r) => {
      if (!isSpEligibleForPemutihan(r.severity)) return false;
      const details = getPemutihanDetails(r);
      return !details.isExpunged;
    });
  }, [records]);

  // Statistik ringkasan
  const stats = useMemo(() => {
    const total = records.length;
    const activeSp = activeSpRecords.length;
    const expungedOrResolved = records.filter((r) => {
      if (r.status === 'resolved' || r.status === 'cancelled') return true;
      if (isSpEligibleForPemutihan(r.severity)) {
        return getPemutihanDetails(r).isExpunged;
      }
      return false;
    }).length;

    return { total, activeSp, expungedOrResolved };
  }, [records, activeSpRecords]);

  const getSeverityBadge = (sev: DisciplinarySeverity) => {
    const found = DISCIPLINARY_SEVERITIES.find((s) => s.value === sev);
    const label = found ? (isAr ? found.labelAr : found.labelId) : sev;
    const variant =
      sev === 'sp_3' || sev === 'phk'
        ? 'danger'
        : sev === 'sp_1' || sev === 'sp_2'
        ? 'warning'
        : 'info';

    return <StatusBadge variant={variant} label={label} size="sm" />;
  };

  const getStatusBadge = (status: DisciplinaryStatus) => {
    switch (status) {
      case 'active':
        return (
          <StatusBadge
            variant="warning"
            label={isAr ? 'سار المفعول' : 'Aktif / Berlaku'}
            size="sm"
          />
        );
      case 'resolved':
        return (
          <StatusBadge
            variant="success"
            label={isAr ? 'تمت التسوية والتبييض' : 'Selesai / Terbina'}
            size="sm"
          />
        );
      case 'appealed':
        return (
          <StatusBadge
            variant="info"
            label={isAr ? 'قيد المراجعة' : 'Banding'}
            size="sm"
          />
        );
      case 'cancelled':
        return (
          <StatusBadge
            variant="neutral"
            label={isAr ? 'ملغي' : 'Dibatalkan'}
            size="sm"
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12 max-w-5xl mx-auto">
      {/* Top Warm Gold Wash Header */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="nx-eyebrow">
                {isAr ? 'الخدمة الذاتية للموظف' : 'Portal Pegawai Mandiri'}
              </span>
              <span className="text-xs text-[var(--nx-text-2)] nx-tabular">
                &bull; {targetEmployeeName} ({targetEmployeeCode})
              </span>
            </div>
            <h1 className="nx-display-title flex items-center gap-2.5">
              <AlertTriangle className="w-6 h-6 text-[var(--nx-warning)] shrink-0" />
              <span>{isAr ? 'سجل المخالفات والتأديب' : 'Catatan Disiplin & SP'}</span>
            </h1>
            <p className="text-sm text-[var(--nx-text-2)] max-w-2xl leading-relaxed">
              {isAr
                ? 'متابعة سجل المخالفات والإنذارات الرسمية وفترة التبييض التلقائية (6 أشهر) لـ SP 1 و SP 2'
                : 'Transparansi rekam kedisiplinan pegawai, surat peringatan resmi (SP), dan sisa waktu pemutihan berkala (6 bulan) Yayasan Ponpes At Tibyan'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadData()}
            className="w-10 h-10 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)] flex items-center justify-center transition-colors cursor-pointer self-start sm:self-center shrink-0"
            title={isAr ? 'تحديث البيانات' : 'Muat Ulang'}
            aria-label={isAr ? 'تحديث البيانات' : 'Muat Ulang'}
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Banner Khusus Jika Memiliki SP Aktif Dalam Masa Pemutihan */}
      {activeSpRecords.length > 0 && (
        <div className="p-5 rounded-[24px] bg-[var(--nx-warning-bg)] border border-[var(--nx-gold)]/45 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-gold)]/30 text-[var(--nx-warning)] flex items-center justify-center shrink-0 mt-0.5">
              <Clock className="w-5 h-5" />
            </div>
            <div className="space-y-1 flex-1">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-semibold text-base text-[var(--nx-text)]">
                  {isAr
                    ? 'تنبيه: أنت في فترة متابعة الإنذار (فترة التبييض 6 أشهر)'
                    : 'Pemberitahuan: Anda Memiliki Surat Peringatan (Masa Pemutihan 6 Bulan)'}
                </h3>
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[var(--nx-surface)] border border-[var(--nx-gold)]/40 text-[var(--nx-warning)] nx-tabular">
                  {activeSpRecords.length} SP Aktif
                </span>
              </div>
              <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
                {isAr
                  ? 'وفقاً للوائح معهد التبيان، يتم تبييض وإسقاط الإنذار الأول (SP 1) والإنذار الثاني (SP 2) تلقائياً بعد مرور 6 أشهر من تاريخ صدور الإنذار في حال عدم ارتكاب مخالفات جديدة.'
                  : 'Sesuai tata tertib kepegawaian Yayasan Ponpes At Tibyan, Surat Peringatan 1 (SP 1) dan Surat Peringatan 2 (SP 2) akan diputihkan secara otomatis setelah melewati masa pembinaan selama 6 bulan sejak diterbitkan, selama tidak melakukan pelanggaran baru.'}
              </p>
            </div>
          </div>

          {/* Cards ringkas sisa waktu pemutihan SP aktif */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
            {activeSpRecords.map((sp) => {
              const pemutihan = getPemutihanDetails(sp);
              return (
                <div
                  key={sp.id}
                  className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-3 text-xs text-[var(--nx-text)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm truncate max-w-[210px]">
                      {sp.title}
                    </span>
                    {getSeverityBadge(sp.severity)}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-[var(--nx-text-2)]">
                    <div>
                      <span className="block text-[11px] text-[var(--nx-text-3)]">
                        {isAr ? 'تاريخ الإصدار' : 'Diterbitkan'}:
                      </span>
                      <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                        {pemutihan.issueDate}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[var(--nx-text-3)]">
                        {isAr ? 'تاريخ التبييض' : 'Jatuh Tempo Pemutihan'}:
                      </span>
                      <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                        {pemutihan.pemutihanDate}
                      </span>
                    </div>
                  </div>

                  {/* Progress bar countdown */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[var(--nx-text-2)]">
                      <span>{isAr ? 'التقدم نحو التبييض:' : 'Progres Pemutihan:'}</span>
                      <span className="nx-tabular font-semibold text-[var(--nx-warning)]">
                        {pemutihan.progressPercent}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[var(--nx-field)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--nx-gold)] transition-all duration-300 rounded-full"
                        style={{ width: `${pemutihan.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--nx-hairline)] text-xs">
                    <span className="text-[var(--nx-text-2)]">
                      {isAr ? 'الوقت المتبقي للتبييض:' : 'Sisa Waktu Pemutihan:'}
                    </span>
                    <span className="font-semibold text-[var(--nx-warning)] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{isAr ? pemutihan.countdownTextAr : pemutihan.countdownTextId}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-1">
          <span className="text-xs font-medium text-[var(--nx-text-2)] block">
            {isAr ? 'إجمالي السجلات' : 'Total Catatan'}
          </span>
          <div className="text-2xl font-medium nx-tabular text-[var(--nx-text)]">
            {stats.total}
          </div>
          <span className="text-[11px] text-[var(--nx-text-3)] block truncate">
            {isAr ? 'كل الحالات المسجلة' : 'Riwayat kedisiplinan'}
          </span>
        </div>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-1">
          <span className="text-xs font-medium text-[var(--nx-text-2)] block">
            {isAr ? 'الإنذارات السارية' : 'SP Aktif Berjalan'}
          </span>
          <div className="text-2xl font-medium nx-tabular text-[var(--nx-warning)]">
            {stats.activeSp}
          </div>
          <span className="text-[11px] text-[var(--nx-text-3)] block truncate">
            {isAr ? 'في انتظار اكتمال الـ 6 أشهر' : 'Menunggu pemutihan 6 bln'}
          </span>
        </div>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-1">
          <span className="text-xs font-medium text-[var(--nx-text-2)] block">
            {isAr ? 'سجلات تمت تسويتها' : 'Telah Diputihkan'}
          </span>
          <div className="text-2xl font-medium nx-tabular text-[var(--nx-success)]">
            {stats.expungedOrResolved}
          </div>
          <span className="text-[11px] text-[var(--nx-text-3)] block truncate">
            {isAr ? 'سقطت بانقضاء المدة' : 'Selesai masa berlaku'}
          </span>
        </div>
      </div>

      {/* List Catatan Pelanggaran */}
      <div className="space-y-3.5">
        <h2 className="nx-eyebrow px-1">
          {isAr ? 'قائمة سجلات المخالفات والإجراءات' : 'Daftar Riwayat Sanksi & Pembinaan'}
        </h2>

        {isLoading ? (
          <div className="space-y-3">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : records.length === 0 ? (
          /* Empty state yang apresiatif & damai */
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-8 sm:p-12 text-center space-y-4">
            <div className="w-20 h-20 rounded-full bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center mx-auto">
              <ShieldCheck className="w-9 h-9 stroke-[1.5]" />
            </div>
            <div className="space-y-2 max-w-md mx-auto">
              <h3 className="text-lg font-semibold text-[var(--nx-text)]">
                {isAr ? 'الحمد لله، سجلك التأديبي نظيف' : 'Alhamdulillah, Catatan Kedisiplinan Anda Bersih'}
              </h3>
              <p className="text-sm text-[var(--nx-text-2)] leading-relaxed">
                {isAr
                  ? 'لا توجد أي مخالفات أو إنذارات مسجلة باسمك. استمر في الحفاظ على الأمانة والإخلاص في خدمة كتاب الله وطلبة العلم بمعهد التبيان.'
                  : 'Tidak ada catatan pelanggaran atau surat peringatan yang tercatat atas nama Anda. Pertahankan integritas, kedisiplinan amanah tugas, dan akhlak mulia dalam melayani santri dan pondok pesantren.'}
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--nx-success-bg)] text-[var(--nx-success)] text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>{isAr ? 'حالة السجل: ممتاز ومنضبط' : 'Status: Teladan & Tertib'}</span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {records.map((record) => {
              const isSp = isSpEligibleForPemutihan(record.severity);
              const pemutihan = isSp ? getPemutihanDetails(record) : null;

              return (
                <div
                  key={record.id}
                  className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-4 hover:border-[var(--nx-hairline-strong)] transition-colors"
                >
                  {/* Top Bar: Tanggal, Status, Sanksi */}
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      {getSeverityBadge(record.severity)}
                      {getStatusBadge(record.status)}
                      <span className="text-xs text-[var(--nx-text-3)] flex items-center gap-1 nx-tabular">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{record.violation_date}</span>
                      </span>
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setDetailRecord(record)}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isAr ? 'التفاصيل' : 'Lihat Detail'}</span>
                    </Button>
                  </div>

                  {/* Judul & Deskripsi */}
                  <div className="space-y-1">
                    <h3 className="font-semibold text-base text-[var(--nx-text)]">
                      {record.title}
                    </h3>
                    <p className="text-xs text-[var(--nx-text-2)] leading-relaxed line-clamp-2">
                      {record.description}
                    </p>
                  </div>

                  {/* Tindakan yang Diberikan */}
                  {record.action_taken && (
                    <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs space-y-1">
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-[var(--nx-text-3)] block">
                        {isAr ? 'الإجراء التأديبي المتخذ:' : 'Tindakan / Sanksi Diberikan:'}
                      </span>
                      <p className="text-[var(--nx-text)]">{record.action_taken}</p>
                    </div>
                  )}

                  {/* Khusus SP 1 & SP 2: Box Sisa Waktu Pemutihan */}
                  {isSp && pemutihan && (
                    <div className="p-4 rounded-[20px] bg-[var(--nx-warning-bg)] border border-[var(--nx-gold)]/40 space-y-3 text-xs">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-[var(--nx-warning)]" />
                          <span>{isAr ? 'فترة التبييض (6 أشهر):' : 'Masa Pemutihan (6 Bulan):'}</span>
                        </span>
                        <StatusBadge
                          variant={pemutihan.isExpunged ? 'success' : 'warning'}
                          label={isAr ? pemutihan.statusBadge.labelAr : pemutihan.statusBadge.labelId}
                          size="sm"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs text-[var(--nx-text-2)]">
                        <div>
                          <span className="block text-[11px] text-[var(--nx-text-3)]">
                            {isAr ? 'تاريخ البداية' : 'Diterbitkan'}:
                          </span>
                          <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                            {pemutihan.issueDate}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[var(--nx-text-3)]">
                            {isAr ? 'تاريخ التبييض الرسمي' : 'Batas Pemutihan'}:
                          </span>
                          <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                            {pemutihan.pemutihanDate}
                          </span>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-[var(--nx-text-2)]">
                          <span>{isAr ? 'انقضاء فترة المراقبة:' : 'Masa Berlaku Berjalan:'}</span>
                          <span className="nx-tabular font-semibold">{pemutihan.progressPercent}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[var(--nx-surface)] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 rounded-full ${
                              pemutihan.isExpunged ? 'bg-[var(--nx-success)]' : 'bg-[var(--nx-gold)]'
                            }`}
                            style={{ width: `${pemutihan.progressPercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[var(--nx-gold)]/25 text-xs">
                        <span className="text-[var(--nx-text-2)] font-normal">
                          {isAr ? 'الوقت المتبقي حتى التبييض: ' : 'Sisa Waktu Hingga Pemutihan: '}
                        </span>
                        <span
                          className={
                            pemutihan.isExpunged
                              ? 'text-[var(--nx-success)] font-semibold'
                              : 'text-[var(--nx-warning)] font-semibold'
                          }
                        >
                          {isAr ? pemutihan.countdownTextAr : pemutihan.countdownTextId}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Sanksi Non-SP */}
                  {!isSp && record.valid_until && (
                    <div className="flex items-center gap-2 text-xs text-[var(--nx-text-2)] pt-1">
                      <Clock className="w-3.5 h-3.5 text-[var(--nx-text-3)]" />
                      <span>
                        {isAr ? 'ساري حتى: ' : 'Masa berlaku sanksi: '}
                        <strong className="text-[var(--nx-text)] font-semibold nx-tabular">
                          {record.valid_until}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {detailRecord && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="emp-detail-modal-title"
            className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
          >
            <div className="w-full max-w-lg rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col">
              {/* Mobile drag handle */}
              <div
                className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
                aria-hidden="true"
              />

              <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <h3 id="emp-detail-modal-title" className="text-base font-semibold text-[var(--nx-text)]">
                    {isAr ? 'تفاصيل السجل التأديبي' : 'Rincian Catatan Kedisiplinan'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailRecord(null)}
                  aria-label={isAr ? 'إخفاء التفاصيل' : 'Sembunyikan Rincian'}
                  className="w-9 h-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                {/* Status & Sanksi Header */}
                <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider font-semibold text-[var(--nx-text-3)]">
                      {isAr ? 'نوع العقوبة' : 'Sanksi Resmi'}
                    </span>
                    {getStatusBadge(detailRecord.status)}
                  </div>
                  <div>{getSeverityBadge(detailRecord.severity)}</div>
                </div>

                {/* Judul & Tanggal */}
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--nx-text-3)] uppercase tracking-wider">
                    {isAr ? 'عنوان المخالفة' : 'Perkara Pelanggaran'}
                  </span>
                  <div className="font-semibold text-base text-[var(--nx-text)]">
                    {detailRecord.title}
                  </div>
                  <span className="text-xs text-[var(--nx-text-2)] block nx-tabular">
                    {isAr ? 'تاريخ الواقعة: ' : 'Tanggal Kejadian: '} {detailRecord.violation_date}
                  </span>
                </div>

                {/* Kronologi */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[var(--nx-text-3)] uppercase tracking-wider block">
                    {isAr ? 'وصف الواقعة والملابسات' : 'Kronologi Kejadian'}
                  </span>
                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] text-[var(--nx-text-2)] leading-relaxed whitespace-pre-wrap">
                    {detailRecord.description}
                  </div>
                </div>

                {/* Tindakan */}
                {detailRecord.action_taken && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[var(--nx-text-3)] uppercase tracking-wider block">
                      {isAr ? 'الإجراء المتخذ' : 'Tindakan yang Diberikan'}
                    </span>
                    <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] text-[var(--nx-text)] leading-relaxed">
                      {detailRecord.action_taken}
                    </div>
                  </div>
                )}

                {/* Khusus SP 1 & SP 2: Rincian Pemutihan */}
                {isSpEligibleForPemutihan(detailRecord.severity) &&
                  (() => {
                    const pemutihan = getPemutihanDetails(detailRecord);
                    return (
                      <div className="p-4 rounded-[20px] bg-[var(--nx-warning-bg)] border border-[var(--nx-gold)]/40 space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-xs font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                            <Clock className="w-4 h-4 text-[var(--nx-warning)]" />
                            <span>
                              {isAr ? 'تفاصيل فترة التبييض (6 أشهر):' : 'Rincian Pemutihan SP (6 Bulan):'}
                            </span>
                          </span>
                          <StatusBadge
                            variant={pemutihan.isExpunged ? 'success' : 'warning'}
                            label={isAr ? pemutihan.statusBadge.labelAr : pemutihan.statusBadge.labelId}
                            size="sm"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="text-[var(--nx-text-3)] block text-[11px]">
                              {isAr ? 'تاريخ صدور الإنذار' : 'Tanggal Terbit SP'}
                            </span>
                            <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                              {pemutihan.issueDate}
                            </span>
                          </div>
                          <div>
                            <span className="text-[var(--nx-text-3)] block text-[11px]">
                              {isAr ? 'موعد استحقاق التبييض' : 'Target Tanggal Pemutihan'}
                            </span>
                            <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                              {pemutihan.pemutihanDate}
                            </span>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-[var(--nx-text-2)]">
                            <span>
                              {isAr ? 'نسبة اكتمال فترة المراقبة:' : 'Progres Masa Berlaku Sanksi:'}
                            </span>
                            <span className="nx-tabular font-semibold text-[var(--nx-text)]">
                              {pemutihan.progressPercent}%
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-[var(--nx-surface)] overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 rounded-full ${
                                pemutihan.isExpunged ? 'bg-[var(--nx-success)]' : 'bg-[var(--nx-gold)]'
                              }`}
                              style={{ width: `${pemutihan.progressPercent}%` }}
                            />
                          </div>
                        </div>

                        <div className="text-xs font-semibold text-[var(--nx-text)] pt-0.5">
                          <span className="text-[var(--nx-text-2)] font-normal">
                            {isAr ? 'الوقت المتبقي حتى التبييض: ' : 'Sisa Waktu Hingga Pemutihan: '}
                          </span>
                          <span
                            className={
                              pemutihan.isExpunged
                                ? 'text-[var(--nx-success)] font-semibold'
                                : 'text-[var(--nx-warning)] font-semibold'
                            }
                          >
                            {isAr ? pemutihan.countdownTextAr : pemutihan.countdownTextId}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                {/* Catatan Pembinaan & Tindak Lanjut */}
                {detailRecord.follow_up && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[var(--nx-text-3)] uppercase tracking-wider block">
                      {isAr ? 'ملاحظات المتابعة والتأهيل' : 'Catatan Pembinaan & Tindak Lanjut'}
                    </span>
                    <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] text-[var(--nx-text)] leading-relaxed">
                      {detailRecord.follow_up}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-[var(--nx-hairline)] flex justify-end shrink-0">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setDetailRecord(null)}
                >
                  {isAr ? 'إغلاق' : 'Tutup'}
                </Button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
