import type { Employee } from '../../types/employee';

/**
 * Synthetic Non-PII Employee Fixtures (DEV & Vitest Simulation ONLY — 135 records).
 * Production builds ALWAYS compile INITIAL_EMPLOYEES to [] and load live staff from Supabase.
 * Real employee PII (NIK, phone, DOB, addresses) is strictly prohibited in source control.
 */
export const INITIAL_EMPLOYEES: Employee[] = import.meta.env.DEV ? [
  {
    "id": "emp-001",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200001",
    "nik": "9901010101900001",
    "nip": "20.00.01",
    "full_name": "AHMAD ZAKI, S.Pd.I, M.Sos.",
    "title_suffix": "S.Pd.I, M.Sos.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-02-02",
    "phone": "081200000001",
    "email": "ahmad.zaki.001@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-01-01",
    "device_user_id": "001",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 9 Bulan"
  },
  {
    "id": "emp-002",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200002",
    "nik": "9901010101900002",
    "nip": "20.00.02",
    "full_name": "FARHAN HAKIM, S.Pd., M.Pd.",
    "title_suffix": "S.Pd., M.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-03-03",
    "phone": "081200000002",
    "email": "farhan.hakim.002@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-01-01",
    "device_user_id": "002",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 9 Bulan",
    "sk_number": "Nomor: SIM-002/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-003",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200003",
    "nik": "9901010101900003",
    "nip": "20.00.03",
    "full_name": "PEGAWAI SIMULASI IKHWAN 003, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-04-04",
    "phone": "081200000003",
    "email": "pegawai.simulasi.003@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-06-01",
    "device_user_id": "003",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan"
  },
  {
    "id": "emp-004",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200004",
    "nik": "9901010101900004",
    "nip": "20.00.04",
    "full_name": "PEGAWAI SIMULASI IKHWAN 004, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-05-05",
    "phone": "081200000004",
    "email": "pegawai.simulasi.004@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-06-01",
    "device_user_id": "004",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan",
    "sk_number": "Nomor: SIM-004/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-005",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200005",
    "nik": "9901010101900005",
    "nip": "20.00.05",
    "full_name": "PEGAWAI SIMULASI IKHWAN 005, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-06-06",
    "phone": "081200000005",
    "email": "pegawai.simulasi.005@example.test",
    "employment_status": "contract",
    "joined_date": "2020-06-01",
    "device_user_id": "005",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan",
    "sk_number": "Nomor: SIM-005/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-006",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200006",
    "nik": "9901010101900006",
    "nip": "20.00.06",
    "full_name": "PEGAWAI SIMULASI IKHWAN 006, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-07-07",
    "phone": "081200000006",
    "email": "pegawai.simulasi.006@example.test",
    "employment_status": "contract",
    "joined_date": "2020-06-01",
    "device_user_id": "006",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan",
    "sk_number": "Nomor: SIM-006/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-007",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200007",
    "nik": "9901010101900007",
    "nip": "20.00.07",
    "full_name": "PEGAWAI SIMULASI IKHWAN 007, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-08-08",
    "phone": "081200000007",
    "email": "pegawai.simulasi.007@example.test",
    "employment_status": "contract",
    "joined_date": "2020-06-01",
    "device_user_id": "007",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan",
    "sk_number": "Nomor: SIM-007/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-008",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200008",
    "nik": "9901010101900008",
    "nip": "20.00.08",
    "full_name": "PEGAWAI SIMULASI IKHWAN 008, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-09-09",
    "phone": "081200000008",
    "email": "pegawai.simulasi.008@example.test",
    "employment_status": "contract",
    "joined_date": "2020-06-01",
    "device_user_id": "008",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan",
    "sk_number": "Nomor: SIM-008/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-009",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200009",
    "nik": "9901010101900009",
    "nip": "20.00.09",
    "full_name": "PEGAWAI SIMULASI IKHWAN 009, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-10-10",
    "phone": "081200000009",
    "email": "pegawai.simulasi.009@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-06-01",
    "device_user_id": "009",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan"
  },
  {
    "id": "emp-010",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200010",
    "nik": "9901010101900010",
    "nip": "20.00.10",
    "full_name": "PEGAWAI SIMULASI IKHWAN 010, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-11-11",
    "phone": "081200000010",
    "email": "pegawai.simulasi.010@example.test",
    "employment_status": "contract",
    "joined_date": "2020-06-01",
    "device_user_id": "010",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan",
    "sk_number": "Nomor: SIM-010/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-011",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-200011",
    "nik": "9901010101900011",
    "nip": "20.00.11",
    "full_name": "PEGAWAI SIMULASI IKHWAN 011, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-12-12",
    "phone": "081200000011",
    "email": "pegawai.simulasi.011@example.test",
    "employment_status": "contract",
    "joined_date": "2020-06-01",
    "device_user_id": "011",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "6 Tahun 4 Bulan",
    "sk_number": "Nomor: SIM-011/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-012",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-210001",
    "nik": "9901010101900012",
    "nip": "21.00.01",
    "full_name": "PEGAWAI SIMULASI IKHWAN 012, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1997-01-13",
    "phone": "081200000012",
    "email": "pegawai.simulasi.012@example.test",
    "employment_status": "permanent",
    "joined_date": "2021-07-10",
    "device_user_id": "001",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "5 Tahun 3 Bulan"
  },
  {
    "id": "emp-013",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-210002",
    "nik": "9901010101900013",
    "nip": "21.00.02",
    "full_name": "PEGAWAI SIMULASI IKHWAN 013, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1998-02-14",
    "phone": "081200000013",
    "email": "pegawai.simulasi.013@example.test",
    "employment_status": "permanent",
    "joined_date": "2021-07-10",
    "device_user_id": "002",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "5 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-013/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-014",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-210003",
    "nik": "9901010101900014",
    "nip": "21.00.03",
    "full_name": "PEGAWAI SIMULASI IKHWAN 014, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1999-03-15",
    "phone": "081200000014",
    "email": "pegawai.simulasi.014@example.test",
    "employment_status": "permanent",
    "joined_date": "2021-07-10",
    "device_user_id": "003",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "5 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-014/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-015",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-210004",
    "nik": "9901010101900015",
    "nip": "21.00.04",
    "full_name": "PEGAWAI SIMULASI IKHWAN 015, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1985-04-16",
    "phone": "081200000015",
    "email": "pegawai.simulasi.015@example.test",
    "employment_status": "permanent",
    "joined_date": "2021-07-10",
    "device_user_id": "004",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "5 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-015/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-016",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-220001",
    "nik": "9901010101900016",
    "nip": "22.00.01",
    "full_name": "PEGAWAI SIMULASI IKHWAN 016, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-05-17",
    "phone": "081200000016",
    "email": "pegawai.simulasi.016@example.test",
    "employment_status": "permanent",
    "joined_date": "2022-07-10",
    "device_user_id": "001",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "4 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-016/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-017",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-220002",
    "nik": "9901010101900017",
    "nip": "22.00.02",
    "full_name": "PEGAWAI SIMULASI IKHWAN 017, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-06-18",
    "phone": "081200000017",
    "email": "pegawai.simulasi.017@example.test",
    "employment_status": "permanent",
    "joined_date": "2022-07-10",
    "device_user_id": "002",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "4 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-017/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-018",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-220003",
    "nik": "9901010101900018",
    "nip": "22.00.03",
    "full_name": "PEGAWAI SIMULASI IKHWAN 018, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-07-19",
    "phone": "081200000018",
    "email": "pegawai.simulasi.018@example.test",
    "employment_status": "permanent",
    "joined_date": "2022-07-10",
    "device_user_id": "003",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "4 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-018/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-019",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-220004",
    "nik": "9901010101900019",
    "nip": "22.00.04",
    "full_name": "PEGAWAI SIMULASI IKHWAN 019, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-08-20",
    "phone": "081200000019",
    "email": "pegawai.simulasi.019@example.test",
    "employment_status": "permanent",
    "joined_date": "2022-07-10",
    "device_user_id": "004",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "4 Tahun 3 Bulan"
  },
  {
    "id": "emp-020",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-220005",
    "nik": "9901010101900020",
    "nip": "22.00.05",
    "full_name": "PEGAWAI SIMULASI IKHWAN 020, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-09-21",
    "phone": "081200000020",
    "email": "pegawai.simulasi.020@example.test",
    "employment_status": "permanent",
    "joined_date": "2022-07-10",
    "device_user_id": "005",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "4 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-020/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-021",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230001",
    "nik": "9901010101900021",
    "nip": "23.00.01",
    "full_name": "PEGAWAI SIMULASI IKHWAN 021, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-10-22",
    "phone": "081200000021",
    "email": "pegawai.simulasi.021@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "001",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-021/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-022",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230002",
    "nik": "9901010101900022",
    "nip": "23.00.02",
    "full_name": "PEGAWAI SIMULASI IKHWAN 022",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-11-23",
    "phone": "081200000022",
    "email": "pegawai.simulasi.022@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "002",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-022/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-023",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230003",
    "nik": "9901010101900023",
    "nip": "23.00.03",
    "full_name": "PEGAWAI SIMULASI IKHWAN 023",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-12-24",
    "phone": "081200000023",
    "email": "pegawai.simulasi.023@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "003",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-023/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-024",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230004",
    "nik": "9901010101900024",
    "nip": "23.00.04",
    "full_name": "PEGAWAI SIMULASI IKHWAN 024",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-01-25",
    "phone": "081200000024",
    "email": "pegawai.simulasi.024@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "004",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-024/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-025",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230005",
    "nik": "9901010101900025",
    "nip": "23.00.05",
    "full_name": "PEGAWAI SIMULASI IKHWAN 025",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-02-26",
    "phone": "081200000025",
    "email": "pegawai.simulasi.025@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "005",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-025/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-026",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230006",
    "nik": "9901010101900026",
    "nip": "23.00.06",
    "full_name": "PEGAWAI SIMULASI IKHWAN 026, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-03-27",
    "phone": "081200000026",
    "email": "pegawai.simulasi.026@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "006",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-026/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-027",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230007",
    "nik": "9901010101900027",
    "nip": "23.00.07",
    "full_name": "PEGAWAI SIMULASI IKHWAN 027, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1997-04-28",
    "phone": "081200000027",
    "email": "pegawai.simulasi.027@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "007",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-027/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-028",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230008",
    "nik": "9901010101900028",
    "nip": "23.00.08",
    "full_name": "PEGAWAI SIMULASI IKHWAN 028, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1998-05-01",
    "phone": "081200000028",
    "email": "pegawai.simulasi.028@example.test",
    "employment_status": "contract",
    "joined_date": "2023-07-10",
    "device_user_id": "008",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "3 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-028/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-029",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-230009",
    "nik": "9901010101900029",
    "nip": "23.00.09",
    "full_name": "PEGAWAI SIMULASI IKHWAN 029, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1999-06-02",
    "phone": "081200000029",
    "email": "pegawai.simulasi.029@example.test",
    "employment_status": "permanent",
    "joined_date": "2023-11-05",
    "device_user_id": "009",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 11 Bulan"
  },
  {
    "id": "emp-030",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240001",
    "nik": "9901010101900030",
    "nip": "24.00.01",
    "full_name": "PEGAWAI SIMULASI IKHWAN 030, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1985-07-03",
    "phone": "081200000030",
    "email": "pegawai.simulasi.030@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "001",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-030/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-031",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240002",
    "nik": "9901010101900031",
    "nip": "24.00.02",
    "full_name": "PEGAWAI SIMULASI IKHWAN 031, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-08-04",
    "phone": "081200000031",
    "email": "pegawai.simulasi.031@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "002",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-031/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-032",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240003",
    "nik": "9901010101900032",
    "nip": "24.00.03",
    "full_name": "PEGAWAI SIMULASI IKHWAN 032, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-09-05",
    "phone": "081200000032",
    "email": "pegawai.simulasi.032@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "003",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-032/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-033",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240004",
    "nik": "9901010101900033",
    "nip": "24.00.04",
    "full_name": "PEGAWAI SIMULASI IKHWAN 033, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-10-06",
    "phone": "081200000033",
    "email": "pegawai.simulasi.033@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "004",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-033/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-034",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240005",
    "nik": "9901010101900034",
    "nip": "24.00.05",
    "full_name": "PEGAWAI SIMULASI IKHWAN 034, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-11-07",
    "phone": "081200000034",
    "email": "pegawai.simulasi.034@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "005",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-034/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-035",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240006",
    "nik": "9901010101900035",
    "nip": "24.00.06",
    "full_name": "PEGAWAI SIMULASI IKHWAN 035, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-12-08",
    "phone": "081200000035",
    "email": "pegawai.simulasi.035@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "006",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-035/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-036",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240007",
    "nik": "9901010101900036",
    "nip": "24.00.07",
    "full_name": "PEGAWAI SIMULASI IKHWAN 036, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-01-09",
    "phone": "081200000036",
    "email": "pegawai.simulasi.036@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "007",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-036/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-037",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240008",
    "nik": "9901010101900037",
    "nip": "24.00.08",
    "full_name": "PEGAWAI SIMULASI IKHWAN 037, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-02-10",
    "phone": "081200000037",
    "email": "pegawai.simulasi.037@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "008",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-037/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-038",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240009",
    "nik": "9901010101900038",
    "nip": "24.00.09",
    "full_name": "PEGAWAI SIMULASI IKHWAN 038",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-03-11",
    "phone": "081200000038",
    "email": "pegawai.simulasi.038@example.test",
    "employment_status": "permanent",
    "joined_date": "2024-07-10",
    "device_user_id": "009",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan"
  },
  {
    "id": "emp-039",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240010",
    "nik": "9901010101900039",
    "nip": "24.00.10",
    "full_name": "PEGAWAI SIMULASI IKHWAN 039",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-04-12",
    "phone": "081200000039",
    "email": "pegawai.simulasi.039@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "010",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-039/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-040",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240011",
    "nik": "9901010101900040",
    "nip": "24.00.11",
    "full_name": "PEGAWAI SIMULASI IKHWAN 040",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-05-13",
    "phone": "081200000040",
    "email": "pegawai.simulasi.040@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "011",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-040/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-041",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240012",
    "nik": "9901010101900041",
    "nip": "24.00.12",
    "full_name": "PEGAWAI SIMULASI IKHWAN 041",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-06-14",
    "phone": "081200000041",
    "email": "pegawai.simulasi.041@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "012",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan"
  },
  {
    "id": "emp-042",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240013",
    "nik": "9901010101900042",
    "nip": "24.00.13",
    "full_name": "PEGAWAI SIMULASI IKHWAN 042",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1997-07-15",
    "phone": "081200000042",
    "email": "pegawai.simulasi.042@example.test",
    "employment_status": "permanent",
    "joined_date": "2024-07-10",
    "device_user_id": "013",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan"
  },
  {
    "id": "emp-043",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240014",
    "nik": "9901010101900043",
    "nip": "24.00.14",
    "full_name": "PEGAWAI SIMULASI IKHWAN 043",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1998-08-16",
    "phone": "081200000043",
    "email": "pegawai.simulasi.043@example.test",
    "employment_status": "permanent",
    "joined_date": "2024-07-10",
    "device_user_id": "014",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan"
  },
  {
    "id": "emp-044",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240015",
    "nik": "9901010101900044",
    "nip": "24.00.15",
    "full_name": "PEGAWAI SIMULASI IKHWAN 044",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1999-09-17",
    "phone": "081200000044",
    "email": "pegawai.simulasi.044@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-04-12",
    "device_user_id": "015",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 6 Bulan"
  },
  {
    "id": "emp-045",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240017",
    "nik": "9901010101900045",
    "nip": "24.00.17",
    "full_name": "PEGAWAI SIMULASI IKHWAN 045",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1985-10-18",
    "phone": "081200000045",
    "email": "pegawai.simulasi.045@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "017",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-045/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-046",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240018",
    "nik": "9901010101900046",
    "nip": "24.00.18",
    "full_name": "PEGAWAI SIMULASI IKHWAN 046, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-11-19",
    "phone": "081200000046",
    "email": "pegawai.simulasi.046@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "018",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-046/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-047",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240019",
    "nik": "9901010101900047",
    "nip": "24.00.19",
    "full_name": "PEGAWAI SIMULASI AKHWAT 047, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-12-20",
    "phone": "081200000047",
    "email": "pegawai.simulasi.047@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "019",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-047/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-048",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240020",
    "nik": "9901010101900048",
    "nip": "24.00.20",
    "full_name": "PEGAWAI SIMULASI AKHWAT 048, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-01-21",
    "phone": "081200000048",
    "email": "pegawai.simulasi.048@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "020",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-048/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-049",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240022",
    "nik": "9901010101900049",
    "nip": "24.00.22",
    "full_name": "PEGAWAI SIMULASI AKHWAT 049, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-02-22",
    "phone": "081200000049",
    "email": "pegawai.simulasi.049@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "022",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-049/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-050",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240024",
    "nik": "9901010101900050",
    "nip": "24.00.24",
    "full_name": "PEGAWAI SIMULASI AKHWAT 050",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-03-23",
    "phone": "081200000050",
    "email": "pegawai.simulasi.050@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "024",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-050/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-051",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240025",
    "nik": "9901010101900051",
    "nip": "24.00.25",
    "full_name": "PEGAWAI SIMULASI AKHWAT 051, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-04-24",
    "phone": "081200000051",
    "email": "pegawai.simulasi.051@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "025",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-051/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-052",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240026",
    "nik": "9901010101900052",
    "nip": "24.00.26",
    "full_name": "PEGAWAI SIMULASI AKHWAT 052, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-05-25",
    "phone": "081200000052",
    "email": "pegawai.simulasi.052@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "026",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-052/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-053",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240027",
    "nik": "9901010101900053",
    "nip": "24.00.27",
    "full_name": "PEGAWAI SIMULASI AKHWAT 053, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-06-26",
    "phone": "081200000053",
    "email": "pegawai.simulasi.053@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "027",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-053/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-054",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240028",
    "nik": "9901010101900054",
    "nip": "24.00.28",
    "full_name": "PEGAWAI SIMULASI AKHWAT 054, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-07-27",
    "phone": "081200000054",
    "email": "pegawai.simulasi.054@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "028",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-054/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-055",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-240029",
    "nik": "9901010101900055",
    "nip": "24.00.29",
    "full_name": "PEGAWAI SIMULASI AKHWAT 055, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-08-28",
    "phone": "081200000055",
    "email": "pegawai.simulasi.055@example.test",
    "employment_status": "contract",
    "joined_date": "2024-07-10",
    "device_user_id": "029",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-055/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-056",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250001",
    "nik": "9901010101900056",
    "nip": "25.00.01",
    "full_name": "PEGAWAI SIMULASI IKHWAN 056, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-09-01",
    "phone": "081200000056",
    "email": "pegawai.simulasi.056@example.test",
    "employment_status": "contract",
    "joined_date": "2025-01-02",
    "device_user_id": "001",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 9 Bulan",
    "sk_number": "Nomor: SIM-056/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-057",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250002",
    "nik": "9901010101900057",
    "nip": "25.00.02",
    "full_name": "PEGAWAI SIMULASI IKHWAN 057, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1997-10-02",
    "phone": "081200000057",
    "email": "pegawai.simulasi.057@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "002",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-058",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250003",
    "nik": "9901010101900058",
    "nip": "25.00.03",
    "full_name": "PEGAWAI SIMULASI IKHWAN 058, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1998-11-03",
    "phone": "081200000058",
    "email": "pegawai.simulasi.058@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "003",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-059",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250004",
    "nik": "9901010101900059",
    "nip": "25.00.04",
    "full_name": "PEGAWAI SIMULASI IKHWAN 059, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1999-12-04",
    "phone": "081200000059",
    "email": "pegawai.simulasi.059@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "004",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-060",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250005",
    "nik": "9901010101900060",
    "nip": "25.00.05",
    "full_name": "PEGAWAI SIMULASI IKHWAN 060, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1985-01-05",
    "phone": "081200000060",
    "email": "pegawai.simulasi.060@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "005",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-060/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-061",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250006",
    "nik": "9901010101900061",
    "nip": "25.00.06",
    "full_name": "PEGAWAI SIMULASI IKHWAN 061, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-02-06",
    "phone": "081200000061",
    "email": "pegawai.simulasi.061@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "006",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-062",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250007",
    "nik": "9901010101900062",
    "nip": "25.00.07",
    "full_name": "PEGAWAI SIMULASI IKHWAN 062, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-03-07",
    "phone": "081200000062",
    "email": "pegawai.simulasi.062@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "007",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-062/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-063",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250008",
    "nik": "9901010101900063",
    "nip": "25.00.08",
    "full_name": "PEGAWAI SIMULASI IKHWAN 063, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-04-08",
    "phone": "081200000063",
    "email": "pegawai.simulasi.063@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "008",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-063/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-064",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250009",
    "nik": "9901010101900064",
    "nip": "25.00.09",
    "full_name": "PEGAWAI SIMULASI IKHWAN 064, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-05-09",
    "phone": "081200000064",
    "email": "pegawai.simulasi.064@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "009",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-064/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-065",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250010",
    "nik": "9901010101900065",
    "nip": "25.00.10",
    "full_name": "PEGAWAI SIMULASI IKHWAN 065, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-06-10",
    "phone": "081200000065",
    "email": "pegawai.simulasi.065@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "010",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-065/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-066",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250011",
    "nik": "9901010101900066",
    "nip": "25.00.11",
    "full_name": "PEGAWAI SIMULASI IKHWAN 066, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-07-11",
    "phone": "081200000066",
    "email": "pegawai.simulasi.066@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "011",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-067",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250012",
    "nik": "9901010101900067",
    "nip": "25.00.12",
    "full_name": "PEGAWAI SIMULASI IKHWAN 067, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-08-12",
    "phone": "081200000067",
    "email": "pegawai.simulasi.067@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "012",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-068",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250013",
    "nik": "9901010101900068",
    "nip": "25.00.13",
    "full_name": "PEGAWAI SIMULASI IKHWAN 068, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-09-13",
    "phone": "081200000068",
    "email": "pegawai.simulasi.068@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "013",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-069",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-250014",
    "nik": "9901010101900069",
    "nip": "25.00.14",
    "full_name": "PEGAWAI SIMULASI AKHWAT 069, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-10-14",
    "phone": "081200000069",
    "email": "pegawai.simulasi.069@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-07-09",
    "device_user_id": "014",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan"
  },
  {
    "id": "emp-070",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-250015",
    "nik": "9901010101900070",
    "nip": "25.00.15",
    "full_name": "PEGAWAI SIMULASI AKHWAT 070, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-11-15",
    "phone": "081200000070",
    "email": "pegawai.simulasi.070@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "015",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-070/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-071",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-250016",
    "nik": "9901010101900071",
    "nip": "25.00.16",
    "full_name": "PEGAWAI SIMULASI AKHWAT 071, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-12-16",
    "phone": "081200000071",
    "email": "pegawai.simulasi.071@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "016",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-071/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-072",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-250017",
    "nik": "9901010101900072",
    "nip": "25.00.17",
    "full_name": "PEGAWAI SIMULASI AKHWAT 072, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1997-01-17",
    "phone": "081200000072",
    "email": "pegawai.simulasi.072@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "017",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-072/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-073",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-250018",
    "nik": "9901010101900073",
    "nip": "25.00.18",
    "full_name": "PEGAWAI SIMULASI AKHWAT 073, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1998-02-18",
    "phone": "081200000073",
    "email": "pegawai.simulasi.073@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "018",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-073/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-074",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-250019",
    "nik": "9901010101900074",
    "nip": "25.00.19",
    "full_name": "PEGAWAI SIMULASI AKHWAT 074",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1999-03-19",
    "phone": "081200000074",
    "email": "pegawai.simulasi.074@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "019",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-074/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-075",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-250020",
    "nik": "9901010101900075",
    "nip": "25.00.20",
    "full_name": "PEGAWAI SIMULASI AKHWAT 075, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1985-04-20",
    "phone": "081200000075",
    "email": "pegawai.simulasi.075@example.test",
    "employment_status": "contract",
    "joined_date": "2025-07-09",
    "device_user_id": "020",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 3 Bulan",
    "sk_number": "Nomor: SIM-075/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-076",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250021",
    "nik": "9901010101900076",
    "nip": "25.00.21",
    "full_name": "PEGAWAI SIMULASI IKHWAN 076",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-05-21",
    "phone": "081200000076",
    "email": "pegawai.simulasi.076@example.test",
    "employment_status": "contract",
    "joined_date": "2025-08-07",
    "device_user_id": "021",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 2 Bulan",
    "sk_number": "Nomor: SIM-076/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-077",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250022",
    "nik": "9901010101900077",
    "nip": "25.00.22",
    "full_name": "PEGAWAI SIMULASI IKHWAN 077",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-06-22",
    "phone": "081200000077",
    "email": "pegawai.simulasi.077@example.test",
    "employment_status": "contract",
    "joined_date": "2025-08-07",
    "device_user_id": "022",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 2 Bulan",
    "sk_number": "Nomor: SIM-077/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-078",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250023",
    "nik": "9901010101900078",
    "nip": "25.00.23",
    "full_name": "PEGAWAI SIMULASI IKHWAN 078",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-07-23",
    "phone": "081200000078",
    "email": "pegawai.simulasi.078@example.test",
    "employment_status": "contract",
    "joined_date": "2025-08-08",
    "device_user_id": "023",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 2 Bulan",
    "sk_number": "Nomor: SIM-078/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-079",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250025",
    "nik": "9901010101900079",
    "nip": "25.00.25",
    "full_name": "PEGAWAI SIMULASI IKHWAN 079",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-08-24",
    "phone": "081200000079",
    "email": "pegawai.simulasi.079@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-08-18",
    "device_user_id": "025",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 2 Bulan"
  },
  {
    "id": "emp-080",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250026",
    "nik": "9901010101900080",
    "nip": "25.00.26",
    "full_name": "PEGAWAI SIMULASI IKHWAN 080",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-09-25",
    "phone": "081200000080",
    "email": "pegawai.simulasi.080@example.test",
    "employment_status": "contract",
    "joined_date": "2025-08-19",
    "device_user_id": "026",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 2 Bulan",
    "sk_number": "Nomor: SIM-080/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-081",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250027",
    "nik": "9901010101900081",
    "nip": "25.00.27",
    "full_name": "PEGAWAI SIMULASI IKHWAN 081",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-10-26",
    "phone": "081200000081",
    "email": "pegawai.simulasi.081@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-09-06",
    "device_user_id": "027",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 1 Bulan"
  },
  {
    "id": "emp-082",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250028",
    "nik": "9901010101900082",
    "nip": "25.00.28",
    "full_name": "PEGAWAI SIMULASI IKHWAN 082, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-11-27",
    "phone": "081200000082",
    "email": "pegawai.simulasi.082@example.test",
    "employment_status": "contract",
    "joined_date": "2025-09-22",
    "device_user_id": "028",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 1 Bulan",
    "sk_number": "Nomor: SIM-082/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-083",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250029",
    "nik": "9901010101900083",
    "nip": "25.00.29",
    "full_name": "PEGAWAI SIMULASI IKHWAN 083, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-12-28",
    "phone": "081200000083",
    "email": "pegawai.simulasi.083@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-09-25",
    "device_user_id": "029",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 0 Bulan"
  },
  {
    "id": "emp-084",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250030",
    "nik": "9901010101900084",
    "nip": "25.00.30",
    "full_name": "PEGAWAI SIMULASI IKHWAN 084, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-01-01",
    "phone": "081200000084",
    "email": "pegawai.simulasi.084@example.test",
    "employment_status": "contract",
    "joined_date": "2024-01-11",
    "device_user_id": "030",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "2 Tahun 9 Bulan"
  },
  {
    "id": "emp-085",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250031",
    "nik": "9901010101900085",
    "nip": "25.00.31",
    "full_name": "PEGAWAI SIMULASI IKHWAN 085, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-02-02",
    "phone": "081200000085",
    "email": "pegawai.simulasi.085@example.test",
    "employment_status": "contract",
    "joined_date": "2026-01-14",
    "device_user_id": "031",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 9 Bulan",
    "sk_number": "Nomor: SIM-085/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-086",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250032",
    "nik": "9901010101900086",
    "nip": "25.00.32",
    "full_name": "PEGAWAI SIMULASI IKHWAN 086, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-03-03",
    "phone": "081200000086",
    "email": "pegawai.simulasi.086@example.test",
    "employment_status": "contract",
    "joined_date": "2025-12-20",
    "device_user_id": "032",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 10 Bulan"
  },
  {
    "id": "emp-087",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250033",
    "nik": "9901010101900087",
    "nip": "25.00.33",
    "full_name": "PEGAWAI SIMULASI IKHWAN 087, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1997-04-04",
    "phone": "081200000087",
    "email": "pegawai.simulasi.087@example.test",
    "employment_status": "permanent",
    "joined_date": "2026-02-20",
    "device_user_id": "033",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 8 Bulan"
  },
  {
    "id": "emp-088",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250034",
    "nik": "9901010101900088",
    "nip": "25.00.34",
    "full_name": "PEGAWAI SIMULASI IKHWAN 088, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1998-05-05",
    "phone": "081200000088",
    "email": "pegawai.simulasi.088@example.test",
    "employment_status": "contract",
    "joined_date": "2026-01-14",
    "device_user_id": "034",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 9 Bulan",
    "sk_number": "Nomor: SIM-088/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-089",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250035",
    "nik": "9901010101900089",
    "nip": "25.00.35",
    "full_name": "PEGAWAI SIMULASI IKHWAN 089",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1999-06-06",
    "phone": "081200000089",
    "email": "pegawai.simulasi.089@example.test",
    "employment_status": "contract",
    "joined_date": "2026-04-05",
    "device_user_id": "035",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 6 Bulan",
    "sk_number": "Nomor: SIM-089/YPIA-AT/SK/2026",
    "sk_date": "2026-06-30"
  },
  {
    "id": "emp-090",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-250036",
    "nik": "9901010101900090",
    "nip": "25.00.36",
    "full_name": "PEGAWAI SIMULASI IKHWAN 090",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1985-07-07",
    "phone": "081200000090",
    "email": "pegawai.simulasi.090@example.test",
    "employment_status": "permanent",
    "joined_date": "2026-04-12",
    "device_user_id": "036",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 6 Bulan"
  },
  {
    "id": "emp-091",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-240012-91",
    "nik": "9901010101900091",
    "nip": "24.00.12",
    "full_name": "PEGAWAI SIMULASI IKHWAN 091",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-08-08",
    "phone": "081200000091",
    "email": "pegawai.simulasi.091@example.test",
    "employment_status": "contract",
    "joined_date": "2026-06-18",
    "device_user_id": "012",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 4 Bulan"
  },
  {
    "id": "emp-092",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260037",
    "nik": "9901010101900092",
    "nip": "26.00.37",
    "full_name": "PEGAWAI SIMULASI IKHWAN 092, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-09-09",
    "phone": "081200000092",
    "email": "pegawai.simulasi.092@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "037",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-093",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260038",
    "nik": "9901010101900093",
    "nip": "26.00.38",
    "full_name": "PEGAWAI SIMULASI IKHWAN 093, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-10-10",
    "phone": "081200000093",
    "email": "pegawai.simulasi.093@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "038",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-094",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260039",
    "nik": "9901010101900094",
    "nip": "26.00.39",
    "full_name": "PEGAWAI SIMULASI IKHWAN 094, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-11-11",
    "phone": "081200000094",
    "email": "pegawai.simulasi.094@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "039",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-095",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260040",
    "nik": "9901010101900095",
    "nip": "26.00.40",
    "full_name": "RAYHAN PRATAMA, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-12-12",
    "phone": "081200000095",
    "email": "rayhan.pratama.040@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "040",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-096",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260041",
    "nik": "9901010101900096",
    "nip": "26.00.41",
    "full_name": "PEGAWAI SIMULASI IKHWAN 096, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-01-13",
    "phone": "081200000096",
    "email": "pegawai.simulasi.096@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "041",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-097",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260042",
    "nik": "9901010101900097",
    "nip": "26.00.42",
    "full_name": "PEGAWAI SIMULASI IKHWAN 097, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-02-14",
    "phone": "081200000097",
    "email": "pegawai.simulasi.097@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "042",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-098",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260043",
    "nik": "9901010101900098",
    "nip": "26.00.43",
    "full_name": "ZAINAL ABIDIN, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-03-15",
    "phone": "081200000098",
    "email": "zainal.abidin.043@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "043",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-099",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-260044",
    "nik": "9901010101900099",
    "nip": "26.00.44",
    "full_name": "PEGAWAI SIMULASI AKHWAT 099, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-04-16",
    "phone": "081200000099",
    "email": "pegawai.simulasi.099@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "044",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-100",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260045",
    "nik": "9901010101900100",
    "nip": "26.00.45",
    "full_name": "PEGAWAI SIMULASI IKHWAN 100, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-05-17",
    "phone": "081200000100",
    "email": "pegawai.simulasi.100@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "045",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-101",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260046",
    "nik": "9901010101900101",
    "nip": "26.00.46",
    "full_name": "PEGAWAI SIMULASI IKHWAN 101, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-06-18",
    "phone": "081200000101",
    "email": "pegawai.simulasi.101@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "046",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-102",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260047",
    "nik": "9901010101900102",
    "nip": "26.00.47",
    "full_name": "PEGAWAI SIMULASI IKHWAN 102, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1997-07-19",
    "phone": "081200000102",
    "email": "pegawai.simulasi.102@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "047",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-103",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260048",
    "nik": "9901010101900103",
    "nip": "26.00.48",
    "full_name": "PEGAWAI SIMULASI IKHWAN 103, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1998-08-20",
    "phone": "081200000103",
    "email": "pegawai.simulasi.103@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "048",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-104",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260049",
    "nik": "9901010101900104",
    "nip": "26.00.49",
    "full_name": "PEGAWAI SIMULASI IKHWAN 104, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1999-09-21",
    "phone": "081200000104",
    "email": "pegawai.simulasi.104@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "049",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-105",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-260050",
    "nik": "9901010101900105",
    "nip": "26.00.50",
    "full_name": "PEGAWAI SIMULASI AKHWAT 105, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1985-10-22",
    "phone": "081200000105",
    "email": "pegawai.simulasi.105@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "050",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-106",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260051",
    "nik": "9901010101900106",
    "nip": "26.00.51",
    "full_name": "PEGAWAI SIMULASI IKHWAN 106, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-11-23",
    "phone": "081200000106",
    "email": "pegawai.simulasi.106@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "051",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-107",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-260052",
    "nik": "9901010101900107",
    "nip": "26.00.52",
    "full_name": "PEGAWAI SIMULASI AKHWAT 107, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-12-24",
    "phone": "081200000107",
    "email": "pegawai.simulasi.107@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "052",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-108",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260053",
    "nik": "9901010101900108",
    "nip": "26.00.53",
    "full_name": "PEGAWAI SIMULASI IKHWAN 108, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-01-25",
    "phone": "081200000108",
    "email": "pegawai.simulasi.108@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "053",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-109",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260054",
    "nik": "9901010101900109",
    "nip": "26.00.54",
    "full_name": "PEGAWAI SIMULASI IKHWAN 109, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-02-26",
    "phone": "081200000109",
    "email": "pegawai.simulasi.109@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "054",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-110",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260055",
    "nik": "9901010101900110",
    "nip": "26.00.55",
    "full_name": "PEGAWAI SIMULASI IKHWAN 110, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-03-27",
    "phone": "081200000110",
    "email": "pegawai.simulasi.110@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "055",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-111",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260056",
    "nik": "9901010101900111",
    "nip": "26.00.56",
    "full_name": "PEGAWAI SIMULASI IKHWAN 111, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-04-28",
    "phone": "081200000111",
    "email": "pegawai.simulasi.111@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "056",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-112",
    "institution_id": "22222222-2222-2222-2222-222222222222",
    "employee_code": "TYB-AKH-260057",
    "nik": "9901010101900112",
    "nip": "26.00.57",
    "full_name": "PEGAWAI SIMULASI AKHWAT 112, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "P",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-05-01",
    "phone": "081200000112",
    "email": "pegawai.simulasi.112@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "057",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-113",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260058",
    "nik": "9901010101900113",
    "nip": "26.00.58",
    "full_name": "PEGAWAI SIMULASI IKHWAN 113, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-06-02",
    "phone": "081200000113",
    "email": "pegawai.simulasi.113@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "058",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-114",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260059",
    "nik": "9901010101900114",
    "nip": "26.00.59",
    "full_name": "PEGAWAI SIMULASI IKHWAN 114, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-07-03",
    "phone": "081200000114",
    "email": "pegawai.simulasi.114@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "059",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-115",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260060",
    "nik": "9901010101900115",
    "nip": "26.00.60",
    "full_name": "PEGAWAI SIMULASI IKHWAN 115, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-08-04",
    "phone": "081200000115",
    "email": "pegawai.simulasi.115@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "060",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-116",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260061",
    "nik": "9901010101900116",
    "nip": "26.00.61",
    "full_name": "PEGAWAI SIMULASI IKHWAN 116, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-09-05",
    "phone": "081200000116",
    "email": "pegawai.simulasi.116@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-11",
    "device_user_id": "061",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  },
  {
    "id": "emp-117",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260062",
    "nip": "26.00.62",
    "full_name": "PEGAWAI SIMULASI IKHWAN 117, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "email": "pegawai.simulasi.117@example.test",
    "employment_status": "permanent",
    "joined_date": "2025-08-25",
    "device_user_id": "062",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "1 Tahun 1 Bulan",
    "sk_number": "Nomor: SIM-117/YPIA-AT/SK/2026",
    "sk_date": "2025-06-30"
  },
  {
    "id": "emp-118",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260063",
    "nip": "26.00.63",
    "full_name": "PEGAWAI SIMULASI IKHWAN 118",
    "gender": "L",
    "email": "pegawai.simulasi.118@example.test",
    "employment_status": "contract",
    "joined_date": "2020-01-01",
    "device_user_id": "063",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "126 Tahun 9 Bulan"
  },
  {
    "id": "emp-119",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260064",
    "nip": "26.00.64",
    "full_name": "PEGAWAI SIMULASI IKHWAN 119, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "email": "pegawai.simulasi.119@example.test",
    "employment_status": "contract",
    "joined_date": "2020-01-01",
    "device_user_id": "064",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "126 Tahun 9 Bulan"
  },
  {
    "id": "emp-120",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260065",
    "nip": "26.00.65",
    "full_name": "PEGAWAI SIMULASI IKHWAN 120",
    "gender": "L",
    "email": "pegawai.simulasi.120@example.test",
    "employment_status": "contract",
    "joined_date": "2020-01-01",
    "device_user_id": "065",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "126 Tahun 9 Bulan"
  },
  {
    "id": "emp-121",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260066",
    "nik": "9901010101900121",
    "nip": "26.00.66",
    "full_name": "PEGAWAI SIMULASI IKHWAN 121",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1986-02-10",
    "phone": "081200000121",
    "email": "pegawai.simulasi.121@example.test",
    "employment_status": "contract",
    "joined_date": "2026-08-03",
    "device_user_id": "066",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-122",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260067",
    "nik": "9901010101900122",
    "nip": "26.00.67",
    "full_name": "PEGAWAI SIMULASI IKHWAN 122, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1987-03-11",
    "phone": "081200000122",
    "email": "pegawai.simulasi.122@example.test",
    "employment_status": "contract",
    "joined_date": "2026-05-14",
    "device_user_id": "067",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 5 Bulan"
  },
  {
    "id": "emp-123",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260068",
    "nik": "9901010101900123",
    "nip": "26.00.68",
    "full_name": "PEGAWAI SIMULASI IKHWAN 123",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1988-04-12",
    "phone": "081200000123",
    "email": "pegawai.simulasi.123@example.test",
    "employment_status": "contract",
    "joined_date": "2026-05-16",
    "device_user_id": "068",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 5 Bulan"
  },
  {
    "id": "emp-124",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260069",
    "nik": "9901010101900124",
    "nip": "26.00.69",
    "full_name": "PEGAWAI SIMULASI IKHWAN 124",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1989-05-13",
    "phone": "081200000124",
    "email": "pegawai.simulasi.124@example.test",
    "employment_status": "contract",
    "joined_date": "2026-08-02",
    "device_user_id": "069",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-125",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260070",
    "nik": "9901010101900125",
    "nip": "26.00.70",
    "full_name": "PEGAWAI SIMULASI IKHWAN 125",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1990-06-14",
    "phone": "081200000125",
    "email": "pegawai.simulasi.125@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-30",
    "device_user_id": "070",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-126",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260071",
    "nik": "9901010101900126",
    "nip": "26.00.71",
    "full_name": "PEGAWAI SIMULASI IKHWAN 126",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1991-07-15",
    "phone": "081200000126",
    "email": "pegawai.simulasi.126@example.test",
    "employment_status": "contract",
    "joined_date": "2026-08-03",
    "device_user_id": "071",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-127",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260072",
    "nik": "9901010101900127",
    "nip": "26.00.72",
    "full_name": "PEGAWAI SIMULASI IKHWAN 127",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1992-08-16",
    "phone": "081200000127",
    "email": "pegawai.simulasi.127@example.test",
    "employment_status": "contract",
    "joined_date": "2026-08-04",
    "device_user_id": "072",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-128",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260073",
    "nik": "9901010101900128",
    "nip": "26.00.73",
    "full_name": "PEGAWAI SIMULASI IKHWAN 128",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1993-09-17",
    "phone": "081200000128",
    "email": "pegawai.simulasi.128@example.test",
    "employment_status": "contract",
    "joined_date": "2026-08-02",
    "device_user_id": "073",
    "active": false,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-129",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260074",
    "nik": "9901010101900129",
    "nip": "26.00.74",
    "full_name": "PEGAWAI SIMULASI IKHWAN 129, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1994-10-18",
    "phone": "081200000129",
    "email": "pegawai.simulasi.129@example.test",
    "employment_status": "contract",
    "joined_date": "2026-08-04",
    "device_user_id": "074",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-130",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260075",
    "nik": "9901010101900130",
    "nip": "26.00.75",
    "full_name": "PEGAWAI SIMULASI IKHWAN 130, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1995-11-19",
    "phone": "081200000130",
    "email": "pegawai.simulasi.130@example.test",
    "employment_status": "contract",
    "joined_date": "2026-08-04",
    "device_user_id": "075",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 2 Bulan"
  },
  {
    "id": "emp-131",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260076",
    "nik": "9901010101900131",
    "nip": "26.00.76",
    "full_name": "PEGAWAI SIMULASI IKHWAN 131",
    "gender": "L",
    "birth_place": "Kota Simulasi",
    "birth_date": "1996-12-20",
    "phone": "081200000131",
    "email": "pegawai.simulasi.131@example.test",
    "employment_status": "contract",
    "joined_date": "2026-09-07",
    "device_user_id": "076",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 1 Bulan"
  },
  {
    "id": "emp-132",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-0132",
    "full_name": "PEGAWAI SIMULASI IKHWAN 132",
    "gender": "L",
    "email": "pegawai.simulasi.132@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-01-01",
    "device_user_id": "132",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z"
  },
  {
    "id": "emp-133",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-0133",
    "full_name": "PEGAWAI SIMULASI IKHWAN 133",
    "gender": "L",
    "email": "pegawai.simulasi.133@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-01-01",
    "device_user_id": "133",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z"
  },
  {
    "id": "emp-134",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-0134",
    "full_name": "PEGAWAI SIMULASI IKHWAN 134",
    "gender": "L",
    "email": "pegawai.simulasi.134@example.test",
    "employment_status": "permanent",
    "joined_date": "2020-01-01",
    "device_user_id": "134",
    "active": true,
    "created_at": "2026-01-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z"
  },
  {
    "id": "emp-135",
    "institution_id": "11111111-1111-1111-1111-111111111111",
    "employee_code": "TYB-IKH-260087",
    "nip": "26.00.87",
    "full_name": "PEGAWAI SIMULASI IKHWAN 135, S.Pd.",
    "title_suffix": "S.Pd.",
    "gender": "L",
    "email": "pegawai.simulasi.135@example.test",
    "employment_status": "contract",
    "joined_date": "2026-07-20",
    "device_user_id": "087",
    "active": true,
    "created_at": "2026-08-01T08:00:00Z",
    "updated_at": "2026-10-24T08:00:00Z",
    "tenure_text": "0 Tahun 3 Bulan"
  }
] : [];

export const STORAGE_EMPLOYEES_KEY = 'tibyan_employees_real_v3';
export const STORAGE_INITIALIZED_KEY = 'tibyan_employees_initialized_v3';
export const STORAGE_DELETED_EMPLOYEES_KEY = 'tibyan_deleted_employees';

const EMPLOYEE_IDB_NAME = 'tibyan_employee_cache_v1';
const EMPLOYEE_IDB_STORE = 'employees';
const EMPLOYEE_IDB_RECORD_KEY = 'all';

let hasCleanedLegacyEmployeeKeys = false;
let cachedDeletedRaw: string | null | undefined = undefined;
let cachedDeletedSet: Set<string> = new Set();

let cachedEmployeesRaw: string | null | undefined = undefined;
let cachedEmployeesInitialized: string | null | undefined = undefined;
let cachedEmployeesDeletedRaw: string | null | undefined = undefined;
let cachedEmployeesList: Employee[] | null = null;
let hasColdSeedInMemory = false;
let pendingColdSeedCancel: (() => void) | null = null;

function isTestRuntime(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test')
  );
}

function cancelPendingColdSeedPersistence(): void {
  if (pendingColdSeedCancel) {
    pendingColdSeedCancel();
    pendingColdSeedCancel = null;
  }
}

interface IndexedDbEmployeesPayload {
  employees: Employee[];
  deletedRaw: string | null;
  serialized?: string;
}

function openEmployeeCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(EMPLOYEE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(EMPLOYEE_IDB_STORE)) {
            db.createObjectStore(EMPLOYEE_IDB_STORE);
          }
        } catch {
          // Ignore upgrade errors
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readEmployeesFromIndexedDb(): Promise<IndexedDbEmployeesPayload | null> {
  const db = await openEmployeeCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(EMPLOYEE_IDB_STORE, 'readonly');
      const store = tx.objectStore(EMPLOYEE_IDB_STORE);
      const req = store.get(EMPLOYEE_IDB_RECORD_KEY);
      req.onsuccess = () => {
        const val = req.result as IndexedDbEmployeesPayload | undefined;
        resolve(val && Array.isArray(val.employees) ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
    }
  });
}

async function writeEmployeesToIndexedDb(
  employees: Employee[],
  deletedRaw: string | null,
  serialized?: string
): Promise<void> {
  if (isTestRuntime()) return;
  const db = await openEmployeeCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(EMPLOYEE_IDB_STORE, 'readwrite');
      const store = tx.objectStore(EMPLOYEE_IDB_STORE);
      store.put({ employees, deletedRaw, serialized }, EMPLOYEE_IDB_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
    }
  });
}

function scheduleColdSeedPersistence(employees: Employee[], deletedRaw: string | null): void {
  if (typeof window === 'undefined' || pendingColdSeedCancel) return;

  const persistNow = () => {
    pendingColdSeedCancel = null;
    if (!hasColdSeedInMemory) return;
    try {
      if (
        localStorage.getItem(STORAGE_INITIALIZED_KEY) === 'true' ||
        localStorage.getItem(STORAGE_EMPLOYEES_KEY)
      ) {
        return;
      }
      const serializedInitial = JSON.stringify(employees);
      localStorage.setItem(STORAGE_EMPLOYEES_KEY, serializedInitial);
      localStorage.setItem(STORAGE_INITIALIZED_KEY, 'true');
      cachedEmployeesRaw = serializedInitial;
      cachedEmployeesInitialized = 'true';
      cachedEmployeesDeletedRaw = deletedRaw;
      cachedEmployeesList = employees;
      hasColdSeedInMemory = false;
      void writeEmployeesToIndexedDb(employees, deletedRaw, serializedInitial);
    } catch {
      // Ignore quota / security errors during deferred persistence
    }
  };

  if (typeof window.requestIdleCallback === 'function') {
    const idleId = window.requestIdleCallback(persistNow, { timeout: 2000 });
    pendingColdSeedCancel = () => {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
    };
  } else {
    const timerId = window.setTimeout(persistNow, 150);
    pendingColdSeedCancel = () => {
      window.clearTimeout(timerId);
    };
  }
}

const STRICT_DUMMY_EMPLOYEE_UUIDS = new Set([
  'bbbbbbbb-0010-0000-0000-000000000010', // EMP-IKH-010 Ustadz Muhammad Ridwan, Al-Hafizh (020 real uses ...000a)
  'bbbbbbbb-0012-0000-0000-000000000012', // EMP-IKH-012 Ustadz Abdullah Halim, S.Ag. (020 real uses ...000c)
]);

const SHARED_SEED_EMPLOYEE_UUIDS = new Set([
  'bbbbbbbb-0001-0000-0000-000000000001',
  'bbbbbbbb-0003-0000-0000-000000000003',
  'bbbbbbbb-0004-0000-0000-000000000004',
  'bbbbbbbb-0005-0000-0000-000000000005',
  'bbbbbbbb-0009-0000-0000-000000000009',
]);

const DUMMY_SEED_EMPLOYEE_EMAILS = new Set([
  'superadmin@tibyan.sch.id',
  'ahmad.fauzi@tibyan.sch.id',
  'siti.maryam@tibyan.sch.id',
  'rahmat.hidayat@tibyan.sch.id',
  'luqman.hakim@tibyan.sch.id',
  'ridwan.hafizh@tibyan.sch.id',
  'abdullah.halim@tibyan.sch.id',
  'muhammad.ridwan.1010@attibyan.sch.id',
  'ahmad.fauzi.1003@attibyan.sch.id',
  'abdullah.halim.1012@attibyan.sch.id',
  'siti.maryam.1004@attibyan.sch.id',
  'rahmat.hidayat.1005@attibyan.sch.id',
  'luqman.hakim.1009@attibyan.sch.id',
]);

const DUMMY_SEED_EMPLOYEE_NAMES = new Set([
  'dr. h. muhammad ilyas, m.a.',
  'ustadz ahmad fauzi, m.pd.',
  'ustadz ahmad fauzi, lc.',
  'ustadzah siti maryam, s.pd.i',
  'ustadzah maryam, s.pd.',
  'ustadz rahmat hidayat, s.e.',
  'ustadz luqman hakim, m.ag.',
  'ustadz muhammad ridwan, al-hafizh',
  'ustadz abdullah halim, s.ag.',
  'ustadz ridwan hakim, m.pd.',
  'dodi supriatna',
]);

/**
 * Identifies synthetic sample/seed employee records so they are stripped in production
 * and never re-imported over real Ponpes At-Tibyan (`TYB-*`) master staff data.
 */
export function isDummyEmployeeRecord(emp: Partial<Employee> | null | undefined): boolean {
  if (!emp) return false;
  const id = String(emp.id || '').trim().toLowerCase();
  const code = String(emp.employee_code || '').trim().toLowerCase();
  const email = String(emp.email || '').trim().toLowerCase();
  const name = String(emp.full_name || '').trim().toLowerCase();

  // Protect real Ponpes At Tibyan master employees (020 reused bbbbbbbb-0001..0009 for TYB-* rows)
  const isRealTybCode = code.startsWith('tyb-');

  if (id && (STRICT_DUMMY_EMPLOYEE_UUIDS.has(id) || id.startsWith('emp-uuid-'))) {
    return true;
  }
  if (!isRealTybCode && id && SHARED_SEED_EMPLOYEE_UUIDS.has(id)) {
    return true;
  }
  if (!isRealTybCode && /^(?:emp|ty)-(?:ikh|akh)-\d+/i.test(code)) {
    return true;
  }
  if (!isRealTybCode && email && DUMMY_SEED_EMPLOYEE_EMAILS.has(email)) {
    return true;
  }
  if (!isRealTybCode && name && DUMMY_SEED_EMPLOYEE_NAMES.has(name)) {
    return true;
  }
  return false;
}

function shouldScrubDummyEmployees(): boolean {
  return !import.meta.env.DEV || !isTestRuntime();
}

function filterEmployeesByTombstones(list: Employee[], tombstones: Set<string>): Employee[] {
  const scrubDummy = shouldScrubDummyEmployees();
  if (tombstones.size === 0 && !scrubDummy) return list;
  return list.filter((e) => {
    if (scrubDummy && isDummyEmployeeRecord(e)) {
      return false;
    }
    if (tombstones.size === 0) return true;
    return (
      !tombstones.has((e.id || '').toLowerCase()) &&
      !tombstones.has((e.employee_code || '').toLowerCase()) &&
      !tombstones.has((e.email || '').toLowerCase())
    );
  });
}

function getDeletedEmployeeTombstones(rawOverride?: string | null): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const localRaw =
      rawOverride !== undefined ? rawOverride : localStorage.getItem(STORAGE_DELETED_EMPLOYEES_KEY);
    const cloudRaw = localStorage.getItem('tibyan_cloud_config_deleted_employee_tombstones');
    const combinedKey = `${localRaw || ''}||${cloudRaw || ''}`;
    if (combinedKey === cachedDeletedRaw) {
      return cachedDeletedSet;
    }

    const merged = new Set<string>();
    const appendParsed = (sourceRaw: string | null) => {
      if (!sourceRaw) return;
      const arr = JSON.parse(sourceRaw);
      if (Array.isArray(arr)) {
        for (const item of arr) {
          const clean = String(item).trim().toLowerCase();
          if (clean) merged.add(clean);
        }
      }
    };

    appendParsed(localRaw);
    appendParsed(cloudRaw);

    cachedDeletedRaw = combinedKey;
    cachedDeletedSet = merged;
    return cachedDeletedSet;
  } catch {
    cachedDeletedRaw = undefined;
    cachedDeletedSet = new Set();
  }
  return cachedDeletedSet;
}

function readStoredEmployeesInternal(): readonly Employee[] {
  if (typeof window === 'undefined') return INITIAL_EMPLOYEES;
  try {
    if (!hasCleanedLegacyEmployeeKeys) {
      localStorage.removeItem('tibyan_employees_real_v1');
      localStorage.removeItem('tibyan_employees_real_v2');
      hasCleanedLegacyEmployeeKeys = true;
    }

    const isInitialized = localStorage.getItem(STORAGE_INITIALIZED_KEY);
    const raw = localStorage.getItem(STORAGE_EMPLOYEES_KEY);
    const localDeletedRaw = localStorage.getItem(STORAGE_DELETED_EMPLOYEES_KEY);
    const cloudDeletedRaw = localStorage.getItem('tibyan_cloud_config_deleted_employee_tombstones');
    const deletedRaw = `${localDeletedRaw || ''}||${cloudDeletedRaw || ''}`;

    if (
      cachedEmployeesList !== null &&
      !hasColdSeedInMemory &&
      raw === cachedEmployeesRaw &&
      isInitialized === cachedEmployeesInitialized &&
      deletedRaw === cachedEmployeesDeletedRaw
    ) {
      return cachedEmployeesList;
    }

    if (
      cachedEmployeesList !== null &&
      hasColdSeedInMemory &&
      !isInitialized &&
      !raw &&
      deletedRaw === cachedEmployeesDeletedRaw
    ) {
      return cachedEmployeesList;
    }

    const tombstones = getDeletedEmployeeTombstones(localDeletedRaw);

    if (raw && isInitialized) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cancelPendingColdSeedPersistence();
        const filtered = filterEmployeesByTombstones(parsed as Employee[], tombstones);
        let activeRaw = raw;
        if (filtered.length !== parsed.length) {
          try {
            activeRaw = JSON.stringify(filtered);
            localStorage.setItem(STORAGE_EMPLOYEES_KEY, activeRaw);
          } catch {
            // ignore quota error
          }
        }
        cachedEmployeesRaw = activeRaw;
        cachedEmployeesInitialized = isInitialized;
        cachedEmployeesDeletedRaw = deletedRaw;
        cachedEmployeesList = filtered;
        hasColdSeedInMemory = false;
        return filtered;
      }
    }

    // First-time initialization: serve immediately from memory in browser runtime and defer
    // synchronous serialization + WebStorage/IndexedDB write off the critical render path.
    const baseInitial = import.meta.env.DEV ? INITIAL_EMPLOYEES : [];
    const filteredInitial = filterEmployeesByTombstones(baseInitial, tombstones);

    if (isTestRuntime() || filteredInitial.length === 0) {
      const serializedInitial = JSON.stringify(filteredInitial);
      localStorage.setItem(STORAGE_EMPLOYEES_KEY, serializedInitial);
      localStorage.setItem(STORAGE_INITIALIZED_KEY, 'true');
      cachedEmployeesRaw = serializedInitial;
      cachedEmployeesInitialized = 'true';
      cachedEmployeesDeletedRaw = deletedRaw;
      cachedEmployeesList = filteredInitial;
      hasColdSeedInMemory = false;
      return filteredInitial;
    }

    cachedEmployeesRaw = null;
    cachedEmployeesInitialized = null;
    cachedEmployeesDeletedRaw = deletedRaw;
    cachedEmployeesList = filteredInitial;
    hasColdSeedInMemory = true;
    scheduleColdSeedPersistence(filteredInitial, deletedRaw);
    return filteredInitial;
  } catch {
    // fallback
  }
  return import.meta.env.DEV ? INITIAL_EMPLOYEES : [];
}

/**
 * Returns the cached immutable employee array without allocating per-item shallow clones.
 * Intended strictly for read-only lookups (identity matching, indexing, stats).
 */
export function getStoredEmployeesReadonly(): readonly Employee[] {
  return readStoredEmployeesInternal();
}

export function getStoredEmployees(): Employee[] {
  return readStoredEmployeesInternal().map((e) => ({ ...e }));
}

/**
 * Asynchronously resolves employee records, preferring in-memory cache and IndexedDB
 * before falling back to localStorage parsing.
 */
export async function getStoredEmployeesAsync(): Promise<Employee[]> {
  if (typeof window === 'undefined') {
    return import.meta.env.DEV ? INITIAL_EMPLOYEES.map((e) => ({ ...e })) : [];
  }

  const isInitialized = localStorage.getItem(STORAGE_INITIALIZED_KEY);
  const raw = localStorage.getItem(STORAGE_EMPLOYEES_KEY);
  const localDeletedRaw = localStorage.getItem(STORAGE_DELETED_EMPLOYEES_KEY);
  const cloudDeletedRaw = localStorage.getItem('tibyan_cloud_config_deleted_employee_tombstones');
  const deletedRaw = `${localDeletedRaw || ''}||${cloudDeletedRaw || ''}`;

  if (
    cachedEmployeesList !== null &&
    ((!hasColdSeedInMemory &&
      raw === cachedEmployeesRaw &&
      isInitialized === cachedEmployeesInitialized &&
      deletedRaw === cachedEmployeesDeletedRaw) ||
      (hasColdSeedInMemory && !isInitialized && !raw && deletedRaw === cachedEmployeesDeletedRaw))
  ) {
    return cachedEmployeesList.map((e) => ({ ...e }));
  }

  if (isInitialized === 'true' && !hasColdSeedInMemory) {
    const idbPayload = await readEmployeesFromIndexedDb();
    if (
      idbPayload &&
      idbPayload.deletedRaw === deletedRaw &&
      (!raw || !idbPayload.serialized || raw === idbPayload.serialized)
    ) {
      const tombstones = getDeletedEmployeeTombstones(localDeletedRaw);
      const filtered = filterEmployeesByTombstones(idbPayload.employees, tombstones);
      cachedEmployeesRaw = raw;
      cachedEmployeesInitialized = isInitialized;
      cachedEmployeesDeletedRaw = deletedRaw;
      cachedEmployeesList = filtered;
      hasColdSeedInMemory = false;
      return filtered.map((e) => ({ ...e }));
    }
  }

  return getStoredEmployees();
}

export function saveStoredEmployees(employees: Employee[]): void {
  if (typeof window === 'undefined') return;
  try {
    cancelPendingColdSeedPersistence();
    const localDeletedRaw = localStorage.getItem(STORAGE_DELETED_EMPLOYEES_KEY);
    const cloudDeletedRaw = localStorage.getItem('tibyan_cloud_config_deleted_employee_tombstones');
    const deletedRaw = `${localDeletedRaw || ''}||${cloudDeletedRaw || ''}`;
    const tombstones = getDeletedEmployeeTombstones(localDeletedRaw);
    const sanitizedEmployees = filterEmployeesByTombstones(employees, tombstones).map((e) => ({
      ...e,
    }));
    const serialized = JSON.stringify(sanitizedEmployees);
    localStorage.setItem(STORAGE_EMPLOYEES_KEY, serialized);
    localStorage.setItem(STORAGE_INITIALIZED_KEY, 'true');
    cachedEmployeesRaw = serialized;
    cachedEmployeesInitialized = 'true';
    cachedEmployeesDeletedRaw = deletedRaw;
    hasColdSeedInMemory = false;
    cachedEmployeesList = sanitizedEmployees;
    void writeEmployeesToIndexedDb(cachedEmployeesList, deletedRaw, serialized);
    try {
      window.dispatchEvent(
        new CustomEvent('tibyan:employees-updated', { detail: sanitizedEmployees })
      );
    } catch {
      // ignore event dispatch in non-browser/test envs
    }
  } catch {
    // ignore
  }
}
