import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as XLSX from 'xlsx';
import {
  inspectPayrollWorkbook,
  parsePayrollWorkbookSheet,
  dryRunValidatePayrollRows,
  transliterateArabicToIndonesian,
  normalizePayrollAliasKey,
  scoreEmployeeNameMatch,
  parseNominal,
} from '../modules/payroll/payrollImporter';
import { payrollService } from '../modules/payroll/payrollService';
import { PayrollImportModal } from '../components/payroll/PayrollImportModal';
import type { PayrollPeriod } from '../types/payroll';
import type { Employee } from '../types/employee';

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: () => false,
  hasAuthenticatedSupabaseSession: () => false,
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock('../stores/useNativeModalStore', () => ({
  showNativeConfirm: vi.fn().mockResolvedValue(true),
}));

const IKHWAN_INST_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_INST_ID = '22222222-2222-2222-2222-222222222222';

const VALID_PAYCHECK_CATEGORIES = new Set([
  'basic_salary',
  'allowance_structural',
  'allowance_attendance',
  'allowance_family',
  'honor_teaching',
  'bonus_performance',
  'deduction_tax',
  'deduction_bpjs',
  'deduction_absence',
  'deduction_loan',
  'deduction_social',
  'deduction_other',
]);

/**
 * Builds a synthetic multi-sheet Arabic Sullam Rawatib workbook (47 columns A..AU)
 * mirroring the exact structural layout (title rows, merged كشف الحضور parent header,
 * duplicate الأضافي/الإضافي and بدل التدريس/بدل المواصلات columns, subtotals, grand total,
 * and trailing empty rows) using 100% synthetic test names (ZERO real employee PII).
 */
function buildSyntheticArabicSullamWorkbook(options?: { unmerged?: boolean }): Uint8Array {
  const buildSheet = (
    employeeRows: Array<{
      seq: number;
      nameAr: string;
      deptAr: string;
      extraDuty1Text?: string;
      basic: number;
      teaching: number;
      divisionAllow: number;
      extra1: number;
      extra2: number;
      overtime: number;
      health: number;
      transport: number;
      family: number;
      seniority: number;
      badalTeachCount: number;
      badalTransCount: number;
      badalTeachRp: number;
      badalTransRp: number;
      deductAttendance: number;
      deductTeaching: number;
      deductTahfidz: number;
      motivation: number;
    }>
  ) => {
    const aoa: unknown[][] = [];
    // Row 0: blank
    aoa.push([]);
    // Row 1 (Excel row 2): Basmalah
    aoa.push(['', '', 'بسم الله الرحمن الرحيم']);
    // Row 2 (Excel row 3): Hijri title
    aoa.push(['', '', 'سلم الرواتب موظفين معهد التبيان الشهر شوال 1447 هـ']);
    // Row 3: blank
    aoa.push([]);
    // Row 4 (Excel row 5): section banner
    aoa.push(['', 'رواتب موظفي الإدارة العامة :']);

    // Row 5 (Excel row 6): Primary header row (47 cols A..AU)
    const headerRow = new Array<string>(47).fill('');
    headerRow[0] = 'م';
    headerRow[1] = 'أسماء الموظفين والمدرسين';
    headerRow[2] = 'أسماء الأقسام';
    headerRow[3] = 'تدريس لحصة واحدة';
    headerRow[4] = 'الدرجة';
    headerRow[5] = 'سنة الالتحاق';
    headerRow[6] = 'ولد/زوجة';
    headerRow[7] = 'الأضافي 1';
    headerRow[8] = 'الإضافي 2';
    headerRow[9] = 'الإضافي 3';
    headerRow[10] = 'الإضافي 4';
    headerRow[11] = 'الأساسي';
    headerRow[12] = 'حصة التدريس في الشهر';
    headerRow[13] = 'تدريس';
    headerRow[14] = 'الأقسام';
    headerRow[15] = 'الإضافي 1';
    headerRow[16] = 'الإضافي 2';
    headerRow[17] = 'الإضافي 3';
    headerRow[18] = 'الإضافي 4';
    headerRow[19] = 'مجموع';
    headerRow[20] = 'الساعة الإضافية';
    headerRow[21] = 'الصحة';
    headerRow[22] = 'المواصلات';
    headerRow[23] = 'الأسرة';
    headerRow[24] = 'العلاوة';
    headerRow[25] = 'الدوام';
    headerRow[26] = 'كشف الحضور'; // merged across 26..35
    headerRow[36] = 'النسبة';
    headerRow[37] = 'تأخر التقرير';
    headerRow[38] = 'المجموع الأول';
    headerRow[39] = 'بدل التدريس';
    headerRow[40] = 'بدل المواصلات';
    headerRow[41] = 'الخصم الحضور';
    headerRow[42] = 'الخصم التدريس';
    headerRow[43] = 'الخصم التحفيظ';
    headerRow[44] = 'مجموع الخصومات';
    headerRow[45] = 'تحفيز الموظفين';
    headerRow[46] = 'المجموع';
    aoa.push(headerRow);

    // Row 6 (Excel row 7): Sub-header row
    const subHeaderRow = new Array<string>(47).fill('');
    subHeaderRow[19] = 'الأساسي والإضافي';
    subHeaderRow[26] = 'غياب';
    subHeaderRow[27] = 'تأخر';
    subHeaderRow[28] = 'استأذان';
    subHeaderRow[29] = 'مرض';
    subHeaderRow[30] = 'عدد الأذونات خلال ساعات العمل';
    subHeaderRow[31] = 'الغياب في التدريس';
    subHeaderRow[32] = 'الغياب في حلقة التحفيظ';
    subHeaderRow[33] = 'بدل التدريس';
    subHeaderRow[34] = 'بدل المواصلات';
    subHeaderRow[35] = 'المدة المتبقية من الإجازة';
    aoa.push(subHeaderRow);

    let grandTotalBasic = 0;
    let grandTotalNet = 0;

    for (const emp of employeeRows) {
      const r = new Array<unknown>(47).fill('');
      const subT = emp.basic + emp.teaching + emp.divisionAllow + emp.extra1 + emp.extra2;
      const firstTotalAM = subT + emp.overtime + emp.health + emp.transport + emp.family + emp.seniority;
      const totalDeductAS = emp.deductAttendance + emp.deductTeaching + emp.deductTahfidz;
      const finalNetAU = firstTotalAM + emp.badalTeachRp + emp.badalTransRp - totalDeductAS + emp.motivation;

      grandTotalBasic += emp.basic;
      grandTotalNet += finalNetAU;

      r[0] = emp.seq;
      r[1] = emp.nameAr;
      r[2] = emp.deptAr;
      r[3] = 25000; // rate per hour (metadata)
      r[4] = 'ب';
      r[5] = 2022;
      r[6] = 2;
      r[7] = emp.extraDuty1Text || '';
      r[11] = emp.basic;
      r[12] = 16; // teaching sessions count (metadata)
      r[13] = emp.teaching;
      r[14] = emp.divisionAllow;
      r[15] = emp.extra1;
      r[16] = emp.extra2;
      r[17] = 0;
      r[18] = 0;
      r[19] = subT; // intermediate subtotal
      r[20] = emp.overtime;
      r[21] = emp.health;
      r[22] = emp.transport;
      r[23] = emp.family;
      r[24] = emp.seniority;
      r[25] = 14400; // working minutes (metadata)
      r[26] = 0;
      r[33] = emp.badalTeachCount; // count under كشف الحضور
      r[34] = emp.badalTransCount; // count under كشف الحضور
      r[36] = 100; // attendance %
      r[37] = 0;
      r[38] = firstTotalAM; // gross subtotal
      r[39] = emp.badalTeachRp;
      r[40] = emp.badalTransRp;
      r[41] = emp.deductAttendance;
      r[42] = emp.deductTeaching;
      r[43] = emp.deductTahfidz;
      r[44] = totalDeductAS;
      r[45] = emp.motivation;
      r[46] = finalNetAU;
      aoa.push(r);
    }

    // Grand total row (blank name & seq, sums in monetary columns)
    const grandTotalRow = new Array<unknown>(47).fill('');
    grandTotalRow[11] = grandTotalBasic;
    grandTotalRow[46] = grandTotalNet;
    aoa.push(grandTotalRow);

    // Trailing blank rows (simulating Excel 900+ formatted blank rows)
    for (let i = 0; i < 20; i++) {
      aoa.push(new Array<unknown>(47).fill(''));
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (!options?.unmerged) {
      ws['!merges'] = [
        { s: { r: 1, c: 2 }, e: { r: 1, c: 46 } },
        { s: { r: 2, c: 2 }, e: { r: 2, c: 46 } },
        { s: { r: 5, c: 26 }, e: { r: 5, c: 35 } }, // كشف الحضور
        { s: { r: 5, c: 0 }, e: { r: 6, c: 0 } },
        { s: { r: 5, c: 1 }, e: { r: 6, c: 1 } },
      ];
    }
    return ws;
  };

  const wb = XLSX.utils.book_new();
  const wsIkhwan = buildSheet([
    {
      seq: 1,
      nameAr: 'أحمد فوزي',
      deptAr: 'الإدارة العامة',
      extraDuty1Text: 'Koordinator Lab',
      basic: 2500000,
      teaching: 400000,
      divisionAllow: 300000,
      extra1: 200000,
      extra2: 0,
      overtime: 100000,
      health: 150000,
      transport: 250000,
      family: 300000,
      seniority: 100000,
      badalTeachCount: 2,
      badalTransCount: 1,
      badalTeachRp: 40000,
      badalTransRp: 30000,
      deductAttendance: 50000,
      deductTeaching: 20000,
      deductTahfidz: 0,
      motivation: 100000,
    },
    {
      seq: 2,
      nameAr: 'محمد', // Intentionally ambiguous first name when two Muhammad employees exist
      deptAr: 'التحفيظ',
      basic: 2000000,
      teaching: 300000,
      divisionAllow: 0,
      extra1: 0,
      extra2: 0,
      overtime: 0,
      health: 100000,
      transport: 200000,
      family: 0,
      seniority: 0,
      badalTeachCount: 0,
      badalTransCount: 0,
      badalTeachRp: 0,
      badalTransRp: 0,
      deductAttendance: 0,
      deductTeaching: 0,
      deductTahfidz: 30000,
      motivation: 0,
    },
    {
      seq: 3,
      nameAr: 'شخص غير معروف', // Completely unknown name
      deptAr: 'الأمن',
      basic: 1500000,
      teaching: 0,
      divisionAllow: 0,
      extra1: 0,
      extra2: 0,
      overtime: 0,
      health: 0,
      transport: 150000,
      family: 0,
      seniority: 0,
      badalTeachCount: 0,
      badalTransCount: 0,
      badalTeachRp: 0,
      badalTransRp: 0,
      deductAttendance: 0,
      deductTeaching: 0,
      deductTahfidz: 0,
      motivation: 0,
    },
  ]);

  const wsAkhwat = buildSheet([
    {
      seq: 1,
      nameAr: 'فاطمة الزهراء',
      deptAr: 'قسم الأخوات',
      basic: 2200000,
      teaching: 350000,
      divisionAllow: 150000,
      extra1: 0,
      extra2: 0,
      overtime: 0,
      health: 100000,
      transport: 200000,
      family: 0,
      seniority: 50000,
      badalTeachCount: 1,
      badalTransCount: 0,
      badalTeachRp: 20000,
      badalTransRp: 0,
      deductAttendance: 20000,
      deductTeaching: 0,
      deductTahfidz: 0,
      motivation: 50000,
    },
  ]);

  XLSX.utils.book_append_sheet(wb, wsIkhwan, 'IKHWAN');
  XLSX.utils.book_append_sheet(wb, wsAkhwat, 'AKHWAT');
  const rawBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Uint8Array(rawBuf);
}

const syntheticIkhwanEmployees: Employee[] = [
  {
    id: 'emp-syn-1',
    institution_id: IKHWAN_INST_ID,
    employee_code: 'ATB-IKH-101',
    full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
    employment_status: 'permanent',
  } as Employee,
  {
    id: 'emp-syn-2',
    institution_id: IKHWAN_INST_ID,
    employee_code: 'ATB-IKH-102',
    full_name: 'Ustadz Muhammad Ziyad, Lc.',
    employment_status: 'permanent',
  } as Employee,
  {
    id: 'emp-syn-3',
    institution_id: IKHWAN_INST_ID,
    employee_code: 'ATB-IKH-103',
    full_name: 'Ustadz Muhammad Fikri, S.Pd.',
    employment_status: 'contract',
  } as Employee,
  {
    id: 'emp-syn-4',
    institution_id: IKHWAN_INST_ID,
    employee_code: 'ATB-IKH-104',
    full_name: 'Faisal Rahman',
    employment_status: 'permanent',
  } as Employee,
];

const syntheticAkhwatEmployees: Employee[] = [
  {
    id: 'emp-syn-akh-1',
    institution_id: AKHWAT_INST_ID,
    employee_code: 'ATB-AKH-201',
    full_name: 'Ustadzah Fatimah Azzahra, S.Pd.',
    employment_status: 'permanent',
  } as Employee,
];

const syntheticPeriod: PayrollPeriod = {
  id: 'period-syawwal-1447-test',
  institution_id: IKHWAN_INST_ID,
  hijri_month: 10,
  hijri_month_name: 'Syawwal',
  hijri_year: 1447,
  period_code: '1447-10-IKH',
  gregorian_start: '2026-03-20',
  gregorian_end: '2026-04-18',
  status: 'open',
  created_at: '2026-03-20T00:00:00Z',
};

describe('Payroll Multi-Sheet Arabic Sullam Rawatib & Custom Excel Reader', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('parses Eastern Arabic digits in parseNominal safely', () => {
    expect(parseNominal('٢٥٠٠٠٠٠')).toBe(2500000);
    expect(parseNominal('Rp ٢.٥٠٠.٠٠٠')).toBe(2500000);
  });

  it('inspects multi-sheet Arabic workbook and recommends branch-matched sheet', () => {
    const buffer = buildSyntheticArabicSullamWorkbook();

    const inspIkhwan = inspectPayrollWorkbook(buffer, IKHWAN_INST_ID);
    expect(inspIkhwan.sheets).toHaveLength(2);
    expect(inspIkhwan.recommendedSheetName).toBe('IKHWAN');
    expect(inspIkhwan.sheets[0].detectedFormat).toBe('arabic_sullam');
    expect(inspIkhwan.sheets[0].estimatedEmployeeRows).toBe(3);
    expect(inspIkhwan.sheets[0].detectedTitle).toContain('سلم الرواتب');
    expect(inspIkhwan.sheets[1].sheetName).toBe('AKHWAT');
    expect(inspIkhwan.sheets[1].estimatedEmployeeRows).toBe(1);

    const inspAkhwat = inspectPayrollWorkbook(buffer, AKHWAT_INST_ID);
    expect(inspAkhwat.recommendedSheetName).toBe('AKHWAT');
  });

  it('parses all itemized earnings & deductions accurately without double-counting subtotals or attendance metrics', () => {
    const buffer = buildSyntheticArabicSullamWorkbook();
    const parsed = parsePayrollWorkbookSheet(buffer, { sheetName: 'IKHWAN' });

    expect(parsed.detectedFormat).toBe('arabic_sullam');
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.skippedBlankOrSummaryRows).toBeGreaterThanOrEqual(21);

    // Row 1 exact formula check:
    // Earnings = 2,500,000 + 400,000 + 300,000 + 200,000 + 100,000 + 150,000 + 250,000 + 300,000 + 100,000 + 40,000 + 30,000 + 100,000 = 4,470,000
    // Deductions = 50,000 + 20,000 = 70,000
    // Net = 4,400,000
    const row1 = parsed.rows[0];
    expect(row1.nama_pegawai).toBe('أحمد فوزي');
    expect(row1.transliterated_name).toBe('Ahmad Fauzi');
    expect(row1.sheet_net_total).toBe(4400000);

    const earnSum = (row1.custom_earnings || []).reduce((s, i) => s + i.amount, 0);
    const dedSum = (row1.custom_deductions || []).reduce((s, i) => s + i.amount, 0);
    expect(earnSum).toBe(4470000);
    expect(dedSum).toBe(70000);
    expect(earnSum - dedSum).toBe(row1.sheet_net_total);

    // Latin extra-duty note appended safely to label
    const extra1Item = row1.custom_earnings?.find((i) => i.code === 'ALLOW_EXTRA_1');
    expect(extra1Item?.label).toBe('Tunjangan Tugas Tambahan 1 (Koordinator Lab)');

    // Every single earning & deduction item uses a valid PostgreSQL paycheck_items.category
    for (const item of [...(row1.custom_earnings || []), ...(row1.custom_deductions || [])]) {
      expect(VALID_PAYCHECK_CATEGORIES.has(item.category)).toBe(true);
    }
  });

  it('disambiguates duplicate Badal columns accurately even when merged cells are unmerged', () => {
    const unmergedBuf = buildSyntheticArabicSullamWorkbook({ unmerged: true });
    const parsed = parsePayrollWorkbookSheet(unmergedBuf, { sheetName: 'IKHWAN' });
    const row1 = parsed.rows[0];
    const earnSum = (row1.custom_earnings || []).reduce((s, i) => s + i.amount, 0);
    const dedSum = (row1.custom_deductions || []).reduce((s, i) => s + i.amount, 0);
    expect(earnSum - dedSum).toBe(4400000);
  });

  it('transliterates Arabic names, auto-matches unambiguous ones, blocks ambiguous ones with suggestions, and honors saved aliases', () => {
    expect(transliterateArabicToIndonesian('أحمد فوزي')).toBe('Ahmad Fauzi');
    expect(transliterateArabicToIndonesian('فاطمة الزهراء')).toBe('Fatimah Azzahra');
    expect(scoreEmployeeNameMatch('أحمد فوزي', 'Ustadz Ahmad Fauzi, M.Pd.')).toBeGreaterThanOrEqual(0.9);

    const buffer = buildSyntheticArabicSullamWorkbook();
    const parsed = parsePayrollWorkbookSheet(buffer, { sheetName: 'IKHWAN' });

    const dryRun1 = dryRunValidatePayrollRows(parsed.rows, syntheticIkhwanEmployees);
    expect(dryRun1.rows[0].matched_employee_id).toBe('emp-syn-1');
    expect(dryRun1.rows[0].has_errors).toBe(false);
    expect(dryRun1.rows[0].match_method).toBe('arabic_transliteration');
    expect(dryRun1.rows[0].warnings_json.length).toBeGreaterThan(0);

    // Ambiguous "محمد" must NOT falsely auto-match when two Muhammads exist
    expect(dryRun1.rows[1].matched_employee_id).toBeNull();
    expect(dryRun1.rows[1].has_errors).toBe(true);
    expect(dryRun1.rows[1].match_status).toBe('manual_resolution_needed');
    expect(dryRun1.rows[1].suggested_employee_ids).toContain('emp-syn-2');
    expect(dryRun1.rows[1].suggested_employee_ids).toContain('emp-syn-3');

    // Applying persistent alias auto-matches immediately with zero warning
    const aliasKey = normalizePayrollAliasKey('محمد');
    const dryRun2 = dryRunValidatePayrollRows(parsed.rows, syntheticIkhwanEmployees, {
      nameAliases: { [aliasKey]: 'emp-syn-2' },
    });
    expect(dryRun2.rows[1].matched_employee_id).toBe('emp-syn-2');
    expect(dryRun2.rows[1].match_method).toBe('alias');
    expect(dryRun2.rows[1].has_errors).toBe(false);
    expect(dryRun2.rows[1].warnings_json).toHaveLength(0);
  });

  it('parses custom Indonesian Excel with shifted title row, extra allowances, potongan lainnya, and bottom TOTAL row', () => {
    const aoa = [
      ['DAFTAR GAJI PEGAWAI BULAN SYAWWAL 1447 H'],
      [],
      [
        'No',
        'NIP',
        'Nama Lengkap',
        'Gaji Pokok',
        'Tunjangan Transportasi',
        'Honor Lembur',
        'Potongan Lainnya',
        'Gaji Bersih',
      ],
      [1, 'ATB-IKH-101', 'Ahmad Fauzi', 3000000, 250000, 150000, 50000, 3350000],
      ['', '', 'TOTAL', 3000000, 250000, 150000, 50000, 3350000],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Gaji');
    const buf = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));

    const parsed = parsePayrollWorkbookSheet(buf);
    expect(parsed.rows).toHaveLength(1);
    const dry = dryRunValidatePayrollRows(parsed.rows, syntheticIkhwanEmployees);
    expect(dry.hasBlockingErrors).toBe(false);
    expect(dry.rows[0].gross).toBe(3400000);
    expect(dry.rows[0].deductions).toBe(50000);
    expect(dry.rows[0].net).toBe(3350000);
  });

  it('recalculates total_gross & total_net on manual resolution, prevents duplicates, learns alias, and supports row exclusion', async () => {
    const buffer = buildSyntheticArabicSullamWorkbook();
    const staged = await payrollService.stagePayrollFile({
      periodId: syntheticPeriod.id,
      institutionId: IKHWAN_INST_ID,
      fileName: 'Data Gaji Pegawai.xlsx',
      buffer,
      employeesOverride: syntheticIkhwanEmployees,
    });

    const beforeImport = await payrollService.getPayrollImportById(staged.importId);
    expect(beforeImport).not.toBeNull();
    // Only row 1 (net 4,400,000) is valid initially; rows 2 & 3 have blocking errors
    expect(beforeImport!.valid_count).toBe(1);
    expect(beforeImport!.error_count).toBe(2);
    expect(beforeImport!.total_net).toBe(4400000);

    const row2 = beforeImport!.rows![1];
    const row3 = beforeImport!.rows![2];

    // Prevent mapping row 2 to emp-syn-1 which is already used by row 1
    await expect(
      payrollService.resolvePayrollRowEmployee(row2.id!, 'emp-syn-1', {
        employeeHint: syntheticIkhwanEmployees[0],
      })
    ).rejects.toThrow(/sudah dipetakan/);

    // Resolve row 2 to emp-syn-2 (net = 2,000,000 + 300,000 + 100,000 + 200,000 - 30,000 = 2,570,000)
    await payrollService.resolvePayrollRowEmployee(row2.id!, 'emp-syn-2', {
      employeeHint: syntheticIkhwanEmployees[1],
    });

    const afterResolve = await payrollService.getPayrollImportById(staged.importId);
    expect(afterResolve!.valid_count).toBe(2);
    expect(afterResolve!.error_count).toBe(1);
    expect(afterResolve!.total_net).toBe(4400000 + 2570000);

    // Exclude unknown row 3 -> 0 errors remaining, ready to publish
    const afterExclude = await payrollService.excludePayrollRow(staged.importId, row3.id!);
    expect(afterExclude.total_rows).toBe(2);
    expect(afterExclude.valid_count).toBe(2);
    expect(afterExclude.error_count).toBe(0);
    expect(afterExclude.total_net).toBe(6970000);

    // Re-staging the exact same file now auto-matches row 2 via learned alias memory!
    const restaged = await payrollService.stagePayrollFile({
      periodId: syntheticPeriod.id,
      institutionId: IKHWAN_INST_ID,
      fileName: 'Data Gaji Pegawai.xlsx',
      buffer,
      employeesOverride: syntheticIkhwanEmployees,
    });
    expect(restaged.result.rows[1].matched_employee_id).toBe('emp-syn-2');
    expect(restaged.result.rows[1].match_method).toBe('alias');
  });

  it('renders multi-sheet switcher, itemized breakdown, and live total update on manual resolution inside PayrollImportModal', async () => {
    const buffer = buildSyntheticArabicSullamWorkbook();
    const fakeFile = new File([buffer.buffer as ArrayBuffer], 'Data Gaji Pegawai.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(fakeFile, 'arrayBuffer', {
      value: () => Promise.resolve(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)),
    });

    const { container } = render(
      <PayrollImportModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        period={syntheticPeriod}
        institutionId={IKHWAN_INST_ID}
        employees={[...syntheticIkhwanEmployees, ...syntheticAkhwatEmployees]}
      />
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput, { target: { files: [fakeFile] } });

    // Wait for Arabic workbook staging & multi-sheet switcher to appear
    await waitFor(() => {
      expect(screen.getByText('Format Sullam Rawatib (Arab)')).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'IKHWAN (3)' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'AKHWAT (1)' })).toBeTruthy();
    });

    // Expand itemized breakdown on row 1
    const expandButtons = screen.getAllByRole('button', { name: /Lihat Rincian/i });
    fireEvent.click(expandButtons[0]);
    expect(screen.getByText('Tunjangan Tugas Tambahan 1 (Koordinator Lab)')).toBeTruthy();
    expect(screen.getByText('Potongan Kehadiran')).toBeTruthy();

    // Switch sheet to AKHWAT (1) directly without re-uploading
    fireEvent.click(screen.getByRole('tab', { name: 'AKHWAT (1)' }));
    await waitFor(() => {
      expect(screen.getByText('فاطمة الزهراء')).toBeTruthy();
      expect(screen.getByText(/Seluruh Baris Valid & Terverifikasi/i)).toBeTruthy();
    });

    const publishBtn = screen.getByRole('button', { name: /Terbitkan 1 Slip Gaji/i });
    expect((publishBtn as HTMLButtonElement).disabled).toBe(false);
  });

  /**
   * Builds a synthetic 52-column (A..AZ) Safar 1448 H style workbook with:
   * - Column-numbering row on Row 0 (1..52)
   * - Dual Arabic (Col B) + unlabeled Latin full-name column (Col C)
   * - Post-subtotal deductions AW (CASHBON), AX (TRANPORTASI typo), AY (DONASI), and final AZ (TOTAL)
   * Using 100% synthetic test personas (ZERO real employee PII).
   */
  function buildSyntheticSafar52ColWorkbook(options?: { stripFormulas?: boolean }): Uint8Array {
    const aoa: unknown[][] = [];
    // Row 0: column numbering helper row 1..52
    aoa.push(Array.from({ length: 52 }, (_, i) => i + 1));
    aoa.push([]);
    aoa.push([]);
    // Row 3: Basmalah
    const r3 = new Array<unknown>(52).fill('');
    r3[13] = 'بسم الله الرحمن الرحيم';
    aoa.push(r3);
    // Row 4: Title
    const r4 = new Array<unknown>(52).fill('');
    r4[12] = 'سلم الرواتب موظفين معهد التبيان الشهر صفر 1448 هـ';
    aoa.push(r4);
    aoa.push([]);
    aoa.push(['رواتب موظفي الإدارة العامة :']);

    // Row 7 (Excel 8): Primary headers A..AZ (Col 2 / C deliberately blank!)
    const h7 = new Array<unknown>(52).fill('');
    h7[0] = 'م';
    h7[1] = 'أسماء الموظفين والمدرسين';
    h7[2] = ''; // Unlabeled Latin full-name column!
    h7[3] = 'أسماء الأقسام ';
    h7[4] = 'تدريس لحصة واحدة';
    h7[5] = 'الدرجة ';
    h7[6] = 'سنة الالتحاق';
    h7[7] = 'ولد/زوجة';
    h7[8] = 'الأضافي 1';
    h7[9] = 'الإضافي 2';
    h7[10] = 'الإضافي 3';
    h7[11] = 'الإضافي 4';
    h7[12] = 'الأساسي ';
    h7[13] = 'حصة التدريس\nفي الشهر';
    h7[14] = 'تدريس';
    h7[15] = 'الأقسام';
    h7[16] = 'الإضافي 1';
    h7[17] = 'الإضافي 2';
    h7[18] = 'الإضافي 3';
    h7[19] = 'الإضافي 4';
    h7[20] = 'مجموع';
    h7[21] = 'الساعة الإضافية';
    h7[22] = 'الصحة';
    h7[23] = 'المواصلات';
    h7[24] = 'الأسرة';
    h7[25] = 'العلاوة';
    h7[26] = 'الدوام ';
    h7[27] = 'كشف الحضور';
    h7[37] = 'النسبة ';
    h7[38] = 'تأخر التقرير';
    h7[39] = 'المجموع الأول';
    h7[40] = 'بدل التدريس';
    h7[41] = 'بدل المواصلات';
    h7[42] = 'الخصم الحضور';
    h7[43] = 'الخصم التدريس';
    h7[44] = 'الخصم التحفيظ';
    h7[45] = 'مجموع\n الخصومات';
    h7[46] = 'تحفيز الموظفين';
    h7[47] = 'المجموع';
    h7[48] = 'CASHBON';
    h7[49] = 'TRANPORTASI';
    h7[50] = 'DONASI';
    h7[51] = 'TOTAL';
    aoa.push(h7);

    // Row 8 (Excel 9): Sub-headers
    const h8 = new Array<unknown>(52).fill('');
    h8[20] = 'الأساسي والإضافي';
    h8[26] = 14400;
    h8[27] = 'غياب';
    h8[28] = 'تأخر';
    h8[29] = 'استأذان ';
    h8[30] = 'مرض';
    h8[31] = 'عدد الأذونات خلال ساعات العمل';
    h8[32] = 'الغياب في التدريس';
    h8[33] = 'الغياب في حلقة التحفيظ';
    h8[34] = 'بدل التدريس';
    h8[35] = 'بدل المواصلات';
    h8[36] = 'المدة المتبقية من الإجازة';
    h8[37] = 100;
    aoa.push(h8);

    // Synthetic Row 9 (Excel 10): Ahmad Fauzi with Earning المواصلات (200k) AND Post-Subtotal Deductions CASHBON (500k) + TRANPORTASI (65,450) + DONASI (50k)
    const row1 = new Array<unknown>(52).fill('');
    row1[0] = 1;
    row1[1] = 'أحمد فوزي';
    row1[2] = 'AHMAD FAUZI, S.Sy.'; // Academic suffix stripped cleanly!
    row1[3] = 'تقنية المعلومات';
    row1[4] = 15000;
    row1[6] = 2022;
    row1[12] = 2000000; // basic
    row1[13] = 10; // sessions count
    row1[14] = 150000; // teaching
    row1[15] = 300000; // division
    row1[16] = 100000; // extra 1
    row1[20] = 2550000; // subtotal U
    row1[22] = 120000; // health
    row1[23] = 200000; // transport earning (المواصلات)
    row1[24] = 75000; // family
    row1[25] = 105000; // seniority
    row1[26] = 14400;
    row1[37] = 100;
    row1[39] = 3050000; // AN
    row1[40] = 40000; // badal teach
    row1[41] = 0;
    row1[42] = 0;
    row1[43] = 40000; // deduct teaching
    row1[44] = 0;
    row1[45] = 40000; // AT total pre-deductions
    row1[46] = 50000; // motivation
    row1[47] = 3100000; // AV = 3,050,000 + 40,000 - 40,000 + 50,000
    row1[48] = 500000; // AW CASHBON
    row1[49] = 65450; // AX TRANPORTASI deduction
    row1[50] = 50000; // AY DONASI
    row1[51] = 2484550; // AZ = 3,100,000 - 615,450
    aoa.push(row1);

    // Synthetic Row 10 (Excel 11): Faisal Rahman with 0 basic salary (part-time teacher, paid from teaching & division)
    const row2 = new Array<unknown>(52).fill('');
    row2[0] = 2;
    row2[1] = 'فيصل رحمن';
    row2[2] = 'Faisal Rahman, S.Pd.I.';
    row2[3] = 'المدرس';
    row2[12] = 0;
    row2[14] = 1200000;
    row2[15] = 300000;
    row2[20] = 1500000;
    row2[26] = 14400;
    row2[37] = 100;
    row2[39] = 1500000;
    row2[45] = 0;
    row2[47] = 1500000;
    row2[48] = 100000; // CASHBON
    row2[49] = 0;
    row2[50] = 0;
    row2[51] = 1400000;
    aoa.push(row2);

    // Grand total row (no name/seq)
    const totalRow = new Array<unknown>(52).fill('');
    totalRow[12] = 2000000;
    totalRow[47] = 4600000;
    totalRow[51] = 3884550;
    aoa.push(totalRow);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 3, c: 13 }, e: { r: 3, c: 30 } },
      { s: { r: 4, c: 12 }, e: { r: 4, c: 30 } },
      { s: { r: 7, c: 27 }, e: { r: 7, c: 36 } }, // كشف الحضور
      { s: { r: 7, c: 0 }, e: { r: 8, c: 0 } },
      { s: { r: 7, c: 1 }, e: { r: 8, c: 1 } },
    ];

    if (!options?.stripFormulas) {
      ws['AZ10'] = { t: 'n', v: 2484550, f: 'AV10-SUM(AW10:AY10)' };
      ws['AZ11'] = { t: 'n', v: 1400000, f: 'AV11-SUM(AW11:AY11)' };
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SAFAR');
    return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  }

  it('parses 52-column Safar 1448 H bilingual format with unlabeled Latin names and post-subtotal CASHBON/TRANPORTASI/DONASI deductions accurately', () => {
    const buf = buildSyntheticSafar52ColWorkbook();
    const parsed = parsePayrollWorkbookSheet(buf);

    expect(parsed.sheetName).toBe('SAFAR');
    expect(parsed.detectedFormat).toBe('arabic_sullam');
    expect(parsed.rows).toHaveLength(2);

    // Row 1 uses unlabeled Col C Latin name as primary and keeps Arabic name in arabic_name
    expect(parsed.rows[0].nama_pegawai).toBe('AHMAD FAUZI, S.Sy.');
    expect(parsed.rows[0].arabic_name).toBe('أحمد فوزي');
    expect(parsed.rows[0].sheet_net_total).toBe(2484550);

    // Dry-run matches BOTH employees cleanly via Latin normalized_name (with S.Sy. / S.Pd.I. stripped!)
    const dry = dryRunValidatePayrollRows(parsed.rows, syntheticIkhwanEmployees);
    expect(dry.hasBlockingErrors).toBe(false);
    expect(dry.rows[0].matched_employee_id).toBe('emp-syn-1');
    expect(dry.rows[0].match_method).toBe('normalized_name');
    expect(dry.rows[1].matched_employee_id).toBe('emp-syn-4');
    expect(dry.rows[1].match_method).toBe('normalized_name');

    // Earning المواصلات (200k) AND Deduction TRANPORTASI (65,450) are BOTH preserved distinctly!
    expect(
      dry.rows[0].earnings_json.find((i) => i.code === 'ALLOW_TRANSPORT')?.amount
    ).toBe(200000);
    expect(
      dry.rows[0].deductions_json.find((i) => i.code === 'DEDUCT_CASHBON')?.amount
    ).toBe(500000);
    expect(
      dry.rows[0].deductions_json.find((i) => i.code === 'DEDUCT_TRANSPORT')?.amount
    ).toBe(65450);
    expect(
      dry.rows[0].deductions_json.find((i) => i.code === 'DEDUCT_DONATION')?.amount
    ).toBe(50000);

    // Exact rupiah parity with AZ (TOTAL) — ZERO formula discrepancy warning!
    expect(dry.rows[0].gross).toBe(3140000);
    expect(dry.rows[0].deductions).toBe(655450);
    expect(dry.rows[0].net).toBe(2484550);
    expect(dry.rows[0].warnings_json).toHaveLength(0);
    expect(dry.rows[1].net).toBe(1400000);
    expect(dry.summary.totalNet).toBe(3884550);

    // All categories comply strictly with PostgreSQL paycheck_items.category CHECK constraint
    for (const row of dry.rows) {
      for (const item of [...row.earnings_json, ...row.deductions_json]) {
        expect(VALID_PAYCHECK_CATEGORIES.has(item.category)).toBe(true);
      }
    }
  });

  it('infers post-subtotal CASHBON/TRANPORTASI/DONASI deductions arithmetically even when Excel formulas are paste-valued', () => {
    const pasteValuedBuf = buildSyntheticSafar52ColWorkbook({ stripFormulas: true });
    const parsed = parsePayrollWorkbookSheet(pasteValuedBuf);
    const dry = dryRunValidatePayrollRows(parsed.rows, syntheticIkhwanEmployees);
    expect(dry.hasBlockingErrors).toBe(false);
    expect(dry.rows[0].net).toBe(2484550);
    expect(dry.rows[1].net).toBe(1400000);
  });

  it('displays Sheet SAFAR badge, bilingual Latin + Arabic names, and Cashbon/Transportasi/Donasi rincian in PayrollImportModal', async () => {
    const buffer = buildSyntheticSafar52ColWorkbook();
    const fakeFile = new File([buffer.buffer as ArrayBuffer], 'Data Gaji Pegawai Bulan Safar 1448 H.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(fakeFile, 'arrayBuffer', {
      value: () =>
        Promise.resolve(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)),
    });

    const { container } = render(
      <PayrollImportModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        period={syntheticPeriod}
        institutionId={IKHWAN_INST_ID}
        employees={syntheticIkhwanEmployees}
      />
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [fakeFile] } });

    await waitFor(() => {
      expect(screen.getByText('Sheet: SAFAR')).toBeTruthy();
      expect(screen.getByText('Rumus Excel Cocok 100%')).toBeTruthy();
      expect(screen.getByText('AHMAD FAUZI, S.Sy.')).toBeTruthy();
      expect(screen.getByText(/Arab: أحمد فوزي/)).toBeTruthy();
    });

    const expandButtons = screen.getAllByRole('button', { name: /Lihat Rincian/i });
    fireEvent.click(expandButtons[0]);

    expect(screen.getByText('Potongan Cashbon / Kasbon')).toBeTruthy();
    expect(screen.getByText('Potongan Transportasi')).toBeTruthy();
    expect(screen.getByText('Potongan Donasi / Sosial')).toBeTruthy();
    expect(screen.getByText('Tunjangan Transportasi')).toBeTruthy();

    const publishBtn = screen.getByRole('button', { name: /Terbitkan 2 Slip Gaji/i });
    expect((publishBtn as HTMLButtonElement).disabled).toBe(false);
  });
});
