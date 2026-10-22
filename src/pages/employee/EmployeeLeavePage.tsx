import { Plus, Calendar, AlertCircle } from 'lucide-react';
import { EmptyState } from '../../components/feedback/EmptyState';
import { useUIStore } from '../../stores/useUIStore';

export function EmployeeLeavePage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-appText dark:text-appText-dark">
            {isAr ? 'الإجازة والاستئذان' : 'Izin & Cuti Pegawai'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr ? 'تقديم ومتابعة طلبات الإجازة' : 'Kelola dan ajukan permohonan cuti'}
          </p>
        </div>

        <button className="btn-primary text-xs">
          <Plus className="w-3.5 h-3.5" />
          <span>{isAr ? 'طلب جديد' : 'Ajukan Cuti'}</span>
        </button>
      </div>

      {/* Quota Overview Cards */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="neu-surface p-3 space-y-1">
          <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Hak Cuti</span>
          <div className="text-base font-bold text-appText dark:text-appText-dark">12 Hari</div>
        </div>
        <div className="neu-surface p-3 space-y-1">
          <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Terpakai</span>
          <div className="text-base font-bold text-feedback-warning">0 Hari</div>
        </div>
        <div className="neu-surface p-3 space-y-1">
          <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Sisa Saldo</span>
          <div className="text-base font-bold text-primary">12 Hari</div>
        </div>
      </div>

      {/* Info Card */}
      <div className="p-3.5 rounded-xl bg-feedback-info/10 border border-feedback-info/20 flex items-start gap-2 text-xs text-feedback-info">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <p className="text-[11px] leading-relaxed">
          Sesuai kebijakan Ponpes At Tibyan, pengajuan cuti sakit lebih dari 1 hari wajib menyertakan surat keterangan dokter resmi.
        </p>
      </div>

      {/* Empty State placeholder */}
      <EmptyState
        icon={<Calendar className="w-8 h-8" />}
        title={isAr ? 'لا توجد طلبات جارية' : 'Belum Ada Pengajuan Aktif'}
        description={
          isAr
            ? 'يمكنك تقديم طلب إجازة أو استئذان جديد بالنقر على الزر أعلاه'
            : 'Seluruh riwayat pengajuan cuti Anda akan ditampilkan di halaman ini.'
        }
        action={{
          label: isAr ? 'تقديم طلب جديد' : 'Ajukan Sekarang',
          onClick: () => alert('Form pengajuan cuti interaktif akan aktif pada Sub-Fase 1E.'),
        }}
      />
    </div>
  );
}
