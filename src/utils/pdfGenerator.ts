// Pure TypeScript A4 Binary PDF 1.4 Generator for Yayasan Ponpes At Tibyan
// Zero heavy runtime dependencies; produces valid %PDF-1.4 Uint8Array compatible with Web & Android APK FileProvider.

import { encodeQrMatrix } from './qrSvg';

export interface PdfTableDocumentOptions {
  title: string;
  subtitle?: string;
  institutionName?: string;
  branchLabel?: string;
  generatedAt?: string;
  maskedNotice?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

export interface PdfOfficialLetterOptions {
  letterNo: string;
  letterTitle: string;
  institutionName: string;
  employeeName: string;
  employeeCode: string;
  positionName: string;
  unitName: string;
  joinedDate: string;
  employmentStatus: string;
  recipientName?: string | null;
  purpose: string;
  issuedDateLabel: string;
  validUntilLabel?: string | null;
  approverName: string;
  qrUrl: string;
  verificationHash: string;
}

export interface PdfPaycheckOptions {
  institutionName: string;
  paycheckNo: string;
  periodLabel: string;
  employeeName: string;
  employeeCode: string;
  positionName: string;
  unitName: string;
  statusLabel: string;
  earnings: Array<{ label: string; amount: number }>;
  deductions: Array<{ label: string; amount: number }>;
  gross: number;
  totalDeductions: number;
  net: number;
  publishedAtLabel: string;
  qrUrl: string;
  verificationHash: string;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 40;
const MARGIN_BOTTOM = 44;

const textEncoder = new TextEncoder();

/**
 * Normalizes strings into safe WinAnsi ASCII printable characters for PDF built-in Helvetica font.
 */
function sanitizePdfText(input: unknown): string {
  if (input === null || input === undefined) return '-';
  const raw = String(input)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•/g, '*')
    // Strip non-Latin-1 codepoints cleanly (e.g. Arabic script fallback when using Helvetica)
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
  const safe = raw || '-';
  return safe.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = text.replace(/\\([()\\])/g, '$1');
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length > maxChars) {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      } else {
        current = word;
      }
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length > maxChars) {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
        current = '';
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

class PdfPageCanvas {
  private pages: string[][] = [[]];
  private currentIdx = 0;

  get currentPage(): string[] {
    return this.pages[this.currentIdx];
  }

  get pageCount(): number {
    return this.pages.length;
  }

  newPage(): void {
    this.pages.push([]);
    this.currentIdx = this.pages.length - 1;
  }

  addCmd(cmd: string): void {
    this.currentPage.push(cmd);
  }

  drawText(
    x: number,
    y: number,
    text: string,
    options?: { size?: number; bold?: boolean; mono?: boolean; rgb?: [number, number, number] }
  ): void {
    const size = options?.size ?? 10;
    const fontKey = options?.mono ? 'F3' : options?.bold ? 'F2' : 'F1';
    const [r, g, b] = options?.rgb ?? [0.09, 0.1, 0.11];
    this.addCmd(
      `BT /${fontKey} ${size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${sanitizePdfText(text)}) Tj ET`
    );
  }

  drawRightText(
    rightX: number,
    y: number,
    text: string,
    options?: { size?: number; bold?: boolean; mono?: boolean; rgb?: [number, number, number] }
  ): void {
    const cleanLen = sanitizePdfText(text).replace(/\\([()\\])/g, '$1').length;
    const approxWidth = cleanLen * (options?.size ?? 10) * (options?.mono ? 0.6 : 0.52);
    this.drawText(Math.max(MARGIN_X, rightX - approxWidth), y, text, options);
  }

  fillRect(x: number, y: number, w: number, h: number, rgb: [number, number, number]): void {
    this.addCmd(
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`
    );
  }

  strokeRect(
    x: number,
    y: number,
    w: number,
    h: number,
    rgb: [number, number, number] = [0.82, 0.81, 0.78],
    lineWidth = 0.75
  ): void {
    this.addCmd(
      `${lineWidth.toFixed(2)} w ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`
    );
  }

  drawLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number] = [0.82, 0.81, 0.78],
    lineWidth = 0.75
  ): void {
    this.addCmd(
      `${lineWidth.toFixed(2)} w ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`
    );
  }

  drawQrCode(x: number, y: number, boxSize: number, payload: string): void {
    const { size, modules } = encodeQrMatrix(payload);
    const quiet = 1;
    const modulePx = boxSize / (size + quiet * 2);

    this.fillRect(x, y, boxSize, boxSize, [1, 1, 1]);
    this.strokeRect(x, y, boxSize, boxSize, [0.85, 0.84, 0.81], 0.5);

    this.addCmd('0.060 0.090 0.165 rg');
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (modules[r][c]) {
          const rx = x + (c + quiet) * modulePx;
          // PDF y-axis points upward
          const ry = y + boxSize - (r + quiet + 1) * modulePx;
          this.addCmd(
            `${rx.toFixed(2)} ${ry.toFixed(2)} ${modulePx.toFixed(2)} ${modulePx.toFixed(2)} re f`
          );
        }
      }
    }
  }

  finalize(footerLeftText: string): Uint8Array {
    // Stamp footers on all pages
    const total = this.pages.length;
    this.pages.forEach((cmds, idx) => {
      const savedIdx = this.currentIdx;
      this.currentIdx = idx;
      this.drawLine(MARGIN_X, 34, A4_WIDTH - MARGIN_X, 34, [0.84, 0.83, 0.8], 0.6);
      this.drawText(MARGIN_X, 21, footerLeftText, { size: 7.5, rgb: [0.42, 0.43, 0.45] });
      this.drawRightText(
        A4_WIDTH - MARGIN_X,
        21,
        `Halaman ${idx + 1} / ${total}`,
        { size: 7.5, rgb: [0.42, 0.43, 0.45] }
      );
      void cmds;
      this.currentIdx = savedIdx;
    });

    // Assemble PDF objects
    // Obj 1: Catalog, Obj 2: Pages, Obj 3: F1 Helvetica, Obj 4: F2 Helvetica-Bold, Obj 5: F3 Courier
    const objects: string[] = [];
    const pageObjIds: number[] = [];

    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objects.push(''); // placeholder for Pages object 2
    objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');
    objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n');

    let nextObjId = 6;
    for (const pageCmds of this.pages) {
      const contentStream = pageCmds.join('\n');
      const contentByteLen = textEncoder.encode(contentStream).length;
      const contentObjId = nextObjId++;
      const pageObjId = nextObjId++;
      pageObjIds.push(pageObjId);

      objects.push(
        `${contentObjId} 0 obj\n<< /Length ${contentByteLen} >>\nstream\n${contentStream}\nendstream\nendobj\n`
      );
      objects.push(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH} ${A4_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      );
    }

    objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`;

    const chunks: Uint8Array[] = [];
    const offsets: number[] = [0];
    let byteCursor = 0;

    const pushAscii = (str: string) => {
      const bytes = textEncoder.encode(str);
      chunks.push(bytes);
      byteCursor += bytes.length;
    };

    pushAscii('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

    for (const objStr of objects) {
      offsets.push(byteCursor);
      pushAscii(objStr);
    }

    const xrefStart = byteCursor;
    pushAscii(`xref\n0 ${objects.length + 1}\n`);
    pushAscii('0000000000 65535 f \n');
    for (let i = 1; i < offsets.length; i += 1) {
      pushAscii(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }

    pushAscii(
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
    );

    const out = new Uint8Array(byteCursor);
    let pos = 0;
    for (const chunk of chunks) {
      out.set(chunk, pos);
      pos += chunk.length;
    }
    return out;
  }
}

/**
 * Generates an official A4 binary PDF for tabular HR/Executive Reports.
 */
export function createTabularReportPdf(options: PdfTableDocumentOptions): Uint8Array {
  const pdf = new PdfPageCanvas();
  const contentWidth = A4_WIDTH - MARGIN_X * 2;
  const colCount = Math.max(1, options.headers.length);
  const colWidth = contentWidth / colCount;
  const maxCharsPerCol = Math.max(8, Math.floor((colWidth - 8) / 4.4));

  const drawPageHeader = (): number => {
    let y = A4_HEIGHT - 44;
    pdf.drawText(MARGIN_X, y, options.institutionName || 'YAYASAN PONDOK PESANTREN AT TIBYAN', {
      size: 8.5,
      bold: true,
      rgb: [0.024, 0.306, 0.231],
    });
    y -= 16;
    pdf.drawText(MARGIN_X, y, options.title || 'LAPORAN EKSEKUTIF', {
      size: 14,
      bold: true,
      rgb: [0.07, 0.08, 0.09],
    });
    y -= 13;
    const meta = `Cabang: ${options.branchLabel || 'Seluruh Yayasan'} | Dicetak: ${
      options.generatedAt || new Date().toLocaleDateString('id-ID')
    }`;
    pdf.drawText(MARGIN_X, y, meta, { size: 8, rgb: [0.35, 0.37, 0.4] });
    y -= 10;
    if (options.maskedNotice) {
      pdf.drawText(MARGIN_X, y, options.maskedNotice, { size: 7.5, rgb: [0.024, 0.306, 0.231] });
      y -= 10;
    }
    pdf.drawLine(MARGIN_X, y, A4_WIDTH - MARGIN_X, y, [0.07, 0.08, 0.09], 1.2);
    y -= 18;

    // Table header bar
    const headerHeight = 22;
    pdf.fillRect(MARGIN_X, y - headerHeight + 14, contentWidth, headerHeight, [0.95, 0.94, 0.92]);
    pdf.strokeRect(MARGIN_X, y - headerHeight + 14, contentWidth, headerHeight, [0.8, 0.79, 0.76], 0.6);

    options.headers.forEach((h, idx) => {
      const label = wrapText(h, maxCharsPerCol)[0] || h;
      pdf.drawText(MARGIN_X + idx * colWidth + 4, y - 1, label, {
        size: 7.5,
        bold: true,
        rgb: [0.1, 0.11, 0.12],
      });
    });

    return y - headerHeight + 6;
  };

  let y = drawPageHeader();

  if (options.rows.length === 0) {
    pdf.drawText(MARGIN_X, y - 18, 'Tidak ada data untuk kriteria filter yang dipilih.', {
      size: 9,
      rgb: [0.4, 0.42, 0.45],
    });
  } else {
    options.rows.forEach((row, rIdx) => {
      const wrappedCells = options.headers.map((_, cIdx) => {
        const raw = row[cIdx];
        const formatted =
          typeof raw === 'number' && cIdx > 5 ? `Rp ${raw.toLocaleString('id-ID')}` : String(raw ?? '-');
        return wrapText(formatted, maxCharsPerCol).slice(0, 3);
      });
      const maxLines = Math.max(1, ...wrappedCells.map((lines) => lines.length));
      const rowHeight = maxLines * 10 + 8;

      if (y - rowHeight < MARGIN_BOTTOM) {
        pdf.newPage();
        y = drawPageHeader();
      }

      if (rIdx % 2 === 1) {
        pdf.fillRect(MARGIN_X, y - rowHeight + 8, contentWidth, rowHeight, [0.985, 0.982, 0.976]);
      }
      pdf.drawLine(MARGIN_X, y - rowHeight + 8, A4_WIDTH - MARGIN_X, y - rowHeight + 8, [0.89, 0.88, 0.86], 0.4);

      wrappedCells.forEach((lines, cIdx) => {
        lines.forEach((line, lIdx) => {
          pdf.drawText(MARGIN_X + cIdx * colWidth + 4, y - 4 - lIdx * 10, line, {
            size: 7.5,
            rgb: [0.12, 0.13, 0.14],
          });
        });
      });

      y -= rowHeight;
    });
  }

  return pdf.finalize(`Tibyan Employee Hub - ${options.title}`);
}

/**
 * Generates an official A4 binary PDF for Employee Paychecks with embedded vector QR matrix.
 */
export function createPaycheckPdf(opt: PdfPaycheckOptions): Uint8Array {
  const pdf = new PdfPageCanvas();
  const contentWidth = A4_WIDTH - MARGIN_X * 2;
  let y = A4_HEIGHT - 46;

  pdf.drawText(MARGIN_X, y, 'YAYASAN PONDOK PESANTREN AT TIBYAN', {
    size: 9,
    bold: true,
    rgb: [0.024, 0.306, 0.231],
  });
  y -= 18;
  pdf.drawText(MARGIN_X, y, 'SLIP GAJI PEGAWAI RESMI', { size: 16, bold: true });
  pdf.drawRightText(A4_WIDTH - MARGIN_X, y, opt.paycheckNo, {
    size: 10,
    bold: true,
    mono: true,
  });
  y -= 14;
  pdf.drawText(MARGIN_X, y, `Cabang: ${opt.institutionName} | Periode: ${opt.periodLabel}`, {
    size: 9.5,
    rgb: [0.3, 0.32, 0.35],
  });
  pdf.drawRightText(A4_WIDTH - MARGIN_X, y, `Status: ${opt.statusLabel}`, {
    size: 9,
    bold: true,
    rgb: [0.024, 0.306, 0.231],
  });
  y -= 12;
  pdf.drawLine(MARGIN_X, y, A4_WIDTH - MARGIN_X, y, [0.1, 0.1, 0.12], 1.4);
  y -= 22;

  // Identity box
  pdf.fillRect(MARGIN_X, y - 46, contentWidth, 56, [0.97, 0.965, 0.95]);
  pdf.strokeRect(MARGIN_X, y - 46, contentWidth, 56, [0.85, 0.84, 0.81], 0.7);
  pdf.drawText(MARGIN_X + 12, y - 6, `Nama Pegawai : ${opt.employeeName}`, { size: 10, bold: true });
  pdf.drawText(MARGIN_X + 12, y - 22, `Jabatan / Unit: ${opt.positionName} (${opt.unitName})`, { size: 9 });
  pdf.drawRightText(A4_WIDTH - MARGIN_X - 12, y - 6, `NIP / Kode: ${opt.employeeCode}`, {
    size: 9,
    mono: true,
  });
  pdf.drawRightText(A4_WIDTH - MARGIN_X - 12, y - 22, `Terbit: ${opt.publishedAtLabel}`, {
    size: 8.5,
    rgb: [0.35, 0.37, 0.4],
  });
  y -= 70;

  // Two sections stacked cleanly for guaranteed A4 readability
  const drawSection = (heading: string, items: Array<{ label: string; amount: number }>) => {
    pdf.drawText(MARGIN_X, y, heading, { size: 10, bold: true, rgb: [0.024, 0.306, 0.231] });
    y -= 8;
    pdf.drawLine(MARGIN_X, y, A4_WIDTH - MARGIN_X, y, [0.82, 0.81, 0.78], 0.8);
    y -= 16;

    if (items.length === 0) {
      pdf.drawText(MARGIN_X + 6, y, 'Tidak ada komponen tercatat.', { size: 9, rgb: [0.45, 0.46, 0.48] });
      y -= 18;
      return;
    }

    for (const item of items) {
      if (y < 140) {
        pdf.newPage();
        y = A4_HEIGHT - 56;
      }
      pdf.drawText(MARGIN_X + 6, y, item.label, { size: 9.5 });
      pdf.drawRightText(A4_WIDTH - MARGIN_X - 6, y, `Rp ${item.amount.toLocaleString('id-ID')}`, {
        size: 9.5,
        mono: true,
      });
      y -= 16;
    }
    y -= 8;
  };

  drawSection('A. PENDAPATAN & TUNJANGAN', opt.earnings);
  drawSection('B. POTONGAN & KEWAJIBAN', opt.deductions);

  // Totals box
  pdf.fillRect(MARGIN_X, y - 60, contentWidth, 68, [0.955, 0.975, 0.965]);
  pdf.strokeRect(MARGIN_X, y - 60, contentWidth, 68, [0.024, 0.306, 0.231], 1);
  pdf.drawText(MARGIN_X + 12, y - 8, 'Total Pendapatan Kotor (Gross):', { size: 9.5 });
  pdf.drawRightText(A4_WIDTH - MARGIN_X - 12, y - 8, `Rp ${opt.gross.toLocaleString('id-ID')}`, {
    size: 9.5,
    mono: true,
  });
  pdf.drawText(MARGIN_X + 12, y - 24, 'Total Potongan:', { size: 9.5 });
  pdf.drawRightText(A4_WIDTH - MARGIN_X - 12, y - 24, `- Rp ${opt.totalDeductions.toLocaleString('id-ID')}`, {
    size: 9.5,
    mono: true,
  });
  pdf.drawLine(MARGIN_X + 12, y - 33, A4_WIDTH - MARGIN_X - 12, y - 33, [0.72, 0.78, 0.75], 0.7);
  pdf.drawText(MARGIN_X + 12, y - 50, 'GAJI BERSIH DITERIMA (TAKE HOME PAY)', {
    size: 10.5,
    bold: true,
    rgb: [0.024, 0.306, 0.231],
  });
  pdf.drawRightText(A4_WIDTH - MARGIN_X - 12, y - 50, `Rp ${opt.net.toLocaleString('id-ID')}`, {
    size: 12,
    bold: true,
    mono: true,
    rgb: [0.024, 0.306, 0.231],
  });
  y -= 90;

  // Verification QR block
  const qrBoxSize = 76;
  const qrY = Math.max(66, y - qrBoxSize);
  pdf.drawQrCode(A4_WIDTH - MARGIN_X - qrBoxSize, qrY, qrBoxSize, opt.qrUrl);
  pdf.drawText(MARGIN_X, qrY + 56, 'Verifikasi Keaslian Dokumen Elektronik:', { size: 9.5, bold: true });
  pdf.drawText(MARGIN_X, qrY + 42, 'Pindai QR code di kanan atau kunjungi tautan resmi berikut:', {
    size: 8.5,
    rgb: [0.35, 0.37, 0.4],
  });
  const urlLines = wrapText(opt.qrUrl, 70).slice(0, 2);
  urlLines.forEach((line, idx) => {
    pdf.drawText(MARGIN_X, qrY + 28 - idx * 11, line, { size: 8, mono: true, rgb: [0.024, 0.306, 0.231] });
  });
  pdf.drawText(MARGIN_X, qrY + 4, `Hash: ${opt.verificationHash}`, {
    size: 7.5,
    mono: true,
    rgb: [0.4, 0.42, 0.45],
  });

  return pdf.finalize(`Slip Gaji Resmi ${opt.paycheckNo} - Tibyan Employee Hub`);
}

/**
 * Generates an official A4 Certificate / Active Employment Letter PDF with verification QR.
 */
export function createOfficialLetterPdf(opt: PdfOfficialLetterOptions): Uint8Array {
  const pdf = new PdfPageCanvas();
  const contentWidth = A4_WIDTH - MARGIN_X * 2;
  let y = A4_HEIGHT - 48;

  // Kop Surat Resmi
  pdf.drawText(MARGIN_X, y, 'YAYASAN PONDOK PESANTREN AT TIBYAN', {
    size: 11,
    bold: true,
    rgb: [0.024, 0.306, 0.231],
  });
  y -= 14;
  pdf.drawText(MARGIN_X, y, opt.institutionName, { size: 9.5, bold: true });
  y -= 12;
  pdf.drawText(MARGIN_X, y, 'Sekretariat Sumber Daya Manusia & Tata Usaha Yayasan', {
    size: 8.5,
    rgb: [0.35, 0.37, 0.4],
  });
  y -= 10;
  pdf.drawLine(MARGIN_X, y, A4_WIDTH - MARGIN_X, y, [0.07, 0.08, 0.09], 1.6);
  y -= 32;

  // Judul & Nomor Surat
  pdf.drawText(MARGIN_X, y, opt.letterTitle.toUpperCase(), { size: 14, bold: true });
  y -= 16;
  pdf.drawText(MARGIN_X, y, `Nomor Surat: ${opt.letterNo}`, { size: 10, mono: true });
  y -= 28;

  pdf.drawText(
    MARGIN_X,
    y,
    'Yang bertanda tangan di bawah ini Pimpinan / Bagian Kepegawaian Yayasan Ponpes At Tibyan menerangkan bahwa:',
    { size: 10 }
  );
  y -= 24;

  // Data Pegawai Box
  pdf.fillRect(MARGIN_X, y - 92, contentWidth, 102, [0.97, 0.965, 0.95]);
  pdf.strokeRect(MARGIN_X, y - 92, contentWidth, 102, [0.84, 0.83, 0.8], 0.8);

  const infoRows: Array<[string, string]> = [
    ['Nama Lengkap', opt.employeeName],
    ['NIP / Kode Pegawai', opt.employeeCode],
    ['Jabatan & Unit', `${opt.positionName} - ${opt.unitName}`],
    ['Status Kepegawaian', opt.employmentStatus],
    ['Tanggal Bergabung', opt.joinedDate],
  ];

  infoRows.forEach(([label, val], idx) => {
    const rowY = y - 10 - idx * 17;
    pdf.drawText(MARGIN_X + 14, rowY, label, { size: 9.5, rgb: [0.35, 0.37, 0.4] });
    pdf.drawText(MARGIN_X + 160, rowY, `: ${val}`, { size: 9.5, bold: idx === 0 });
  });
  y -= 120;

  if (opt.recipientName) {
    pdf.drawText(MARGIN_X, y, `Ditujukan kepada: ${opt.recipientName}`, { size: 10, bold: true });
    y -= 18;
  }

  const purposeLines = wrapText(`Keperluan: ${opt.purpose}`, 84);
  purposeLines.forEach((line) => {
    pdf.drawText(MARGIN_X, y, line, { size: 10 });
    y -= 15;
  });
  y -= 10;

  const closingLines = wrapText(
    'Demikian surat keterangan resmi ini dibuat dengan sebenar-benarnya untuk dipergunakan sebagaimana mestinya.',
    84
  );
  closingLines.forEach((line) => {
    pdf.drawText(MARGIN_X, y, line, { size: 10 });
    y -= 15;
  });
  if (opt.validUntilLabel) {
    y -= 4;
    pdf.drawText(MARGIN_X, y, `Masa berlaku verifikasi dokumen hingga: ${opt.validUntilLabel}`, {
      size: 9,
      rgb: [0.35, 0.37, 0.4],
    });
  }

  // Signature + QR
  y -= 42;
  const qrSize = 80;
  pdf.drawQrCode(MARGIN_X, y - qrSize, qrSize, opt.qrUrl);
  pdf.drawText(MARGIN_X + qrSize + 14, y - 16, 'Verifikasi Keaslian Elektronik:', { size: 9, bold: true });
  pdf.drawText(MARGIN_X + qrSize + 14, y - 30, `Kode Hash: ${opt.verificationHash}`, { size: 8, mono: true });
  pdf.drawText(MARGIN_X + qrSize + 14, y - 44, 'Sah tanpa tanda tangan basah bila QR berstatus SAH.', {
    size: 8,
    rgb: [0.38, 0.4, 0.43],
  });

  pdf.drawRightText(A4_WIDTH - MARGIN_X, y - 10, `Diterbitkan pada ${opt.issuedDateLabel}`, { size: 9.5 });
  pdf.drawRightText(A4_WIDTH - MARGIN_X, y - 24, 'Mengetahui, Pejabat Berwenang', { size: 9.5 });
  pdf.drawRightText(A4_WIDTH - MARGIN_X, y - 70, opt.approverName, { size: 10, bold: true });

  return pdf.finalize(`Surat Resmi ${opt.letterNo} - Tibyan Employee Hub`);
}
