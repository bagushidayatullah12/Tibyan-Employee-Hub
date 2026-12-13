import * as XLSX from 'xlsx';
import type { PayrollRow, PaycheckItemRow, PaycheckItemCategory } from '../../types/payroll';

export interface RawPayrollSpreadsheetRow {
  nip?: string | number;
  kode_pegawai?: string | number;
  nama_pegawai?: string;
  nama?: string;
  gaji_pokok?: string | number;
  tunjangan_jabatan?: string | number;
  tunjangan_kehadiran?: string | number;
  tunjangan_keluarga?: string | number;
  honor_mengajar?: string | number;
  bonus?: string | number;
  potongan_bpjs?: string | number;
  potongan_pajak?: string | number;
  potongan_sosial?: string | number;
  potongan_pinjaman?: string | number;
  potongan_absen?: string | number;
  potongan_lainnya?: string | number;
  catatan?: string;
  // Extended structured fields for Arabic Sullam Rawatib & custom multi-column spreadsheets
  arabic_name?: string;
  department_name?: string;
  source_row_number?: number;
  transliterated_name?: string;
  is_itemized_sheet?: boolean;
  custom_earnings?: PaycheckItemRow[];
  custom_deductions?: PaycheckItemRow[];
  sheet_gross_subtotal?: number;
  sheet_deductions_total?: number;
  sheet_net_total?: number;
}

export type PayrollSheetFormat =
  | 'arabic_sullam'
  | 'standard_template'
  | 'custom_table'
  | 'unknown';

export interface PayrollSheetSummary {
  sheetName: string;
  detectedFormat: PayrollSheetFormat;
  detectedTitle?: string;
  headerRowIndex: number;
  estimatedEmployeeRows: number;
  isReadable: boolean;
  branchHint: 'ikhwan' | 'akhwat' | null;
}

export interface PayrollWorkbookInspection {
  sheets: PayrollSheetSummary[];
  recommendedSheetName: string | null;
}

export interface PayrollParseOptions {
  sheetName?: string;
  preferredInstitutionId?: string;
  preferredBranchHint?: 'ikhwan' | 'akhwat' | null;
}

export interface ParsedPayrollSheetResult {
  rows: RawPayrollSpreadsheetRow[];
  sheetName: string;
  availableSheets: PayrollSheetSummary[];
  detectedFormat: PayrollSheetFormat;
  detectedTitle?: string;
  headerRowIndex: number;
  skippedBlankOrSummaryRows: number;
}

export interface PayrollDryRunOptions {
  nameAliases?: Record<string, string>;
}

export interface PayrollDryRunResult {
  rows: PayrollRow[];
  summary: {
    totalRows: number;
    validCount: number;
    errorCount: number;
    totalGross: number;
    totalDeductions: number;
    totalNet: number;
  };
  hasBlockingErrors: boolean;
}

const ARABIC_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const ARABIC_DIACRITICS_REGEX = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const EASTERN_ARABIC_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function convertEasternArabicDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => EASTERN_ARABIC_DIGITS[ch] ?? ch);
}

/**
 * Returns true if the input string contains Arabic script characters.
 */
export function containsArabicScript(input: string): boolean {
  return ARABIC_SCRIPT_REGEX.test(input);
}

/**
 * Normalizes Arabic text for deterministic header and name comparison:
 * strips diacritics/tatweel, unifies Alef/Yeh/Teh-Marbuta forms, converts Eastern digits.
 */
export function normalizeArabicText(input: string): string {
  return convertEasternArabicDigits(String(input || ''))
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

const ARABIC_NAME_TOKEN_DICTIONARY: Record<string, string> = {
  محمد: 'muhammad',
  احمد: 'ahmad',
  عبد: 'abdul',
  الله: 'allah',
  الرحمن: 'rahman',
  الرحيم: 'rahim',
  الكريم: 'karim',
  العزيز: 'aziz',
  الوهاب: 'wahab',
  المجيد: 'majid',
  الحميد: 'hamid',
  الحكيم: 'hakim',
  القادر: 'qadir',
  الغفور: 'ghafur',
  السلام: 'salam',
  اللطيف: 'latif',
  الخالق: 'khaliq',
  الفتاح: 'fattah',
  الرزاق: 'razzaq',
  الهادي: 'hadi',
  ابراهيم: 'ibrahim',
  اسماعيل: 'ismail',
  اسحاق: 'ishaq',
  يعقوب: 'yaqub',
  يوسف: 'yusuf',
  موسي: 'musa',
  عيسي: 'isa',
  داود: 'daud',
  داوود: 'daud',
  سليمان: 'sulaiman',
  يحيي: 'yahya',
  زكريا: 'zakaria',
  عمر: 'umar',
  عثمان: 'utsman',
  علي: 'ali',
  حسن: 'hasan',
  حسين: 'husain',
  خالد: 'khalid',
  طارق: 'tariq',
  بلال: 'bilal',
  سلمان: 'salman',
  عمار: 'ammar',
  ياسر: 'yasir',
  سعيد: 'said',
  سعد: 'saad',
  معاذ: 'muadz',
  انس: 'anas',
  زيد: 'zaid',
  زياد: 'ziyad',
  حمزه: 'hamzah',
  فوزي: 'fauzi',
  فيصل: 'faisal',
  فارس: 'faris',
  فرحان: 'farhan',
  فكري: 'fikri',
  فاضل: 'fadil',
  فهمي: 'fahmi',
  فتاح: 'fattah',
  حافظ: 'hafizh',
  حكيم: 'hakim',
  حنيف: 'hanif',
  هدايه: 'hidayat',
  رحمه: 'rahmat',
  رمضان: 'ramadhan',
  رضوان: 'ridwan',
  ريحان: 'rayhan',
  ريان: 'rayyan',
  سفيان: 'sufyan',
  صلاح: 'shalah',
  صالح: 'shaleh',
  لطفي: 'luthfi',
  مخلص: 'mukhlis',
  مفتاح: 'miftah',
  مصطفي: 'mustafa',
  نبيل: 'nabil',
  ناصر: 'nasir',
  نور: 'nur',
  باغوس: 'bagus',
  بغوس: 'bagus',
  عائشه: 'aisyah',
  فاطمه: 'fatimah',
  خديجه: 'khadijah',
  زينب: 'zainab',
  مريم: 'maryam',
  حفصه: 'hafshah',
  امنه: 'aminah',
  اسماء: 'asma',
  سميه: 'sumayyah',
  رقيه: 'ruqayyah',
  صفيه: 'shafiyah',
  سلمي: 'salma',
  ساره: 'sarah',
  الزهراء: 'azzahra',
  الهدي: 'alhuda',
  الدين: 'uddin',
  ابو: 'abu',
  ام: 'ummu',
  بن: 'bin',
  ابن: 'ibn',
  بنت: 'binti',
  بنتي: 'binti',
  سيتي: 'siti',
  ديوي: 'dewi',
  بوتري: 'putri',
  بوترا: 'putra',
  بوتيرا: 'putra',
  هاراهب: 'harahap',
  ناسوتيون: 'nasution',
  سيريجار: 'siregar',
  سيتياوان: 'setiawan',
  براتاما: 'pratama',
  سانتوسو: 'santoso',
};

const ARABIC_CHAR_MAP: Record<string, string> = {
  ا: 'a',
  ب: 'b',
  ت: 't',
  ث: 'ts',
  ج: 'j',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'dz',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'sy',
  ص: 'sh',
  ض: 'dh',
  ط: 'th',
  ظ: 'zh',
  ع: 'a',
  غ: 'gh',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  و: 'u',
  ي: 'i',
  ء: '',
  // Persian / Jawi letters occasionally used in Indonesian Arabic spellings
  پ: 'p',
  چ: 'c',
  ژ: 'z',
  ڤ: 'p',
  گ: 'g',
  ڠ: 'ng',
  ڽ: 'ny',
  ۏ: 'w',
};

const ARABIC_HONORIFIC_TOKENS = new Set([
  'الاستاذ',
  'استاذ',
  'الاستاذه',
  'استاذه',
  'الشيخ',
  'شيخ',
  'الحاج',
  'الحاجه',
  'دكتور',
  'دكتوره',
]);

function transliterateSingleArabicToken(normToken: string): string {
  if (!normToken) return '';
  if (ARABIC_NAME_TOKEN_DICTIONARY[normToken]) {
    return ARABIC_NAME_TOKEN_DICTIONARY[normToken];
  }

  // Handle compound عبد + ال... written without space (e.g. عبدالرحمن)
  if (normToken.startsWith('عبدال') && normToken.length > 5) {
    const tail = normToken.slice(3);
    const mappedTail = ARABIC_NAME_TOKEN_DICTIONARY[tail] || transliterateSingleArabicToken(tail);
    return `abdul ${mappedTail}`.trim();
  }

  // Handle الـ prefix (al-...)
  let working = normToken;
  let prefix = '';
  if (working.startsWith('ال') && working.length > 3) {
    prefix = 'al';
    working = working.slice(2);
    if (ARABIC_NAME_TOKEN_DICTIONARY[working]) {
      return `${prefix}${ARABIC_NAME_TOKEN_DICTIONARY[working]}`;
    }
  }

  let out = '';
  for (let i = 0; i < working.length; i++) {
    const ch = working[i];
    if (ch === 'و') {
      out += i === 0 ? 'w' : 'u';
    } else if (ch === 'ي') {
      out += i === 0 ? 'y' : 'i';
    } else if (ch === 'ا') {
      out += i === 0 ? 'a' : 'a';
    } else if (ARABIC_CHAR_MAP[ch] !== undefined) {
      out += ARABIC_CHAR_MAP[ch];
    } else if (/[a-z0-9]/i.test(ch)) {
      out += ch.toLowerCase();
    }
  }

  return `${prefix}${out}`;
}

/**
 * Transliterates an Arabic employee name into readable Indonesian Latin form
 * suitable for display hints and phonetic name matching.
 */
export function transliterateArabicToIndonesian(input: string): string {
  const cleaned = normalizeArabicText(input).replace(/[^\u0600-\u06FFa-zA-Z0-9\s-]/g, ' ');
  if (!cleaned) return '';
  const tokens = cleaned
    .split(/[\s-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !ARABIC_HONORIFIC_TOKENS.has(t));

  const transliterated = tokens
    .map((token) =>
      containsArabicScript(token) ? transliterateSingleArabicToken(token) : token.toLowerCase()
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!transliterated) return '';

  // Title-case for clean UI presentation
  return transliterated
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

/**
 * Clean and parse currency/number strings from spreadsheet
 */
export function parseNominal(val: unknown): number {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') {
    return isNaN(val) || !isFinite(val) ? 0 : Math.max(0, Math.round(val));
  }
  let str = convertEasternArabicDigits(String(val)).trim();
  if (!str || str === '-' || str === '—') return 0;

  // Remove currency prefixes like "Rp", "Rp.", "IDR"
  str = str.replace(/^(rp\.?|idr)\s*/i, '');
  // Remove suffix like ",-" or "/-"
  str = str.replace(/[,-]\s*$/, '');

  // Detect formatting:
  // If both dots and commas exist (e.g. 1.250.000,00 or 1,250,000.00)
  if (str.includes('.') && str.includes(',')) {
    const lastDot = str.lastIndexOf('.');
    const lastComma = str.lastIndexOf(',');
    if (lastComma > lastDot) {
      // Indonesian style: 1.250.000,00 -> remove dots, replace comma with dot
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US style: 1,250,000.00 -> remove commas
      str = str.replace(/,/g, '');
    }
  } else if (str.includes('.')) {
    // Has dots, no comma: e.g. 4.500.000
    const dotParts = str.split('.');
    if (dotParts.length > 2 || (dotParts.length === 2 && dotParts[1].length === 3)) {
      str = str.replace(/\./g, '');
    }
  } else if (str.includes(',')) {
    // Has commas, no dot: e.g. 4,500,000
    const commaParts = str.split(',');
    if (commaParts.length > 2 || (commaParts.length === 2 && commaParts[1].length === 3)) {
      str = str.replace(/,/g, '');
    } else {
      str = str.replace(',', '.');
    }
  }

  const cleaned = str.replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) || !isFinite(parsed) ? 0 : Math.max(0, Math.round(parsed));
}

function parseRawFloat(val: unknown): number {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') {
    return isNaN(val) || !isFinite(val) ? 0 : val;
  }
  return parseNominal(val);
}

const ACADEMIC_COMMA_SUFFIX_REGEX =
  /,\s*(?:s\.?\s*(?:pd\.?i?|kom|ag|psi|si|sos|hum|sy|t|e|h|fil|th\.?i?|ud|ip|ik|ak|ap|gz|kep|farm|pt|pi|hut|tp|tr\.?t?|km)|m\.?\s*(?:pd\.?i?|kom|ag|a|si|m|e|h|t|ba|sc|ed|hum|fil|th|kn)|a\.?\s*md(?:\.?\s*[a-z]+)?|d\.?\s*[34]|lc\.?|ph\.?\s*d\.?|prof\.?|gr\.?|ns\.?|apt\.?|al-?hafizh(?:ah)?|hafizh(?:ah)?).*$/i;

/**
 * Normalizes Latin name for fuzzy matching (stripping titles, honorifics, academic suffixes, extra spaces)
 */
export function normalizeNameForMatching(name: string): string {
  return name
    .toLowerCase()
    .replace(ACADEMIC_COMMA_SUFFIX_REGEX, '')
    .replace(
      /(ustadzah|ustadz|usth?\.?|k\.?h\.?|kyai|haji|h\.|hj\.|m\.pd\.?i?|s\.pd\.?i?|s\.kom|m\.kom|s\.ag|m\.ag|s\.psi|s\.si|s\.sos|s\.hum|s\.sy\.?|s\.t\.?|s\.e\.?|s\.h\.?|a\.md|lc\.?|m\.a\.?|m\.m\.?|dr\.|dra\.|drs\.|ir\.|al-?hafizh(?:ah)?)/gi,
      ''
    )
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Stable lookup key for persistent payroll name alias memory (works for both Arabic and Latin names).
 */
export function normalizePayrollAliasKey(sourceName: string): string {
  if (!sourceName) return '';
  if (containsArabicScript(sourceName)) {
    return `ar:${normalizeArabicText(sourceName).replace(/\s+/g, ' ').trim()}`;
  }
  const norm = normalizeNameForMatching(sourceName);
  return norm ? `lat:${norm}` : sourceName.trim().toLowerCase();
}

function tokenizeLatinNameForMatching(name: string): string[] {
  const cleaned = name
    .toLowerCase()
    .replace(ACADEMIC_COMMA_SUFFIX_REGEX, ' ')
    .replace(
      /\b(ustadzah|ustadz|usth?\.?|k\.?h\.?|kyai|haji|hj\.?|h\.|dr\.?|dra\.?|drs\.?|ir\.?|prof\.?|al-?hafizh(?:ah)?|hafizh(?:ah)?|s\.pd\.?i?|m\.pd\.?i?|s\.kom|m\.kom|s\.ag|m\.ag|s\.psi|s\.si|s\.sos|s\.hum|s\.sy|s\.fil|s\.th\.?i?|s\.ud|s\.tr\.?t?|s\.t|s\.e|s\.h|m\.e|m\.h|m\.a|m\.m|m\.t|m\.si|a\.md|lc|gr)\b/gi,
      ' '
    )
    .replace(/[.,'"`()[\]/\\_-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.split(' ').filter(Boolean) : [];
}

function toIndonesianPhonetic(token: string): string {
  return token
    .toLowerCase()
    .replace(/^al(?=[a-z]{3,})/, '')
    .replace(/sy|sh/g, 's')
    .replace(/kh|ch/g, 'k')
    .replace(/ts|th/g, 's')
    .replace(/dz|dh|zh/g, 'z')
    .replace(/gh/g, 'g')
    .replace(/ph/g, 'f')
    .replace(/p/g, 'f')
    .replace(/v/g, 'f')
    .replace(/q|c/g, 'k')
    .replace(/y/g, 'i')
    .replace(/ou|ow|au/g, 'au')
    .replace(/(.)\1+/g, '$1');
}

function toConsonantSkeleton(token: string): string {
  const phonetic = toIndonesianPhonetic(token);
  const stripped = phonetic.replace(/[aeiou]/g, '').replace(/h$/g, '');
  return stripped || phonetic;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return Math.max(0, 1 - levenshteinDistance(a, b) / maxLen);
}

function scoreTokenPair(srcToken: string, empToken: string): number {
  if (srcToken === empToken) return 1;
  const srcPhon = toIndonesianPhonetic(srcToken);
  const empPhon = toIndonesianPhonetic(empToken);
  if (srcPhon === empPhon) return 0.96;

  // Handle common Indonesian prefix/abbreviation forms (e.g. "m" / "muh" for "muhammad", "abd" for "abdul")
  if (
    (srcPhon === 'm' || srcPhon === 'muh' || srcPhon === 'moh') &&
    (empPhon === 'muhamad' || empPhon === 'mohamad')
  ) {
    return 0.85;
  }
  if (
    (empPhon === 'm' || empPhon === 'muh' || empPhon === 'moh') &&
    (srcPhon === 'muhamad' || srcPhon === 'mohamad')
  ) {
    return 0.85;
  }

  const phonSim = stringSimilarity(srcPhon, empPhon);
  const srcSkel = toConsonantSkeleton(srcToken);
  const empSkel = toConsonantSkeleton(empToken);
  const skelSim =
    srcSkel.length >= 2 && empSkel.length >= 2
      ? stringSimilarity(srcSkel, empSkel)
      : phonSim;

  // Give consonant skeleton strong weight because Arabic omits short vowels
  const combined = Math.max(phonSim, skelSim * 0.94, phonSim * 0.45 + skelSim * 0.55);

  // Prefix boost when one is a clipped form of the other (length >= 4)
  if (
    srcPhon.length >= 4 &&
    empPhon.length >= 4 &&
    (empPhon.startsWith(srcPhon) || srcPhon.startsWith(empPhon))
  ) {
    return Math.max(combined, 0.86);
  }

  return combined;
}

/**
 * Computes a 0..1 similarity score between a spreadsheet employee name (Arabic or Latin)
 * and a database employee full_name.
 */
export function scoreEmployeeNameMatch(sourceName: string, employeeFullName: string): number {
  if (!sourceName || !employeeFullName) return 0;

  const isArabic = containsArabicScript(sourceName);
  const sourceLatin = isArabic ? transliterateArabicToIndonesian(sourceName) : sourceName;

  const srcTokens = tokenizeLatinNameForMatching(sourceLatin);
  const empTokens = tokenizeLatinNameForMatching(employeeFullName);
  if (srcTokens.length === 0 || empTokens.length === 0) return 0;

  // Exact joined phonetic match check (handles "Abdul Rahman" vs "Abdurrahman" or "Hidayat Allah" vs "Hidayatullah")
  const srcJoinedPhon = toIndonesianPhonetic(srcTokens.join(''));
  const empJoinedPhon = toIndonesianPhonetic(empTokens.join(''));
  if (srcJoinedPhon === empJoinedPhon) return 0.98;

  const joinedSkelSim = stringSimilarity(
    toConsonantSkeleton(srcTokens.join('')),
    toConsonantSkeleton(empTokens.join(''))
  );

  // Greedy best token-to-token alignment without reusing employee tokens
  const usedEmpIdx = new Set<number>();
  let matchedScoreSum = 0;
  let strongMatches = 0;

  for (const sTok of srcTokens) {
    let bestScore = 0;
    let bestIdx = -1;
    for (let j = 0; j < empTokens.length; j++) {
      if (usedEmpIdx.has(j)) continue;
      const sc = scoreTokenPair(sTok, empTokens[j]);
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0 && bestScore >= 0.5) {
      usedEmpIdx.add(bestIdx);
      matchedScoreSum += bestScore;
      if (bestScore >= 0.8) strongMatches += 1;
    } else {
      matchedScoreSum += bestScore * 0.5;
    }
  }

  const srcCoverage = matchedScoreSum / srcTokens.length;
  const empCoverage = matchedScoreSum / empTokens.length;

  // Combine token recall (source->emp) and symmetric coverage
  let score = srcCoverage * 0.72 + empCoverage * 0.28;

  // Also blend joined phonetic/skeleton similarity for compound words (e.g. Hidayatullah / Fatimah Azzahra)
  const joinedPhonSim = stringSimilarity(srcJoinedPhon, empJoinedPhon);
  const joinedBlend = Math.max(joinedPhonSim, joinedSkelSim * 0.93);
  if (joinedBlend > score && (srcTokens.length >= 2 || empTokens.length === 1)) {
    score = score * 0.45 + joinedBlend * 0.55;
  }

  // Soft penalty when source is only a single word compared against a multi-word employee name
  if (srcTokens.length === 1 && empTokens.length > 1) {
    score *= 0.88;
  }

  // Require at least one genuinely strong token alignment to stay above 0.75
  if (strongMatches === 0 && joinedBlend < 0.85) {
    score = Math.min(score, 0.72);
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

/**
 * Generates official Excel template for Payroll Import
 */
export function generatePayrollTemplateBuffer(): Uint8Array {
  const headers = [
    'NIP / Kode Pegawai',
    'Nama Lengkap Pegawai',
    'Gaji Pokok',
    'Tunjangan Jabatan',
    'Tunjangan Kehadiran',
    'Tunjangan Keluarga',
    'Honor Mengajar',
    'Bonus / Insentif',
    'Potongan BPJS',
    'Potongan Pajak PPh21',
    'Potongan Sosial',
    'Potongan Pinjaman',
    'Potongan Kehadiran',
    'Catatan Khusus',
  ];

  const sampleRow1 = [
    'ATB-IKH-001',
    'Ustadz Ahmad Fauzi, M.Pd.',
    3500000,
    750000,
    450000,
    300000,
    500000,
    0,
    150000,
    0,
    50000,
    0,
    0,
    'Gaji normal periode Syawwal',
  ];

  const sampleRow2 = [
    'ATB-IKH-002',
    'Ustadz Muhammad Ziyad, Lc.',
    3800000,
    500000,
    400000,
    0,
    600000,
    200000,
    150000,
    0,
    50000,
    0,
    0,
    'Bonus pembinaan tahfidz mutqin',
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow1, sampleRow2]);

  ws['!cols'] = [
    { wch: 18 },
    { wch: 32 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 18 },
    { wch: 30 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Template Payroll');
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Uint8Array(buffer);
}

const MAX_PAYROLL_SPREADSHEET_BYTES = 5 * 1024 * 1024; // 5 MB cap against zip-bomb DoS
const MAX_PAYROLL_SPREADSHEET_ROWS = 5000;
const MAX_HEADER_SCAN_ROWS = 25;

interface HeaderColumnInfo {
  colIndex: number;
  rawPrimary: string;
  rawSub: string;
  rawParentGroup: string;
  normArabic: string;
  normSubArabic: string;
  normParentArabic: string;
  normLatin: string;
  normSubLatin: string;
  isUnderAttendanceGroup: boolean;
}

interface MonetaryColumnSpec {
  colIndex: number;
  code: string;
  label: string;
  category: PaycheckItemCategory;
  direction: 'earning' | 'deduction';
  extraSlot?: number;
}

type StandardPayrollFieldKey =
  | 'nip'
  | 'nama_pegawai'
  | 'gaji_pokok'
  | 'tunjangan_jabatan'
  | 'tunjangan_kehadiran'
  | 'tunjangan_keluarga'
  | 'honor_mengajar'
  | 'bonus'
  | 'potongan_bpjs'
  | 'potongan_pajak'
  | 'potongan_sosial'
  | 'potongan_pinjaman'
  | 'potongan_absen'
  | 'potongan_lainnya'
  | 'catatan';

interface AnalyzedSheetLayout {
  sheetName: string;
  detectedFormat: PayrollSheetFormat;
  detectedTitle?: string;
  headerRowIndex: number;
  dataStartRowIndex: number;
  isReadable: boolean;
  branchHint: 'ikhwan' | 'akhwat' | null;
  matrix: unknown[][];
  columns: HeaderColumnInfo[];
  seqCol: number;
  codeCol: number;
  nameCol: number;
  latinNameCol: number;
  deptCol: number;
  notesCol: number;
  basicCol: number;
  grossSubtotalCol: number;
  totalDeductionsCol: number;
  intermediateNetCol: number;
  netTotalCol: number;
  extraDutyLabelCols: Map<number, number>; // slot (1..6) -> colIndex holding text description
  monetaryCols: MonetaryColumnSpec[];
  standardFieldCols: Map<number, StandardPayrollFieldKey>;
}

function formatCleanHeaderLabel(prefix: string, rawHeader: string): string {
  const cleaned = String(rawHeader || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return `${prefix} Lainnya`;
  const titled = cleaned
    .toLowerCase()
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
  return titled.toLowerCase().startsWith(prefix.toLowerCase()) ? titled : `${prefix} ${titled}`;
}

function inferPostSubtotalColumnDirection(
  matrix: unknown[][],
  worksheet: XLSX.WorkSheet,
  dataStartRowIndex: number,
  colIndex: number,
  intermediateNetCol: number,
  netTotalCol: number,
  postBandCols: number[],
  normLatin: string
): 'earning' | 'deduction' {
  // 1. Check Excel formula on netTotalCol if available (e.g. "AV11-SUM(AW11:AY11)" or "AV11-AW11-AX11")
  const colLetter = XLSX.utils.encode_col(colIndex).toUpperCase();
  const maxFormulaScan = Math.min(matrix.length, dataStartRowIndex + 15);
  for (let r = dataStartRowIndex; r < maxFormulaScan; r++) {
    const cell = worksheet[XLSX.utils.encode_cell({ r, c: netTotalCol })];
    const formula = typeof cell?.f === 'string' ? cell.f.toUpperCase().replace(/\s+/g, '') : '';
    if (!formula) continue;
    // Direct subtraction like "-AW11"
    if (new RegExp(`-${colLetter}\\d+`).test(formula)) return 'deduction';
    if (new RegExp(`\\+${colLetter}\\d+`).test(formula)) return 'earning';
    // Range subtraction like "-SUM(AW11:AY11)"
    const sumSubMatch = formula.match(/-SUM\(([A-Z]+)\d+:([A-Z]+)\d+\)/);
    if (sumSubMatch) {
      const startC = XLSX.utils.decode_col(sumSubMatch[1]);
      const endC = XLSX.utils.decode_col(sumSubMatch[2]);
      if (colIndex >= startC && colIndex <= endC) return 'deduction';
    }
    const sumAddMatch = formula.match(/\+SUM\(([A-Z]+)\d+:([A-Z]+)\d+\)/);
    if (sumAddMatch) {
      const startC = XLSX.utils.decode_col(sumAddMatch[1]);
      const endC = XLSX.utils.decode_col(sumAddMatch[2]);
      if (colIndex >= startC && colIndex <= endC) return 'earning';
    }
  }

  // 2. Arithmetic verification across sample data rows (works even if formulas were paste-valued!)
  let subEvidence = 0;
  let addEvidence = 0;
  const maxCheck = Math.min(matrix.length, dataStartRowIndex + 60);
  for (let r = dataStartRowIndex; r < maxCheck; r++) {
    const row = matrix[r];
    if (!row) continue;
    const val = parseRawFloat(row[colIndex]);
    if (val <= 0) continue;
    const midNet = parseRawFloat(row[intermediateNetCol]);
    const finalNet = parseRawFloat(row[netTotalCol]);
    if (midNet <= 0 || finalNet <= 0) continue;

    const bandSum = postBandCols.reduce((s, c) => s + parseRawFloat(row[c]), 0);
    if (Math.abs(midNet - bandSum - finalNet) <= 10) {
      subEvidence += 2;
    } else if (Math.abs(midNet + bandSum - finalNet) <= 10) {
      addEvidence += 2;
    } else if (finalNet < midNet) {
      subEvidence += 1;
    } else if (finalNet > midNet) {
      addEvidence += 1;
    }
  }

  if (subEvidence > addEvidence) return 'deduction';
  if (addEvidence > subEvidence) return 'earning';

  // 3. Header keyword fallback when column is all zeros in this period
  if (
    normLatin.includes('thr') ||
    normLatin.includes('bonus') ||
    normLatin.includes('insentif') ||
    normLatin.includes('tambahan') ||
    normLatin.includes('tunjangan') ||
    normLatin.includes('reward')
  ) {
    return 'earning';
  }
  return 'deduction';
}

function classifyPostSubtotalColumn(
  col: HeaderColumnInfo,
  direction: 'earning' | 'deduction'
): MonetaryColumnSpec {
  const k = col.normLatin;
  const ar = col.normArabic;

  if (direction === 'deduction') {
    if (
      k.includes('cashbon') ||
      k.includes('casbon') ||
      k.includes('kasbon') ||
      k.includes('pinjaman') ||
      k.includes('utang') ||
      k.includes('hutang') ||
      k.includes('cicilan') ||
      k.includes('angsuran') ||
      k.includes('koperasi') ||
      ar.includes('سلفه') ||
      ar.includes('قرض')
    ) {
      return {
        colIndex: col.colIndex,
        code: 'DEDUCT_CASHBON',
        label: 'Potongan Cashbon / Kasbon',
        category: 'deduction_loan',
        direction: 'deduction',
      };
    }

    if (
      k.includes('tranportasi') ||
      k.includes('transportasi') ||
      k.includes('transport') ||
      k.includes('bensin') ||
      k.includes('kendaraan') ||
      ar.includes('مواصلات')
    ) {
      return {
        colIndex: col.colIndex,
        code: 'DEDUCT_TRANSPORT',
        label: 'Potongan Transportasi',
        category: 'deduction_other',
        direction: 'deduction',
      };
    }

    if (
      k.includes('donasi') ||
      k.includes('infaq') ||
      k.includes('infak') ||
      k.includes('sedekah') ||
      k.includes('zakat') ||
      k.includes('sosial') ||
      k.includes('taawun') ||
      k.includes('duka') ||
      ar.includes('تبرع')
    ) {
      return {
        colIndex: col.colIndex,
        code: 'DEDUCT_DONATION',
        label: 'Potongan Donasi / Sosial',
        category: 'deduction_social',
        direction: 'deduction',
      };
    }

    if (k.includes('bpjs')) {
      return {
        colIndex: col.colIndex,
        code: 'DEDUCT_BPJS',
        label: 'Potongan BPJS',
        category: 'deduction_bpjs',
        direction: 'deduction',
      };
    }

    if (k.includes('pajak') || k.includes('pph')) {
      return {
        colIndex: col.colIndex,
        code: 'DEDUCT_TAX',
        label: 'Potongan Pajak',
        category: 'deduction_tax',
        direction: 'deduction',
      };
    }

    return {
      colIndex: col.colIndex,
      code: `DEDUCT_POST_${col.colIndex}`,
      label: formatCleanHeaderLabel('Potongan', col.rawPrimary),
      category: 'deduction_other',
      direction: 'deduction',
    };
  }

  return {
    colIndex: col.colIndex,
    code: `BONUS_POST_${col.colIndex}`,
    label: formatCleanHeaderLabel('Tambahan', col.rawPrimary),
    category: 'bonus_performance',
    direction: 'earning',
  };
}

function detectBranchHint(sheetName: string): 'ikhwan' | 'akhwat' | null {
  const s = sheetName.toLowerCase();
  const ar = normalizeArabicText(sheetName);
  if (/akhwat|putri|perempuan|akh\b/.test(s) || ar.includes('اخوات') || ar.includes('نساء')) {
    return 'akhwat';
  }
  if (/ikhwan|putra|laki|ikh\b/.test(s) || ar.includes('اخوان') || ar.includes('رجال')) {
    return 'ikhwan';
  }
  return null;
}

function inferBranchHintFromInstitutionId(institutionId?: string): 'ikhwan' | 'akhwat' | null {
  if (!institutionId) return null;
  if (institutionId === '22222222-2222-2222-2222-222222222222') return 'akhwat';
  if (institutionId === '11111111-1111-1111-1111-111111111111') return 'ikhwan';
  const low = institutionId.toLowerCase();
  if (low.includes('akhwat') || low.includes('akh')) return 'akhwat';
  if (low.includes('ikhwan') || low.includes('ikh')) return 'ikhwan';
  return null;
}

function normalizeLatinHeader(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function scoreHeaderRowCandidate(row: unknown[]): { score: number; hasArabicPayrollSignal: boolean } {
  let score = 0;
  let hasArabicPayrollSignal = false;
  let nonEmptyStrings = 0;

  for (const cell of row) {
    if (cell === null || cell === undefined || cell === '') continue;
    const raw = String(cell).trim();
    if (!raw || /^\d+(\.\d+)?$/.test(raw)) continue;
    nonEmptyStrings += 1;

    const ar = normalizeArabicText(raw);
    const lat = normalizeLatinHeader(raw);

    // Arabic payroll signals
    if (ar.includes('اسماء الموظفين') || ar.includes('اسم الموظف') || ar.includes('الموظفين والمدرسين')) {
      score += 5;
      hasArabicPayrollSignal = true;
    } else if (ar === 'الاسم' || ar.includes('الاسم الكامل')) {
      score += 4;
      hasArabicPayrollSignal = true;
    } else if (ar === 'الاساسي' || ar.includes('الراتب الاساسي')) {
      score += 4;
      hasArabicPayrollSignal = true;
    } else if (
      ar.includes('كشف الحضور') ||
      ar.includes('مجموع الخصومات') ||
      ar.includes('تحفيز الموظفين') ||
      ar.includes('الساعه الاضافيه') ||
      ar.includes('الخصم الحضور') ||
      ar.includes('الخصم التدريس') ||
      ar.includes('بدل التدريس') ||
      ar.includes('المواصلات') ||
      ar.includes('الصحه') ||
      ar.includes('الاسره') ||
      ar.includes('العلاوه') ||
      ar.includes('الاقسام') ||
      ar.includes('الاضافي')
    ) {
      score += 2;
      hasArabicPayrollSignal = true;
    } else if (ar === 'تدريس' || ar === 'المجموع' || ar === 'مجموع') {
      score += 1;
      hasArabicPayrollSignal = true;
    }

    // Indonesian / English payroll signals
    if (lat.includes('namapegawai') || lat.includes('namalengkap') || lat === 'nama' || lat.includes('employeename')) {
      score += 4;
    } else if (lat.includes('nip') || lat.includes('kodepegawai') || lat.includes('employeecode')) {
      score += 3;
    } else if (lat.includes('gajipokok') || lat.includes('basicsalary') || lat === 'gaji') {
      score += 4;
    } else if (
      lat.includes('tunjangan') ||
      lat.includes('potongan') ||
      lat.includes('honor') ||
      lat.includes('bpjs') ||
      lat.includes('pajak') ||
      lat.includes('pph') ||
      lat.includes('bonus') ||
      lat.includes('insentif') ||
      lat.includes('lembur') ||
      lat.includes('takehomepay') ||
      lat.includes('gajibersih')
    ) {
      score += 2;
    }
  }

  // Penalize single-cell banner rows (like a merged title row containing the word "رواتب" or "gaji")
  if (nonEmptyStrings <= 1) {
    score = Math.min(score, 2);
  }

  return { score, hasArabicPayrollSignal };
}

function isColumnMostlyNumeric(
  matrix: unknown[][],
  startRow: number,
  colIndex: number
): boolean {
  let numCount = 0;
  let textCount = 0;
  const maxCheck = Math.min(matrix.length, startRow + 40);

  for (let r = startRow; r < maxCheck; r++) {
    const val = matrix[r]?.[colIndex];
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'number' && !isNaN(val)) {
      numCount += 1;
      continue;
    }
    const str = convertEasternArabicDigits(String(val)).trim();
    if (!str || str === '-' || str === '—') continue;
    if (/^(rp\.?|idr)?\s*-?\d[\d.,\s]*[,-]?$/i.test(str)) {
      numCount += 1;
    } else {
      textCount += 1;
    }
  }

  if (numCount === 0 && textCount === 0) return false;
  return numCount >= textCount;
}

function getColumnMaxNumericValue(
  matrix: unknown[][],
  startRow: number,
  colIndex: number
): number {
  let maxVal = 0;
  const maxCheck = Math.min(matrix.length, startRow + 40);
  for (let r = startRow; r < maxCheck; r++) {
    const val = parseRawFloat(matrix[r]?.[colIndex]);
    if (val > maxVal) maxVal = val;
  }
  return maxVal;
}

function extractExtraSlotNumber(normAr: string): number | null {
  const match = normAr.match(/الاضافي\s*(\d+)/);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num >= 1 && num <= 10 ? num : null;
}

function isSummaryOrDividerName(rawName: string): boolean {
  const trimmed = rawName.trim();
  if (!trimmed) return false;
  const ar = normalizeArabicText(trimmed);
  const lat = normalizeLatinHeader(trimmed);

  const summaryArabicExact = new Set([
    'المجموع',
    'مجموع',
    'الاجمالي',
    'اجمالي',
    'الجمله',
    'جمله',
    'المجموع الكلي',
    'الاجمالي الكلي',
  ]);
  if (summaryArabicExact.has(ar)) return true;
  if (
    ar.startsWith('رواتب موظفي') ||
    ar.startsWith('سلم الرواتب') ||
    ar.startsWith('بسم الله')
  ) {
    return true;
  }

  const summaryLatinExact = new Set([
    'total',
    'grandtotal',
    'subtotal',
    'jumlah',
    'jumlahkeseluruhan',
    'totalkeseluruhan',
    'totalgaji',
    'jumlahgaji',
    'rekapitulasi',
  ]);
  if (summaryLatinExact.has(lat)) return true;

  return false;
}

function isRowAllEmpty(row: unknown[] | undefined): boolean {
  if (!row || row.length === 0) return true;
  for (const cell of row) {
    if (cell !== undefined && cell !== null && String(cell).trim() !== '') {
      return false;
    }
  }
  return true;
}

function analyzeWorksheetLayout(
  sheetName: string,
  worksheet: XLSX.WorkSheet
): AnalyzedSheetLayout {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: true,
    defval: '',
  });
  const branchHint = detectBranchHint(sheetName);

  const emptyLayout: AnalyzedSheetLayout = {
    sheetName,
    detectedFormat: 'unknown',
    headerRowIndex: -1,
    dataStartRowIndex: 0,
    isReadable: false,
    branchHint,
    matrix,
    columns: [],
    seqCol: -1,
    codeCol: -1,
    nameCol: -1,
    latinNameCol: -1,
    deptCol: -1,
    notesCol: -1,
    basicCol: -1,
    grossSubtotalCol: -1,
    totalDeductionsCol: -1,
    intermediateNetCol: -1,
    netTotalCol: -1,
    extraDutyLabelCols: new Map(),
    monetaryCols: [],
    standardFieldCols: new Map(),
  };

  if (matrix.length === 0) return emptyLayout;

  // 1. Scan top rows to locate the primary header row
  const scanLimit = Math.min(matrix.length, MAX_HEADER_SCAN_ROWS);
  let bestRowIdx = -1;
  let bestScore = 0;
  let bestHasArabic = false;

  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r];
    if (isRowAllEmpty(row)) continue;
    const { score, hasArabicPayrollSignal } = scoreHeaderRowCandidate(row);
    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
      bestHasArabic = hasArabicPayrollSignal;
    }
  }

  if (bestRowIdx < 0 || bestScore < 4) {
    return emptyLayout;
  }

  // 2. Detect title text from rows above headerRowIndex
  let detectedTitle: string | undefined;
  for (let r = 0; r < bestRowIdx; r++) {
    const row = matrix[r];
    if (!row) continue;
    for (const cell of row) {
      const text = String(cell ?? '').trim();
      if (!text || text.length < 6) continue;
      const ar = normalizeArabicText(text);
      const low = text.toLowerCase();
      if (
        ar.includes('سلم الرواتب') ||
        ar.includes('كشف الرواتب') ||
        ar.includes('رواتب') ||
        low.includes('payroll') ||
        low.includes('daftar gaji') ||
        low.includes('rekap gaji')
      ) {
        detectedTitle = text;
        break;
      }
    }
    if (detectedTitle) break;
  }

  // 3. Inspect merged cells on headerRowIndex to map horizontal parent groups (e.g. كشف الحضور)
  const merges = (worksheet['!merges'] || []) as XLSX.Range[];
  const parentGroupByCol = new Map<number, string>();
  let hasHorizontalHeaderMerge = false;
  let hasVerticalHeaderMerge = false;

  for (const m of merges) {
    if (m.s.r === bestRowIdx && m.e.c > m.s.c) {
      hasHorizontalHeaderMerge = true;
      const groupTitle = String(matrix[m.s.r]?.[m.s.c] ?? '').trim();
      if (groupTitle) {
        for (let c = m.s.c; c <= m.e.c; c++) {
          parentGroupByCol.set(c, groupTitle);
        }
      }
    }
    if (m.s.r === bestRowIdx && m.e.r === bestRowIdx + 1) {
      hasVerticalHeaderMerge = true;
    }
  }

  // 4. Determine whether row (bestRowIdx + 1) is a sub-header row
  const nextRow = matrix[bestRowIdx + 1];
  let hasSubHeaderRow = false;
  if (nextRow && !isRowAllEmpty(nextRow) && (hasHorizontalHeaderMerge || hasVerticalHeaderMerge)) {
    // Confirm nextRow is NOT already an employee row (seq number in col 0 or name in col 1)
    let subTextUnderGroup = 0;
    for (const [colIdx] of parentGroupByCol.entries()) {
      const subCell = String(nextRow[colIdx] ?? '').trim();
      if (subCell && !/^\d+(\.\d+)?$/.test(subCell)) {
        subTextUnderGroup += 1;
      }
    }
    const firstNonEmpty = nextRow.find((c) => String(c ?? '').trim() !== '');
    const firstIsSeqOne = String(firstNonEmpty ?? '').trim() === '1';
    if (subTextUnderGroup >= 2 && !firstIsSeqOne) {
      hasSubHeaderRow = true;
    }
  }

  const dataStartRowIndex = hasSubHeaderRow ? bestRowIdx + 2 : bestRowIdx + 1;
  const headerRow = matrix[bestRowIdx] || [];
  const subHeaderRow = hasSubHeaderRow ? matrix[bestRowIdx + 1] || [] : [];
  const colCount = Math.max(headerRow.length, subHeaderRow.length);

  const columns: HeaderColumnInfo[] = [];
  for (let c = 0; c < colCount; c++) {
    const rawPrimary = String(headerRow[c] ?? '').trim();
    const rawSub = String(subHeaderRow[c] ?? '').trim();
    const rawParentGroup = parentGroupByCol.get(c) || '';
    const normArabic = normalizeArabicText(rawPrimary);
    const normSubArabic = normalizeArabicText(rawSub);
    const normParentArabic = normalizeArabicText(rawParentGroup);
    const normLatin = normalizeLatinHeader(rawPrimary);
    const normSubLatin = normalizeLatinHeader(rawSub);

    const isUnderAttendanceGroup =
      normParentArabic.includes('كشف الحضور') ||
      normParentArabic.includes('الحضور') ||
      normalizeLatinHeader(rawParentGroup).includes('absensi') ||
      normalizeLatinHeader(rawParentGroup).includes('attendance');

    columns.push({
      colIndex: c,
      rawPrimary,
      rawSub,
      rawParentGroup,
      normArabic,
      normSubArabic,
      normParentArabic,
      normLatin,
      normSubLatin,
      isUnderAttendanceGroup,
    });
  }

  // 5. Identify structural & monetary columns
  let seqCol = -1;
  let codeCol = -1;
  let nameCol = -1;
  let latinNameCol = -1;
  let deptCol = -1;
  let notesCol = -1;
  let basicCol = -1;
  let grossSubtotalCol = -1;
  let totalDeductionsCol = -1;
  let arabicNetCol = -1;
  let finalLatinTotalCol = -1;

  // First pass: identify key anchor columns (seq, code, name, dept, basic, subtotals, totals)
  for (const col of columns) {
    const { colIndex, normArabic: ar, normSubArabic: subAr, normLatin: lat } = col;

    if (seqCol < 0 && (ar === 'م' || ar === 'ت' || lat === 'no' || lat === 'nomor')) {
      seqCol = colIndex;
      continue;
    }

    if (
      codeCol < 0 &&
      (lat.includes('nip') ||
        lat.includes('kodepegawai') ||
        lat === 'kode' ||
        lat.includes('employeecode') ||
        ar.includes('رقم الموظف') ||
        ar.includes('الرقم الوظيفي'))
    ) {
      codeCol = colIndex;
      continue;
    }

    if (
      nameCol < 0 &&
      (ar.includes('اسماء الموظفين') ||
        ar.includes('اسم الموظف') ||
        ar.includes('الموظفين والمدرسين') ||
        ar === 'الاسم' ||
        ar.includes('الاسم الكامل') ||
        lat.includes('namapegawai') ||
        lat.includes('namalengkap') ||
        lat === 'nama' ||
        lat.includes('employeename'))
    ) {
      nameCol = colIndex;
      continue;
    }

    if (
      nameCol >= 0 &&
      latinNameCol < 0 &&
      colIndex !== nameCol &&
      (lat === 'nama' ||
        lat.includes('namalengkap') ||
        lat.includes('namapegawai') ||
        lat.includes('namalatin') ||
        lat === 'latin' ||
        lat.includes('employeename'))
    ) {
      latinNameCol = colIndex;
      continue;
    }

    if (
      deptCol < 0 &&
      (ar.includes('اسماء الاقسام') ||
        ar === 'القسم' ||
        lat === 'divisi' ||
        lat === 'departemen' ||
        lat === 'unit' ||
        lat === 'bagian')
    ) {
      deptCol = colIndex;
      continue;
    }

    if (
      notesCol < 0 &&
      (lat.includes('catatan') || lat.includes('keterangan') || ar.includes('ملاحظ'))
    ) {
      notesCol = colIndex;
      continue;
    }

    if (
      basicCol < 0 &&
      (ar === 'الاساسي' ||
        ar.includes('الراتب الاساسي') ||
        lat.includes('gajipokok') ||
        lat.includes('basicsalary') ||
        lat === 'gaji')
    ) {
      basicCol = colIndex;
      continue;
    }

    if (ar.includes('المجموع الاول')) {
      grossSubtotalCol = colIndex;
      continue;
    }

    if (
      ar.includes('مجموع الخصومات') ||
      ar.includes('اجمالي الخصومات') ||
      lat.includes('totalpotongan') ||
      lat.includes('totaldeduction')
    ) {
      totalDeductionsCol = colIndex;
      continue;
    }

    if (
      (ar === 'المجموع' && !subAr.includes('الاساسي')) ||
      ar.includes('صافي الراتب') ||
      ar === 'الصافي'
    ) {
      arabicNetCol = colIndex;
      continue;
    }

    if (
      lat === 'total' ||
      lat === 'totalakhir' ||
      lat === 'totalgaji' ||
      lat === 'totalditerima' ||
      lat.includes('gajibersih') ||
      lat.includes('takehomepay') ||
      lat === 'net' ||
      lat === 'netpay' ||
      ar.includes('المجموع النهائي')
    ) {
      finalLatinTotalCol = colIndex;
    }
  }

  let intermediateNetCol = -1;
  let netTotalCol = -1;
  if (arabicNetCol >= 0 && finalLatinTotalCol > arabicNetCol) {
    intermediateNetCol = arabicNetCol;
    netTotalCol = finalLatinTotalCol;
  } else if (finalLatinTotalCol >= 0) {
    netTotalCol = finalLatinTotalCol;
  } else {
    netTotalCol = arabicNetCol;
  }

  // Detect unlabeled adjacent Latin full-name column right next to Arabic name column (e.g. Safar 1448 H Col B=Arabic, Col C=Latin)
  if (latinNameCol < 0 && bestHasArabic && nameCol >= 0) {
    const candidateCol = nameCol + 1;
    if (
      candidateCol < colCount &&
      candidateCol !== deptCol &&
      candidateCol !== codeCol &&
      candidateCol !== seqCol &&
      columns[candidateCol].rawPrimary === '' &&
      columns[candidateCol].rawSub === ''
    ) {
      let nonEmptyChecked = 0;
      let latinNameRows = 0;
      const maxProbe = Math.min(matrix.length, dataStartRowIndex + 30);
      for (let r = dataStartRowIndex; r < maxProbe; r++) {
        const cellVal = matrix[r]?.[candidateCol];
        if (cellVal === undefined || cellVal === null || String(cellVal).trim() === '') continue;
        nonEmptyChecked += 1;
        const text = String(cellVal).trim();
        if (/[a-zA-Z]{2,}/.test(text) && !containsArabicScript(text)) {
          latinNameRows += 1;
        }
      }
      if (nonEmptyChecked > 0 && latinNameRows / nonEmptyChecked >= 0.6) {
        latinNameCol = candidateCol;
      }
    }
  }

  // Must at least have a name column or code column to be readable
  if (nameCol < 0 && codeCol < 0) {
    return emptyLayout;
  }

  const extraDutyLabelCols = new Map<number, number>();
  const monetaryCols: MonetaryColumnSpec[] = [];
  const standardFieldCols = new Map<number, StandardPayrollFieldKey>();

  if (bestHasArabic) {
    // Disambiguate duplicate `بدل التدريس` / `بدل المواصلات` even if merged cells were unmerged
    const badalTeachCols = columns.filter(
      (c) =>
        c.normArabic.includes('بدل التدريس') ||
        c.normSubArabic.includes('بدل التدريس')
    );
    const badalTransCols = columns.filter(
      (c) =>
        c.normArabic.includes('بدل المواصلات') ||
        c.normSubArabic.includes('بدل المواصلات')
    );

    const resolveMonetaryBadalCol = (candidates: HeaderColumnInfo[]): number => {
      if (candidates.length === 0) return -1;
      const nonAttendance = candidates.filter((c) => !c.isUnderAttendanceGroup);
      if (nonAttendance.length === 1) return nonAttendance[0].colIndex;
      // Pick the rightmost column or the one after grossSubtotalCol with rupiah-scale numbers
      const afterSubtotal = candidates.filter(
        (c) => grossSubtotalCol >= 0 && c.colIndex > grossSubtotalCol
      );
      if (afterSubtotal.length > 0) return afterSubtotal[afterSubtotal.length - 1].colIndex;
      if (candidates.length > 1) {
        const sortedByScale = [...candidates].sort(
          (a, b) =>
            getColumnMaxNumericValue(matrix, dataStartRowIndex, b.colIndex) -
            getColumnMaxNumericValue(matrix, dataStartRowIndex, a.colIndex)
        );
        return sortedByScale[0].colIndex;
      }
      // Single column without attendance parent: monetary if values look like rupiah (>= 1000) or all 0
      const only = candidates[0];
      const maxVal = getColumnMaxNumericValue(matrix, dataStartRowIndex, only.colIndex);
      return maxVal === 0 || maxVal >= 1000 ? only.colIndex : -1;
    };

    const monetaryBadalTeachCol = resolveMonetaryBadalCol(badalTeachCols);
    const monetaryBadalTransCol = resolveMonetaryBadalCol(badalTransCols);

    // Collect duplicate `الإضافي N` columns to separate text labels vs rupiah amounts
    const extraColsBySlot = new Map<number, HeaderColumnInfo[]>();
    for (const col of columns) {
      const slot = extractExtraSlotNumber(col.normArabic);
      if (slot !== null) {
        const list = extraColsBySlot.get(slot) || [];
        list.push(col);
        extraColsBySlot.set(slot, list);
      }
    }

    const monetaryExtraColSet = new Map<number, number>(); // colIndex -> slot
    for (const [slot, list] of extraColsBySlot.entries()) {
      if (list.length >= 2) {
        // First one (before basicCol) is the text duty description; later one (after basicCol) is rupiah amount
        const textCandidate = list.find((c) => basicCol < 0 || c.colIndex < basicCol) || list[0];
        const moneyCandidate =
          [...list].reverse().find((c) => c.colIndex !== textCandidate.colIndex) || list[list.length - 1];
        extraDutyLabelCols.set(slot, textCandidate.colIndex);
        monetaryExtraColSet.set(moneyCandidate.colIndex, slot);
      } else if (list.length === 1) {
        const only = list[0];
        const afterBasic = basicCol >= 0 && only.colIndex > basicCol;
        if (afterBasic || isColumnMostlyNumeric(matrix, dataStartRowIndex, only.colIndex)) {
          monetaryExtraColSet.set(only.colIndex, slot);
        } else {
          extraDutyLabelCols.set(slot, only.colIndex);
        }
      }
    }

    // Pre-identify post-subtotal band columns (e.g. CASHBON, TRANPORTASI, DONASI between المجموع and TOTAL)
    const postSubtotalBandCols =
      intermediateNetCol >= 0 && netTotalCol > intermediateNetCol
        ? columns
            .filter(
              (c) =>
                c.colIndex > intermediateNetCol &&
                c.colIndex < netTotalCol &&
                c.colIndex !== notesCol &&
                (c.rawPrimary !== '' || isColumnMostlyNumeric(matrix, dataStartRowIndex, c.colIndex))
            )
            .map((c) => c.colIndex)
        : [];
    const postSubtotalBandSet = new Set(postSubtotalBandCols);

    // Second pass: map every Arabic monetary earning & deduction column cleanly
    for (const col of columns) {
      const { colIndex, normArabic: ar, normSubArabic: subAr, normLatin: lat } = col;

      // Skip non-monetary anchor/metadata/subtotal/attendance columns
      if (
        colIndex === seqCol ||
        colIndex === codeCol ||
        colIndex === nameCol ||
        colIndex === latinNameCol ||
        colIndex === deptCol ||
        colIndex === notesCol ||
        colIndex === grossSubtotalCol ||
        colIndex === totalDeductionsCol ||
        colIndex === intermediateNetCol ||
        colIndex === netTotalCol ||
        col.isUnderAttendanceGroup
      ) {
        continue;
      }

      // Handle post-subtotal adjustment columns (e.g. CASHBON, TRANPORTASI, DONASI between المجموع and TOTAL)
      if (postSubtotalBandSet.has(colIndex)) {
        const direction = inferPostSubtotalColumnDirection(
          matrix,
          worksheet,
          dataStartRowIndex,
          colIndex,
          intermediateNetCol,
          netTotalCol,
          postSubtotalBandCols,
          lat
        );
        monetaryCols.push(classifyPostSubtotalColumn(col, direction));
        continue;
      }

      // Also catch explicit Indonesian/English deduction columns appended after المجموع when no TOTAL column follows
      if (
        intermediateNetCol < 0 &&
        netTotalCol >= 0 &&
        colIndex > netTotalCol &&
        (lat.includes('cashbon') ||
          lat.includes('casbon') ||
          lat.includes('kasbon') ||
          lat.includes('donasi') ||
          lat.includes('infaq') ||
          lat.includes('koperasi') ||
          lat.includes('pinjaman') ||
          lat.includes('bpjs') ||
          lat.includes('potongan'))
      ) {
        monetaryCols.push(classifyPostSubtotalColumn(col, 'deduction'));
        continue;
      }

      // Explicitly ignore known non-monetary metadata & intermediate subtotal columns
      if (
        ar.includes('لحصه واحده') ||
        ar.includes('حصه التدريس') ||
        ar.includes('عدد الحصص') ||
        ar === 'الدرجه' ||
        ar.includes('سنه الالتحاق') ||
        ar.includes('تاريخ الالتحاق') ||
        ar.includes('ولد') ||
        ar.includes('زوجه') ||
        ar === 'الدوام' ||
        ar === 'النسبه' ||
        ar.includes('تاخر التقرير') ||
        ar.includes('كشف الحضور') ||
        (ar === 'مجموع' && (subAr.includes('الاساسي') || subAr.includes('الاضافي'))) ||
        ar === 'مجموع' ||
        ar === 'المجموع'
      ) {
        continue;
      }

      // Check extra-duty monetary columns first
      if (monetaryExtraColSet.has(colIndex)) {
        const slot = monetaryExtraColSet.get(colIndex)!;
        monetaryCols.push({
          colIndex,
          code: `ALLOW_EXTRA_${slot}`,
          label: `Tunjangan Tugas Tambahan ${slot}`,
          category: 'allowance_structural',
          direction: 'earning',
          extraSlot: slot,
        });
        continue;
      }

      // Skip extra-duty text label columns
      if (Array.from(extraDutyLabelCols.values()).includes(colIndex)) {
        continue;
      }

      // Check monetary Badal columns
      if (colIndex === monetaryBadalTeachCol) {
        monetaryCols.push({
          colIndex,
          code: 'HONOR_BADAL_TEACH',
          label: 'Badal / Pengganti Mengajar',
          category: 'honor_teaching',
          direction: 'earning',
        });
        continue;
      }
      if (colIndex === monetaryBadalTransCol) {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_BADAL_TRANS',
          label: 'Badal / Pengganti Transportasi',
          category: 'allowance_attendance',
          direction: 'earning',
        });
        continue;
      }
      // Skip non-monetary duplicate Badal columns (counts)
      if (ar.includes('بدل التدريس') || ar.includes('بدل المواصلات')) {
        continue;
      }

      // Deductions MUST be checked before earning keywords like تدريس
      if (ar.includes('الخصم الحضور') || ar.includes('خصم الحضور') || ar.includes('خصم الغياب')) {
        monetaryCols.push({
          colIndex,
          code: 'DEDUCT_ATTENDANCE',
          label: 'Potongan Kehadiran',
          category: 'deduction_absence',
          direction: 'deduction',
        });
        continue;
      }
      if (ar.includes('الخصم التدريس') || ar.includes('خصم التدريس')) {
        monetaryCols.push({
          colIndex,
          code: 'DEDUCT_TEACHING',
          label: 'Potongan Mengajar',
          category: 'deduction_absence',
          direction: 'deduction',
        });
        continue;
      }
      if (ar.includes('الخصم التحفيظ') || ar.includes('خصم التحفيظ')) {
        monetaryCols.push({
          colIndex,
          code: 'DEDUCT_TAHFIDZ',
          label: 'Potongan Tahfidz',
          category: 'deduction_absence',
          direction: 'deduction',
        });
        continue;
      }
      if (ar.includes('سلفه') || ar.includes('قرض')) {
        monetaryCols.push({
          colIndex,
          code: 'DEDUCT_LOAN',
          label: 'Potongan Pinjaman / Kasbon',
          category: 'deduction_loan',
          direction: 'deduction',
        });
        continue;
      }
      if (ar.includes('ضريبه')) {
        monetaryCols.push({
          colIndex,
          code: 'DEDUCT_TAX',
          label: 'Potongan Pajak',
          category: 'deduction_tax',
          direction: 'deduction',
        });
        continue;
      }
      if (ar.includes('خصم')) {
        monetaryCols.push({
          colIndex,
          code: `DEDUCT_OTHER_${colIndex}`,
          label: 'Potongan Lainnya',
          category: 'deduction_other',
          direction: 'deduction',
        });
        continue;
      }

      // Earnings
      if (colIndex === basicCol) {
        monetaryCols.push({
          colIndex,
          code: 'BASIC_SALARY',
          label: 'Gaji Pokok',
          category: 'basic_salary',
          direction: 'earning',
        });
      } else if (ar === 'تدريس' || ar === 'التدريس') {
        monetaryCols.push({
          colIndex,
          code: 'HONOR_TEACHING',
          label: 'Honor Mengajar',
          category: 'honor_teaching',
          direction: 'earning',
        });
      } else if (ar === 'الاقسام' || ar === 'اقسام') {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_STRUCTURAL',
          label: 'Tunjangan Bagian / Divisi',
          category: 'allowance_structural',
          direction: 'earning',
        });
      } else if (ar.includes('الساعه الاضافيه') || ar.includes('الساعات الاضافيه') || ar.includes('ساعات اضافيه')) {
        monetaryCols.push({
          colIndex,
          code: 'HONOR_OVERTIME',
          label: 'Honor Jam Tambahan / Lembur',
          category: 'honor_teaching',
          direction: 'earning',
        });
      } else if (ar === 'الصحه' || ar.includes('صحه') || ar.includes('طبي')) {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_HEALTH',
          label: 'Tunjangan Kesehatan',
          category: 'allowance_family',
          direction: 'earning',
        });
      } else if (ar === 'المواصلات' || ar.includes('مواصلات') || ar.includes('نقل')) {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_TRANSPORT',
          label: 'Tunjangan Transportasi',
          category: 'allowance_attendance',
          direction: 'earning',
        });
      } else if (ar === 'الاسره' || ar.includes('اسره') || ar.includes('عائله')) {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_FAMILY',
          label: 'Tunjangan Keluarga',
          category: 'allowance_family',
          direction: 'earning',
        });
      } else if (ar === 'العلاوه' || ar.includes('علاوه')) {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_SENIORITY',
          label: 'Tunjangan Masa Kerja (Alawah)',
          category: 'bonus_performance',
          direction: 'earning',
        });
      } else if (ar.includes('تحفيز') || ar.includes('حافز') || ar.includes('مكافا')) {
        monetaryCols.push({
          colIndex,
          code: 'BONUS_MOTIVATION',
          label: 'Insentif / Motivasi Pegawai',
          category: 'bonus_performance',
          direction: 'earning',
        });
      }
    }
  } else {
    // Indonesian / English standard & custom spreadsheet mapping
    for (const col of columns) {
      const { colIndex, normLatin: k } = col;
      if (!k) continue;
      if (colIndex === seqCol || colIndex === deptCol || colIndex === grossSubtotalCol || colIndex === totalDeductionsCol || colIndex === netTotalCol) {
        continue;
      }

      if (k.includes('nip') || k.includes('kode')) {
        standardFieldCols.set(colIndex, 'nip');
      } else if (k.includes('nama') || k.includes('employeename')) {
        standardFieldCols.set(colIndex, 'nama_pegawai');
      } else if (k.includes('gajipokok') || k === 'gaji' || k.includes('basicsalary')) {
        standardFieldCols.set(colIndex, 'gaji_pokok');
      } else if (k.includes('jabatan') || k.includes('struktural')) {
        standardFieldCols.set(colIndex, 'tunjangan_jabatan');
      } else if (k.includes('kehadiran') && !k.includes('potongan')) {
        standardFieldCols.set(colIndex, 'tunjangan_kehadiran');
      } else if (k.includes('keluarga') || k.includes('istri')) {
        standardFieldCols.set(colIndex, 'tunjangan_keluarga');
      } else if (k.includes('lembur') || k.includes('overtime')) {
        monetaryCols.push({
          colIndex,
          code: 'HONOR_OVERTIME',
          label: col.rawPrimary || 'Honor Lembur',
          category: 'honor_teaching',
          direction: 'earning',
        });
      } else if (k.includes('mengajar') || k.includes('honor')) {
        standardFieldCols.set(colIndex, 'honor_mengajar');
      } else if (k.includes('bonus') || k.includes('insentif')) {
        standardFieldCols.set(colIndex, 'bonus');
      } else if (k.includes('bpjs')) {
        standardFieldCols.set(colIndex, 'potongan_bpjs');
      } else if (k.includes('pajak') || k.includes('pph')) {
        standardFieldCols.set(colIndex, 'potongan_pajak');
      } else if (k.includes('sosial') || k.includes('iuran')) {
        standardFieldCols.set(colIndex, 'potongan_sosial');
      } else if (k.includes('pinjaman') || k.includes('kasbon')) {
        standardFieldCols.set(colIndex, 'potongan_pinjaman');
      } else if (
        k.includes('potonganabsen') ||
        (k.includes('potongan') && (k.includes('kehadiran') || k.includes('telat') || k.includes('alfa')))
      ) {
        standardFieldCols.set(colIndex, 'potongan_absen');
      } else if (k.includes('potonganlain')) {
        standardFieldCols.set(colIndex, 'potongan_lainnya');
      } else if (k.includes('catatan') || k.includes('keterangan')) {
        standardFieldCols.set(colIndex, 'catatan');
      } else if (k.includes('transport') || k.includes('makan')) {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_TRANSPORT',
          label: col.rawPrimary || 'Tunjangan Transportasi',
          category: 'allowance_attendance',
          direction: 'earning',
        });
      } else if (k.includes('kesehatan')) {
        monetaryCols.push({
          colIndex,
          code: 'ALLOW_HEALTH',
          label: col.rawPrimary || 'Tunjangan Kesehatan',
          category: 'allowance_family',
          direction: 'earning',
        });
      }
    }
  }

  const detectedFormat: PayrollSheetFormat = bestHasArabic
    ? 'arabic_sullam'
    : monetaryCols.length > 0
      ? 'custom_table'
      : 'standard_template';

  const isReadable =
    (nameCol >= 0 || codeCol >= 0) &&
    (monetaryCols.length > 0 || standardFieldCols.size >= 2);

  return {
    sheetName,
    detectedFormat,
    detectedTitle,
    headerRowIndex: bestRowIdx,
    dataStartRowIndex,
    isReadable,
    branchHint,
    matrix,
    columns,
    seqCol,
    codeCol,
    nameCol,
    latinNameCol,
    deptCol,
    notesCol,
    basicCol,
    grossSubtotalCol,
    totalDeductionsCol,
    intermediateNetCol,
    netTotalCol,
    extraDutyLabelCols,
    monetaryCols,
    standardFieldCols,
  };
}

function extractRowsFromAnalyzedSheet(layout: AnalyzedSheetLayout): {
  rows: RawPayrollSpreadsheetRow[];
  skippedBlankOrSummaryRows: number;
} {
  if (!layout.isReadable) {
    return { rows: [], skippedBlankOrSummaryRows: 0 };
  }

  const rows: RawPayrollSpreadsheetRow[] = [];
  let skippedBlankOrSummaryRows = 0;

  for (let r = layout.dataStartRowIndex; r < layout.matrix.length; r++) {
    const rawRow = layout.matrix[r];
    if (isRowAllEmpty(rawRow)) {
      skippedBlankOrSummaryRows += 1;
      continue;
    }

    const rawPrimaryName = layout.nameCol >= 0 ? String(rawRow[layout.nameCol] ?? '').trim() : '';
    const rawLatinName =
      layout.latinNameCol >= 0 ? String(rawRow[layout.latinNameCol] ?? '').trim() : '';
    // Prefer Latin full name when sheet provides dual Arabic + Latin name columns (e.g. Safar 1448 H)
    const nameVal = rawLatinName || rawPrimaryName;
    const arabicNameVal =
      rawLatinName && rawPrimaryName && containsArabicScript(rawPrimaryName)
        ? rawPrimaryName
        : undefined;
    const codeVal = layout.codeCol >= 0 ? String(rawRow[layout.codeCol] ?? '').trim() : '';
    const seqVal = layout.seqCol >= 0 ? convertEasternArabicDigits(String(rawRow[layout.seqCol] ?? '')).trim() : '';
    const hasNumericSeq = /^\d+$/.test(seqVal) && parseInt(seqVal, 10) > 0;

    // Skip summary/total rows (blank name & code, or explicit total/section label)
    if (!nameVal && !codeVal) {
      skippedBlankOrSummaryRows += 1;
      continue;
    }
    if (
      isSummaryOrDividerName(nameVal) ||
      (rawPrimaryName && isSummaryOrDividerName(rawPrimaryName)) ||
      isSummaryOrDividerName(seqVal)
    ) {
      skippedBlankOrSummaryRows += 1;
      continue;
    }

    if (layout.detectedFormat === 'arabic_sullam') {
      const customEarnings: PaycheckItemRow[] = [];
      const customDeductions: PaycheckItemRow[] = [];
      let basicSalaryAmount = 0;

      for (const spec of layout.monetaryCols) {
        const amt = parseNominal(rawRow[spec.colIndex]);
        if (amt <= 0) continue;

        let itemLabel = spec.label;
        if (spec.extraSlot !== undefined) {
          const textCol = layout.extraDutyLabelCols.get(spec.extraSlot);
          if (textCol !== undefined) {
            const dutyNote = String(rawRow[textCol] ?? '').trim();
            // Append duty label only when it is Latin-readable (safe for WinAnsi PDF Helvetica)
            if (dutyNote && !containsArabicScript(dutyNote) && dutyNote !== '-') {
              itemLabel = `${spec.label} (${dutyNote})`;
            }
          }
        }

        const item: PaycheckItemRow = {
          code: spec.code,
          label: itemLabel,
          amount: amt,
          category: spec.category,
        };

        if (spec.direction === 'earning') {
          if (spec.code === 'BASIC_SALARY') {
            basicSalaryAmount = amt;
          }
          customEarnings.push(item);
        } else {
          customDeductions.push(item);
        }
      }

      const sheetNet =
        layout.netTotalCol >= 0 ? parseRawFloat(rawRow[layout.netTotalCol]) : undefined;
      const sheetGrossSubtotal =
        layout.grossSubtotalCol >= 0 ? parseRawFloat(rawRow[layout.grossSubtotalCol]) : undefined;
      const sheetDedTotal =
        layout.totalDeductionsCol >= 0
          ? parseRawFloat(rawRow[layout.totalDeductionsCol])
          : undefined;

      // Skip section-header divider rows that have neither a numeric sequence nor any monetary values
      if (
        !hasNumericSeq &&
        customEarnings.length === 0 &&
        customDeductions.length === 0 &&
        (!sheetNet || sheetNet <= 0)
      ) {
        skippedBlankOrSummaryRows += 1;
        continue;
      }

      const deptName =
        layout.deptCol >= 0 ? String(rawRow[layout.deptCol] ?? '').trim() : undefined;
      const notes =
        layout.notesCol >= 0 ? String(rawRow[layout.notesCol] ?? '').trim() : undefined;

      rows.push({
        nip: codeVal || undefined,
        nama_pegawai: nameVal,
        arabic_name: arabicNameVal,
        gaji_pokok: basicSalaryAmount,
        catatan: notes || undefined,
        department_name: deptName || undefined,
        source_row_number: r + 1,
        transliterated_name: containsArabicScript(nameVal)
          ? transliterateArabicToIndonesian(nameVal)
          : undefined,
        is_itemized_sheet: true,
        custom_earnings: customEarnings,
        custom_deductions: customDeductions,
        sheet_gross_subtotal:
          sheetGrossSubtotal !== undefined && sheetGrossSubtotal > 0
            ? Math.round(sheetGrossSubtotal)
            : undefined,
        sheet_deductions_total:
          sheetDedTotal !== undefined && sheetDedTotal > 0 ? Math.round(sheetDedTotal) : undefined,
        sheet_net_total:
          sheetNet !== undefined && sheetNet > 0 ? Math.round(sheetNet) : undefined,
      });
    } else {
      const normalized: RawPayrollSpreadsheetRow = {
        source_row_number: r + 1,
      };
      for (const [colIndex, field] of layout.standardFieldCols.entries()) {
        const val = rawRow[colIndex];
        if (val === undefined || val === null || val === '') continue;
        if (field === 'nip' || field === 'nama_pegawai' || field === 'catatan') {
          normalized[field] = String(val).trim();
        } else {
          normalized[field] = val as string | number;
        }
      }

      if (layout.deptCol >= 0) {
        const dept = String(rawRow[layout.deptCol] ?? '').trim();
        if (dept) normalized.department_name = dept;
      }

      // Attach any extra mapped Indonesian/English custom columns (transport, kesehatan, lembur)
      if (layout.monetaryCols.length > 0) {
        const extraEarnings: PaycheckItemRow[] = [];
        const extraDeductions: PaycheckItemRow[] = [];
        for (const spec of layout.monetaryCols) {
          const amt = parseNominal(rawRow[spec.colIndex]);
          if (amt <= 0) continue;
          const item: PaycheckItemRow = {
            code: spec.code,
            label: spec.label,
            amount: amt,
            category: spec.category,
          };
          if (spec.direction === 'earning') extraEarnings.push(item);
          else extraDeductions.push(item);
        }
        if (extraEarnings.length > 0) normalized.custom_earnings = extraEarnings;
        if (extraDeductions.length > 0) normalized.custom_deductions = extraDeductions;
      }

      if (layout.netTotalCol >= 0) {
        const sheetNet = parseRawFloat(rawRow[layout.netTotalCol]);
        if (sheetNet > 0) normalized.sheet_net_total = Math.round(sheetNet);
      }

      if (normalized.nama_pegawai && containsArabicScript(normalized.nama_pegawai)) {
        normalized.transliterated_name = transliterateArabicToIndonesian(normalized.nama_pegawai);
      }

      rows.push(normalized);
    }
  }

  return { rows, skippedBlankOrSummaryRows };
}

function readPayrollWorkbookSafe(data: ArrayBuffer | Uint8Array): XLSX.WorkBook {
  const byteLength = data instanceof Uint8Array ? data.byteLength : data.byteLength;
  if (byteLength > MAX_PAYROLL_SPREADSHEET_BYTES) {
    throw new Error('Ukuran file spreadsheet penggajian melebihi batas maksimum 5 MB.');
  }
  return XLSX.read(data, {
    type: 'array',
    sheetRows: MAX_PAYROLL_SPREADSHEET_ROWS,
    cellFormula: true,
  });
}

/**
 * Inspects all worksheets in a payroll workbook, detecting format, header row,
 * title, row count, and recommending the best matching sheet for the active branch.
 */
export function inspectPayrollWorkbook(
  data: ArrayBuffer | Uint8Array,
  preferredInstitutionId?: string,
  preferredBranchHint?: 'ikhwan' | 'akhwat' | null
): PayrollWorkbookInspection {
  const workbook = readPayrollWorkbookSafe(data);
  const sheets: PayrollSheetSummary[] = [];

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const layout = analyzeWorksheetLayout(sheetName, ws);
    const extracted = layout.isReadable
      ? extractRowsFromAnalyzedSheet(layout)
      : { rows: [], skippedBlankOrSummaryRows: 0 };

    sheets.push({
      sheetName,
      detectedFormat: layout.detectedFormat,
      detectedTitle: layout.detectedTitle,
      headerRowIndex: layout.headerRowIndex,
      estimatedEmployeeRows: extracted.rows.length,
      isReadable: layout.isReadable && extracted.rows.length > 0,
      branchHint: layout.branchHint,
    });
  }

  const targetBranch =
    preferredBranchHint ?? inferBranchHintFromInstitutionId(preferredInstitutionId);

  let recommendedSheetName: string | null = null;
  if (targetBranch) {
    const branchMatch = sheets.find((s) => s.isReadable && s.branchHint === targetBranch);
    if (branchMatch) {
      recommendedSheetName = branchMatch.sheetName;
    }
  }
  if (!recommendedSheetName) {
    recommendedSheetName =
      sheets.find((s) => s.isReadable)?.sheetName || sheets[0]?.sheetName || null;
  }

  return {
    sheets,
    recommendedSheetName,
  };
}

/**
 * Parses a specific (or auto-recommended) worksheet from an XLSX / XLS / CSV buffer,
 * returning structured payroll rows alongside rich workbook/sheet metadata.
 */
export function parsePayrollWorkbookSheet(
  data: ArrayBuffer | Uint8Array,
  options: PayrollParseOptions = {}
): ParsedPayrollSheetResult {
  const workbook = readPayrollWorkbookSafe(data);
  const availableSheets: PayrollSheetSummary[] = [];
  const layoutsByName = new Map<string, AnalyzedSheetLayout>();
  const extractedByName = new Map<
    string,
    { rows: RawPayrollSpreadsheetRow[]; skippedBlankOrSummaryRows: number }
  >();

  for (const name of workbook.SheetNames) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;
    const layout = analyzeWorksheetLayout(name, ws);
    const extracted = layout.isReadable
      ? extractRowsFromAnalyzedSheet(layout)
      : { rows: [], skippedBlankOrSummaryRows: 0 };
    layoutsByName.set(name, layout);
    extractedByName.set(name, extracted);
    availableSheets.push({
      sheetName: name,
      detectedFormat: layout.detectedFormat,
      detectedTitle: layout.detectedTitle,
      headerRowIndex: layout.headerRowIndex,
      estimatedEmployeeRows: extracted.rows.length,
      isReadable: layout.isReadable && extracted.rows.length > 0,
      branchHint: layout.branchHint,
    });
  }

  if (availableSheets.length === 0) {
    return {
      rows: [],
      sheetName: '',
      availableSheets: [],
      detectedFormat: 'unknown',
      headerRowIndex: -1,
      skippedBlankOrSummaryRows: 0,
    };
  }

  const targetBranch =
    options.preferredBranchHint ?? inferBranchHintFromInstitutionId(options.preferredInstitutionId);

  let chosenSheetName =
    options.sheetName && layoutsByName.has(options.sheetName) ? options.sheetName : '';

  if (!chosenSheetName && targetBranch) {
    chosenSheetName =
      availableSheets.find((s) => s.isReadable && s.branchHint === targetBranch)?.sheetName || '';
  }

  if (!chosenSheetName) {
    chosenSheetName =
      availableSheets.find((s) => s.isReadable)?.sheetName || availableSheets[0].sheetName;
  }

  const chosenLayout = layoutsByName.get(chosenSheetName)!;
  const chosenExtracted = extractedByName.get(chosenSheetName)!;

  return {
    rows: chosenExtracted.rows,
    sheetName: chosenSheetName,
    availableSheets,
    detectedFormat: chosenLayout.detectedFormat,
    detectedTitle: chosenLayout.detectedTitle,
    headerRowIndex: chosenLayout.headerRowIndex,
    skippedBlankOrSummaryRows: chosenExtracted.skippedBlankOrSummaryRows,
  };
}

/**
 * Parses XLSX / CSV buffer into structured rows (backward-compatible entry point).
 */
export function parsePayrollBuffer(
  data: ArrayBuffer | Uint8Array,
  options?: PayrollParseOptions
): RawPayrollSpreadsheetRow[] {
  return parsePayrollWorkbookSheet(data, options).rows;
}

/**
 * Dry-run validation engine for staged payroll rows against database employees
 */
export function dryRunValidatePayrollRows(
  parsedRows: RawPayrollSpreadsheetRow[],
  existingEmployees: Array<{
    id: string;
    employee_code: string;
    full_name: string;
    employment_status: string;
  }>,
  options: PayrollDryRunOptions = {}
): PayrollDryRunResult {
  const rows: PayrollRow[] = [];
  const seenEmployeeCodes = new Set<string>();
  const seenEmployeeIds = new Set<string>();
  const nameAliases = options.nameAliases || {};
  const employeesById = new Map(existingEmployees.map((e) => [e.id, e]));

  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;
  let validCount = 0;
  let errorCount = 0;

  parsedRows.forEach((raw, idx) => {
    const rowNum = idx + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    const sourceCode = raw.nip
      ? String(raw.nip).trim()
      : raw.kode_pegawai
        ? String(raw.kode_pegawai).trim()
        : '';
    const sourceName = raw.nama_pegawai
      ? String(raw.nama_pegawai).trim()
      : raw.nama
        ? String(raw.nama).trim()
        : '';
    const arabicName = raw.arabic_name ? String(raw.arabic_name).trim() : undefined;
    const isArabicSourceName = containsArabicScript(sourceName);
    const transliteratedName =
      raw.transliterated_name ||
      (isArabicSourceName ? transliterateArabicToIndonesian(sourceName) : undefined);

    // 1. Check mandatory fields
    if (!sourceName && !sourceCode) {
      errors.push('Baris kosong atau tidak memiliki nama/kode pegawai.');
    }

    // 2. Match employee (Tier 1: Code -> Tier 2: Alias (Latin & Arabic) -> Tier 3: Exact/Normalized Name -> Tier 4: Fuzzy/Phonetic)
    let matchedEmp: (typeof existingEmployees)[number] | undefined;
    let matchMethod: PayrollRow['match_method'] = 'none';
    let matchConfidence = 0;
    let suggestedEmployeeIds: string[] | undefined;

    if (sourceCode) {
      matchedEmp = existingEmployees.find(
        (e) => e.employee_code.toLowerCase() === sourceCode.toLowerCase()
      );
      if (matchedEmp) {
        matchMethod = 'code';
        matchConfidence = 1;
      }
    }

    if (!matchedEmp && (sourceName || arabicName)) {
      const candidateKeys = [
        sourceName ? normalizePayrollAliasKey(sourceName) : '',
        arabicName ? normalizePayrollAliasKey(arabicName) : '',
      ].filter(Boolean);
      for (const aliasKey of candidateKeys) {
        const aliasedEmpId = nameAliases[aliasKey];
        if (aliasedEmpId && employeesById.has(aliasedEmpId)) {
          matchedEmp = employeesById.get(aliasedEmpId);
          matchMethod = 'alias';
          matchConfidence = 1;
          break;
        }
      }
    }

    if (!matchedEmp && sourceName) {
      matchedEmp = existingEmployees.find(
        (e) => e.full_name.toLowerCase() === sourceName.toLowerCase()
      );
      if (matchedEmp) {
        matchMethod = 'exact_name';
        matchConfidence = 1;
      }
    }

    if (!matchedEmp && sourceName) {
      const normInput = normalizeNameForMatching(sourceName);
      if (normInput.length >= 2) {
        const normMatches = existingEmployees.filter(
          (e) => normalizeNameForMatching(e.full_name) === normInput
        );
        if (normMatches.length === 1) {
          matchedEmp = normMatches[0];
          matchMethod = 'normalized_name';
          matchConfidence = 0.98;
        }
      }
    }

    // Tier 4: Latin fuzzy + Arabic-to-Indonesian transliteration phonetic/consonant-skeleton scoring
    if (!matchedEmp && (sourceName || arabicName) && existingEmployees.length > 0) {
      const activeFirstPool = existingEmployees.filter(
        (e) => e.employment_status !== 'resigned' && e.employment_status !== 'terminated'
      );
      const scoringPool = activeFirstPool.length > 0 ? activeFirstPool : existingEmployees;

      const ranked = scoringPool
        .map((emp) => {
          const primaryScore = sourceName ? scoreEmployeeNameMatch(sourceName, emp.full_name) : 0;
          const secondaryScore = arabicName ? scoreEmployeeNameMatch(arabicName, emp.full_name) : 0;
          const bestScore = Math.max(primaryScore, secondaryScore);
          const usedArabic = secondaryScore > primaryScore || isArabicSourceName;
          return {
            emp,
            score: bestScore,
            usedArabic,
          };
        })
        .filter((candidate) => candidate.score >= 0.42)
        .sort((a, b) => b.score - a.score);

      if (ranked.length > 0) {
        suggestedEmployeeIds = ranked.slice(0, 5).map((r) => r.emp.id);
        const top1 = ranked[0];
        const top2 = ranked[1];
        const margin = top2 ? top1.score - top2.score : 1;

        // Only auto-match when confidence is high AND clearly separated from runner-up
        const autoMatchThreshold = top1.usedArabic ? 0.80 : 0.84;
        if (top1.score >= autoMatchThreshold && margin >= 0.10) {
          matchedEmp = top1.emp;
          matchMethod = top1.usedArabic ? 'arabic_transliteration' : 'latin_fuzzy';
          matchConfidence = top1.score;
          if (top1.usedArabic) {
            warnings.push(
              `Dicocokkan otomatis dari nama Arab (${transliteratedName || arabicName || sourceName}) ke ${top1.emp.full_name} (${Math.round(top1.score * 100)}%). Mohon verifikasi sebelum terbitkan.`
            );
          } else {
            warnings.push(
              `Dicocokkan otomatis berdasarkan kemiripan nama (${sourceName} -> ${top1.emp.full_name}, ${Math.round(top1.score * 100)}%). Mohon verifikasi sebelum terbitkan.`
            );
          }
        }
      }
    }

    let matchStatus: 'matched' | 'manual_resolution_needed' | 'unmatched' = 'matched';

    if (!matchedEmp) {
      const hasCloseSuggestions = Boolean(suggestedEmployeeIds && suggestedEmployeeIds.length > 0);
      if (hasCloseSuggestions && (isArabicSourceName || Boolean(arabicName))) {
        matchStatus = 'manual_resolution_needed';
        errors.push(
          `Pegawai "${sourceName}"${transliteratedName ? ` (${transliteratedName})` : ''} tidak ditemukan secara pasti di database cabang — pilih pegawai yang sesuai pada kolom resolusi.`
        );
      } else {
        matchStatus = 'unmatched';
        errors.push(`Pegawai "${sourceName || sourceCode}" tidak ditemukan di database cabang.`);
      }
    } else {
      if (
        matchedEmp.employment_status === 'resigned' ||
        matchedEmp.employment_status === 'terminated'
      ) {
        errors.push(
          `Pegawai ${matchedEmp.full_name} (${matchedEmp.employee_code}) berstatus tidak aktif / telah resign.`
        );
      }

      if (seenEmployeeIds.has(matchedEmp.id)) {
        errors.push(
          `Duplikasi entri penggajian untuk pegawai ${matchedEmp.full_name} (${matchedEmp.employee_code}).`
        );
      } else {
        seenEmployeeIds.add(matchedEmp.id);
      }
    }

    if (sourceCode) {
      if (seenEmployeeCodes.has(sourceCode.toLowerCase())) {
        errors.push(
          `Kode/NIP "${sourceCode}" muncul lebih dari satu kali dalam berkas spreadsheet.`
        );
      } else {
        seenEmployeeCodes.add(sourceCode.toLowerCase());
      }
    }

    // 3. Parse Earnings (preserve full itemized list for Arabic Sullam or standard template)
    const earnings: PaycheckItemRow[] = [];
    const hasCustomArabicItems = Boolean(raw.is_itemized_sheet && Array.isArray(raw.custom_earnings));

    if (hasCustomArabicItems && raw.custom_earnings) {
      for (const item of raw.custom_earnings) {
        const amt = parseNominal(item.amount);
        if (amt > 0) {
          earnings.push({ ...item, amount: amt });
        }
      }
      const hasBasic = earnings.some((e) => e.category === 'basic_salary' && e.amount > 0);
      if (!hasBasic && matchedEmp && !errors.length) {
        warnings.push('Gaji pokok bernilai Rp 0.');
      }
    } else {
      const basic = parseNominal(raw.gaji_pokok);
      if (basic > 0) {
        earnings.push({
          code: 'BASIC_SALARY',
          label: 'Gaji Pokok',
          amount: basic,
          category: 'basic_salary',
        });
      } else if (matchedEmp && !errors.length) {
        warnings.push('Gaji pokok bernilai Rp 0.');
      }

      const tJabatan = parseNominal(raw.tunjangan_jabatan);
      if (tJabatan > 0) {
        earnings.push({
          code: 'ALLOW_STRUCTURAL',
          label: 'Tunjangan Jabatan',
          amount: tJabatan,
          category: 'allowance_structural',
        });
      }

      const tKehadiran = parseNominal(raw.tunjangan_kehadiran);
      if (tKehadiran > 0) {
        earnings.push({
          code: 'ALLOW_ATTENDANCE',
          label: 'Tunjangan Kehadiran',
          amount: tKehadiran,
          category: 'allowance_attendance',
        });
      }

      const tKeluarga = parseNominal(raw.tunjangan_keluarga);
      if (tKeluarga > 0) {
        earnings.push({
          code: 'ALLOW_FAMILY',
          label: 'Tunjangan Keluarga',
          amount: tKeluarga,
          category: 'allowance_family',
        });
      }

      const hMengajar = parseNominal(raw.honor_mengajar);
      if (hMengajar > 0) {
        earnings.push({
          code: 'HONOR_TEACHING',
          label: 'Honor Mengajar / Jam Lebih',
          amount: hMengajar,
          category: 'honor_teaching',
        });
      }

      const bonus = parseNominal(raw.bonus);
      if (bonus > 0) {
        earnings.push({
          code: 'BONUS_PERF',
          label: 'Bonus / Insentif Kinerja',
          amount: bonus,
          category: 'bonus_performance',
        });
      }

      if (raw.custom_earnings && raw.custom_earnings.length > 0) {
        for (const item of raw.custom_earnings) {
          const amt = parseNominal(item.amount);
          if (amt > 0) earnings.push({ ...item, amount: amt });
        }
      }
    }

    // 4. Parse Deductions
    const deductions: PaycheckItemRow[] = [];
    if (hasCustomArabicItems && raw.custom_deductions) {
      for (const item of raw.custom_deductions) {
        const amt = parseNominal(item.amount);
        if (amt > 0) {
          deductions.push({ ...item, amount: amt });
        }
      }
    } else {
      const pBpjs = parseNominal(raw.potongan_bpjs);
      if (pBpjs > 0) {
        deductions.push({
          code: 'DEDUCT_BPJS',
          label: 'Iuran BPJS',
          amount: pBpjs,
          category: 'deduction_bpjs',
        });
      }

      const pPajak = parseNominal(raw.potongan_pajak);
      if (pPajak > 0) {
        deductions.push({
          code: 'DEDUCT_TAX',
          label: 'Potongan PPh 21',
          amount: pPajak,
          category: 'deduction_tax',
        });
      }

      const pSosial = parseNominal(raw.potongan_sosial);
      if (pSosial > 0) {
        deductions.push({
          code: 'DEDUCT_SOCIAL',
          label: 'Iuran Sosial / Duka',
          amount: pSosial,
          category: 'deduction_social',
        });
      }

      const pPinjaman = parseNominal(raw.potongan_pinjaman);
      if (pPinjaman > 0) {
        deductions.push({
          code: 'DEDUCT_LOAN',
          label: 'Potongan Koperasi / Pinjaman',
          amount: pPinjaman,
          category: 'deduction_loan',
        });
      }

      const pAbsen = parseNominal(raw.potongan_absen);
      if (pAbsen > 0) {
        deductions.push({
          code: 'DEDUCT_ABSENCE',
          label: 'Potongan Keterlambatan / Alfa',
          amount: pAbsen,
          category: 'deduction_absence',
        });
      }

      const pLain = parseNominal(raw.potongan_lainnya);
      if (pLain > 0) {
        deductions.push({
          code: 'DEDUCT_OTHER',
          label: 'Potongan Lainnya',
          amount: pLain,
          category: 'deduction_other',
        });
      }

      if (raw.custom_deductions && raw.custom_deductions.length > 0) {
        for (const item of raw.custom_deductions) {
          const amt = parseNominal(item.amount);
          if (amt > 0) deductions.push({ ...item, amount: amt });
        }
      }
    }

    const gross = earnings.reduce((sum, item) => sum + item.amount, 0);
    const totalDeduct = deductions.reduce((sum, item) => sum + item.amount, 0);
    const net = gross - totalDeduct;

    // Cross-check calculated net against spreadsheet final total column when available
    if (raw.sheet_net_total !== undefined && raw.sheet_net_total > 0) {
      const diff = Math.abs(net - raw.sheet_net_total);
      if (diff > 10) {
        warnings.push(
          `Selisih perhitungan Rp ${diff.toLocaleString('id-ID')} dibanding kolom total akhir spreadsheet (Rp ${raw.sheet_net_total.toLocaleString('id-ID')}). Mohon cek rincian komponen.`
        );
      }
    }

    if (net < 0) {
      errors.push(
        `Gaji bersih negatif (Bruto: Rp ${gross.toLocaleString('id-ID')}, Potongan: Rp ${totalDeduct.toLocaleString('id-ID')}, Bersih: Rp ${net.toLocaleString('id-ID')}).`
      );
    }

    const hasErrors = errors.length > 0;
    if (hasErrors) {
      errorCount++;
    } else {
      validCount++;
      totalGross += gross;
      totalDeductions += totalDeduct;
      totalNet += net;
    }

    rows.push({
      row_number: rowNum,
      source_code: sourceCode,
      source_name: sourceName,
      matched_employee_id: matchedEmp?.id || null,
      match_status: matchStatus,
      earnings_json: earnings,
      deductions_json: deductions,
      gross,
      deductions: totalDeduct,
      net,
      has_errors: hasErrors,
      errors_json: errors,
      warnings_json: warnings,
      arabic_name: arabicName,
      transliterated_name: transliteratedName,
      department_name: raw.department_name,
      suggested_employee_ids: suggestedEmployeeIds,
      match_confidence: matchConfidence > 0 ? matchConfidence : undefined,
      match_method: matchMethod,
      matched_employee: matchedEmp
        ? {
            id: matchedEmp.id,
            full_name: matchedEmp.full_name,
            employee_code: matchedEmp.employee_code,
            employment_status: matchedEmp.employment_status,
          }
        : undefined,
    });
  });

  return {
    rows,
    summary: {
      totalRows: parsedRows.length,
      validCount,
      errorCount,
      totalGross,
      totalDeductions,
      totalNet,
    },
    hasBlockingErrors: errorCount > 0,
  };
}
