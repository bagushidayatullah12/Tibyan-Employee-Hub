import { Clock, ShieldCheck, ArrowRight, UserPlus, FileEdit } from 'lucide-react';
import type { EmployeeHistory } from '../../types/employee';

interface Props {
  history: EmployeeHistory[];
}

export function EmployeeHistoryTimeline({ history }: Props) {
  if (history.length === 0) {
    return (
      <div className="text-center py-6 text-xs text-appText-muted dark:text-appText-darkMuted">
        Belum ada riwayat mutasi atau perubahan data untuk pegawai ini.
      </div>
    );
  }

  const getChangeIcon = (type: string) => {
    switch (type) {
      case 'new_hire':
        return <UserPlus className="w-4 h-4 text-feedback-success" />;
      case 'status_change':
      case 'assignment_change':
      default:
        return <FileEdit className="w-4 h-4 text-primary" />;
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
    <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200 dark:before:bg-surface-darkElevated">
      {history.map((item) => (
        <div key={item.id} className="relative group">
          {/* Circle indicator */}
          <div className="absolute -left-6 top-1 w-5 h-5 rounded-full bg-surface dark:bg-surface-dark border-2 border-primary flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          </div>

          <div className="neu-surface p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-appText dark:text-appText-dark">
                {getChangeIcon(item.change_type)}
                <span>{getChangeLabel(item.change_type)}</span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-appText-muted dark:text-appText-darkMuted">
                <Clock className="w-3.5 h-3.5" />
                <span>Berlaku: {item.effective_date}</span>
              </div>
            </div>

            <p className="text-[11px] text-appText dark:text-appText-dark font-medium leading-relaxed">
              {item.reason}
            </p>

            {/* Before / After Diff preview if available */}
            {item.before_json && item.after_json && (
              <div className="p-2.5 rounded-xl bg-black/5 dark:bg-white/5 space-y-1 font-mono text-[10px]">
                <div className="text-feedback-danger flex items-center gap-1">
                  <span>- Status Lama: {String(item.before_json.employment_status || '-')}</span>
                </div>
                <div className="text-feedback-success flex items-center gap-1">
                  <ArrowRight className="w-3 h-3" />
                  <span>+ Status Baru: {String(item.after_json.employment_status || '-')}</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] text-appText-muted dark:text-appText-darkMuted pt-1 border-t border-gray-100 dark:border-surface-darkElevated">
              <div className="flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-feedback-success" />
                <span>Disetujui oleh: {item.approver?.full_name || 'Admin HR'}</span>
              </div>
              <span>Dicatat: {new Date(item.created_at).toLocaleDateString('id-ID')}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
