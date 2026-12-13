import React, { useMemo } from 'react';
import { encodeQrMatrix } from '@/utils/qrSvg';

export interface QrMatrixSvgProps {
  /** Data URL or payload to encode into the QR matrix. */
  value: string;
  /** Render size in pixels (width & height). */
  size?: number;
  /** Accessible description read by screen readers. */
  ariaLabel?: string;
  /** Optional wrapper classes. */
  className?: string;
}

/**
 * High-contrast monochrome SVG QR matrix rendered natively via pure-TS ISO/IEC 18004 encoder.
 * Safe for print A4, dark/light surfaces (explicit quiet-zone background), and offline APK.
 */
export const QrMatrixSvg: React.FC<QrMatrixSvgProps> = ({
  value,
  size = 76,
  ariaLabel = 'Kode QR verifikasi dokumen',
  className = '',
}) => {
  const { modules, dimension } = useMemo(() => {
    const encoded = encodeQrMatrix(value || 'https://tibyan.sch.id/verify');
    return {
      modules: encoded.modules,
      dimension: encoded.size,
    };
  }, [value]);

  const quietZone = 2;
  const viewSize = dimension + quietZone * 2;

  const pathD = useMemo(() => {
    const commands: string[] = [];
    for (let r = 0; r < dimension; r += 1) {
      const row = modules[r];
      let c = 0;
      while (c < dimension) {
        if (!row[c]) {
          c += 1;
          continue;
        }
        const start = c;
        while (c < dimension && row[c]) {
          c += 1;
        }
        const runLen = c - start;
        commands.push(`M${start + quietZone} ${r + quietZone}h${runLen}v1h-${runLen}z`);
      }
    }
    return commands.join('');
  }, [modules, dimension]);

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      className={`block bg-white rounded-lg ${className}`}
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      <path d={pathD} fill="#0a0a0a" />
    </svg>
  );
};
