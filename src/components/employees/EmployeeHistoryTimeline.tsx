import { Clock, ShieldCheck, ArrowRight, UserPlus, FileEdit } from 'lucide-react';
import type { EmployeeHistory } from '../../types/employee';

interface Props {
  history: EmployeeHistory[];
}

export function EmployeeHistoryTimeline({ history }: Props) {
  if (history.length === 0) {
    return (
      <div className="text-center py-6 text-xs text-[var(--nx-text-2)]">
        Belum ada riwayat mutasi atau perubahan data untuk pegawai ini.
      </div>
    );
  }

  const getChangeIcon = (type: string) => {
    switch (type) {
      case 'new_hire':
        return <UserPlus className="w-4 h-4 text-[var(--nx-success)]" />;
      case 'status_change':
      case 'assignment_change':
      default:
        return <FileEdit className="w-4 h-4 text-[var(--nx-brand)]" />;
    }
  };

  const getChangeLabel = (type: string) => {
    switch (type) {
      case 'new_hire':
        return 'Penerimaan Pegawai Baru';
      case 'assignment_change':
        return 'Perubahan Unit / Penugasan';
      case 'position_change':
        return 'Promosi / Mutasi Jabatan';
      case 'status_change':
        return 'Perubahan Status Kepegawaian';
      case 'salary_change':
        return 'Penyesuaian Kompensasi';
      case 'transfer':
        return 'Mutasi Antar Cabang';
      case 'termination':
        return 'Pemberhentian / Resign';
      default:
        return 'Perubahan Data Kepegawaian';
    }
  };

  return (
    <div className="relative ps-6 space-y-6 before:absolute before:start-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[var(--nx-hairline-strong)]">
      {history.map((item) => (
        <div key={item.id} className="relative group">
          {/* Circle indicator */}
          <div className="absolute -start-6 top-1 w-5 h-5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-brand)] flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-brand)]" />
          </div>

          <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--nx-text)]">
                {getChangeIcon(item.change_type)}
                <span>{getChangeLabel(item.change_type)}</span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--nx-text-2)] nx-tabular">
                <Clock className="w-3.5 h-3.5" />
                <span>Berlaku: {item.effective_date}</span>
              </div>
            </div>

            <p className="text-[11px] text-[var(--nx-text)] font-medium leading-relaxed">
              {item.reason}
            </p>

            {/* Before / After Diff preview if available */}
            {item.before_json && item.after_json && (
              <div className="p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1 font-mono text-[10px]">
                <div className="text-[var(--nx-danger)] flex items-center gap-1">
                  <span>- Status Lama: {String(item.before_json.employment_status || '-')}</span>
                </div>
                <div className="text-[var(--nx-success)] flex items-center gap-1">
                  <ArrowRight className="w-3 h-3 rtl:rotate-180" />
                  <span>+ Status Baru: {String(item.after_json.employment_status || '-')}</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] text-[var(--nx-text-2)] pt-1.5 border-t border-[var(--nx-hairline)]">
              <div className="flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-[var(--nx-success)]" />
                <span>Disetujui oleh: {item.approver?.full_name || 'Admin HR'}</span>
              </div>
              <span className="nx-tabular">Dicatat: {new Date(item.created_at).toLocaleDateString('id-ID')}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
