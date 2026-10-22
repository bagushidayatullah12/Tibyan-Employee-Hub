import { FileText, Upload, ShieldCheck, Clock } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';

export function EmployeeDocumentsPage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const documents = [
    {
      category: 'Identitas Diri',
      title: 'KTP & Kartu Keluarga (KK)',
      fileName: 'ktp_ustadz_ahmad.pdf',
      status: 'verified',
      date: '12 Jan 2024',
    },
    {
      category: 'Pendidikan',
      title: 'Ijazah S2 Pendidikan Islam',
      fileName: 'ijazah_s2_uin.pdf',
      status: 'verified',
      date: '10 Feb 2024',
    },
    {
      category: 'Kepegawaian',
      title: 'Surat Keputusan (SK) Pengangkatan',
      fileName: 'sk_pengangkatan_2022.pdf',
      status: 'verified',
      date: '01 Agu 2022',
    },
    {
      category: 'Kesehatan',
      title: 'Surat Keterangan Bebas Narkoba',
      fileName: 'skbn_2024.pdf',
      status: 'expired',
      date: 'Kedaluwarsa 15 Sep 2025',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-appText dark:text-appText-dark">
            {isAr ? 'مركز الوثائق' : 'Pusat Dokumen Pegawai'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr ? 'الوثائق الرسمية والشهادات' : 'Penyimpanan berkas private dan aman (Maks. 5 MB)'}
          </p>
        </div>

        <button className="btn-primary text-xs">
          <Upload className="w-3.5 h-3.5 mr-1" />
          <span>{isAr ? 'رفع وثيقة' : 'Unggah File'}</span>
        </button>
      </div>

      <div className="space-y-3">
        {documents.map((doc, idx) => (
          <div key={idx} className="neu-card p-4 space-y-2">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-appText-muted dark:text-appText-darkMuted uppercase">
                    {doc.category}
                  </span>
                  <h3 className="text-xs font-bold text-appText dark:text-appText-dark">
                    {doc.title}
                  </h3>
                  <p className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                    {doc.fileName}
                  </p>
                </div>
              </div>

              {doc.status === 'verified' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-feedback-success/10 text-feedback-success">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Terverifikasi</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-feedback-danger/10 text-feedback-danger">
                  <Clock className="w-3 h-3" />
                  <span>Kedaluwarsa</span>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
