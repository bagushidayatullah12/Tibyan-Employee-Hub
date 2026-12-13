import type { UserProfileSummary } from '../types/common';

export const mockCurrentUser: UserProfileSummary = import.meta.env.DEV
  ? {
      id: 'emp-037',
      fullName: 'AMINAL FAHRI HARAHAP, S.Pd.',
      employeeCode: 'TYB-IKH-240008',
      branch: 'ikhwan',
      primaryRole: 'admin_hr',
      positionTitle: 'Ketua Bagian Kepegawaian',
      unitName: 'Unit Kepegawaian & HR',
      divisionName: 'Administrasi & Tata Usaha',
    }
  : {
      id: '',
      fullName: '',
      employeeCode: '',
      branch: 'ikhwan',
      primaryRole: 'pegawai',
      positionTitle: '',
      unitName: '',
      divisionName: '',
    };
