import { Mail, Phone, Building, Briefcase, Shield, Award } from 'lucide-react';
import { mockCurrentUser } from '../../data/mockData';
import { useUIStore } from '../../stores/useUIStore';

export function EmployeeProfilePage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-appText dark:text-appText-dark">
          {isAr ? 'الملف الشخصي' : 'Profil Pegawai'}
        </h1>
        <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
          {isAr ? 'البيانات الشخصية والمهنية الرسمية' : 'Data kanonikal kepegawaian Ponpes At Tibyan'}
        </p>
      </div>

      {/* Main Profile Header Card */}
      <div className="neu-surface p-5 text-center space-y-3">
        <div className="w-20 h-20 rounded-3xl bg-primary text-white text-2xl font-bold flex items-center justify-center mx-auto shadow-lg">
          AF
        </div>
        <div>
          <h2 className="text-base font-bold text-appText dark:text-appText-dark">
            {mockCurrentUser.fullName}
          </h2>
          <p className="text-xs font-semibold text-primary dark:text-primary-light">
            {mockCurrentUser.positionTitle}
          </p>
          <span className="inline-block mt-2 px-3 py-1 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
            {mockCurrentUser.employeeCode}
          </span>
        </div>
      </div>

      {/* Details List */}
      <div className="neu-surface p-5 space-y-3 text-xs">
        <h3 className="font-bold text-appText dark:text-appText-dark text-xs border-b border-gray-200/70 dark:border-surface-darkElevated/70 pb-2">
          {isAr ? 'المعلومات المؤسسية' : 'Informasi Kelembagaan'}
        </h3>

        <div className="flex items-center gap-3">
          <Building className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1">
            <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Cabang Ponpes</span>
            <div className="font-semibold text-appText dark:text-appText-dark capitalize">
              {mockCurrentUser.branch}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Briefcase className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1">
            <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Divisi & Unit</span>
            <div className="font-semibold text-appText dark:text-appText-dark">
              {mockCurrentUser.divisionName} — {mockCurrentUser.unitName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Shield className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1">
            <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Status Kepegawaian</span>
            <div className="font-semibold text-feedback-success">
              Pegawai Tetap Yayasan (Aktif)
            </div>
          </div>
        </div>
      </div>

      <div className="neu-surface p-5 space-y-3 text-xs">
        <h3 className="font-bold text-appText dark:text-appText-dark text-xs border-b border-gray-200/70 dark:border-surface-darkElevated/70 pb-2">
          {isAr ? 'معلومات الاتصال والبيانات الشخصية' : 'Kontak & Data Pribadi'}
        </h3>

        <div className="flex items-center gap-3">
          <Mail className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1">
            <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Email Resmi</span>
            <div className="font-semibold text-appText dark:text-appText-dark">
              ahmad.fauzi@tibyan.sch.id
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Phone className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1">
            <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">Nomor WhatsApp</span>
            <div className="font-semibold text-appText dark:text-appText-dark">
              +62 812-3456-7890
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Award className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1">
            <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">ID Mesin Fingerprint Solution P208</span>
            <div className="font-semibold text-appText dark:text-appText-dark">
              PIN Device: 042 (Terpetakan)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
