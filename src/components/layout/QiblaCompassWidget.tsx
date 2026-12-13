import { useId, useState } from 'react';
import {
  Compass,
  Crosshair,
  Loader2,
  Navigation,
  RotateCcw,
  Sun,
  Moon,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  calculateSolarPosition,
  getCardinalDirectionHint,
  normalizeDegrees,
  shortestSignedAngleDiff,
  type PrayerCoordinates,
  type QiblaMetadata,
} from '@/utils/prayerTimes';
import {
  findNearestRegency,
  getCurrentGpsPosition,
} from '@/services/prayerLocationService';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { useQiblaCompass } from '@/hooks/useQiblaCompass';
import { cn } from '@/utils/cn';
import { KaabaEmblemIcon } from './KaabaEmblemIcon';

export { KaabaEmblemIcon };

export interface QiblaCompassWidgetProps {
  qiblaInfo: QiblaMetadata;
  coordinates: PrayerCoordinates;
  now: Date;
  remainingText?: string;
  isAr: boolean;
  isActive: boolean;
  onOpenLocationModal: () => void;
}

const DIAL_SIZE = 236;
const CX = 118;
const CY = 122;
const DIAL_RADIUS = 82;

function polarXY(angleDeg: number, radius: number = DIAL_RADIUS): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Number((CX + radius * Math.sin(rad)).toFixed(2)),
    y: Number((CY - radius * Math.cos(rad)).toFixed(2)),
  };
}

/**
 * Interactive & sensor-driven Qibla compass widget:
 * - Reads real hardware magnetometer / W3C deviceorientation headings on mobile/APK
 * - Aligns compass rose, active arc sector, Kaaba marker, and center arrow dynamically
 * - Computes live Jean Meeus Solar Azimuth so desktop & offline users can orient via the Sun
 * - Provides interactive manual facing controls & one-tap GPS coordinate sync
 */
export function QiblaCompassWidget({
  qiblaInfo,
  coordinates,
  now,
  isAr,
  isActive,
  onOpenLocationModal,
}: QiblaCompassWidgetProps) {
  const svgUid = useId().replace(/:/g, '');
  const dialFillId = `${svgUid}-dial-fill`;
  const arcGlowId = `${svgUid}-arc-glow`;
  const leftRimPathId = `${svgUid}-left-rim`;
  const rightRimPathId = `${svgUid}-right-rim`;
  const bottomInnerPathId = `${svgUid}-bottom-inner`;

  const locationStore = usePrayerLocationStore();
  const [isSyncingGps, setIsSyncingGps] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [showManualDial, setShowManualDial] = useState(false);

  const compass = useQiblaCompass({
    enabled: isActive,
    qiblaBearing: qiblaInfo.bearingDegrees,
    coordinates,
  });

  const solarPos = calculateSolarPosition(now, coordinates);
  const sunToQiblaDelta = Math.round(
    shortestSignedAngleDiff(qiblaInfo.bearingDegrees, solarPos.azimuthDegrees)
  );
  const facingCardinal = getCardinalDirectionHint(compass.effectiveHeadingDeg);

  // Shortest sector arc from Top 12 o'clock (user front = 0 deg) to relative Qibla vector
  const topPoint = polarXY(0, DIAL_RADIUS);
  const kaabaPoint = polarXY(compass.relativeQiblaDeg, DIAL_RADIUS);
  const absDelta = Math.abs(compass.deltaDegrees);
  const arcLargeFlag = absDelta > 180 ? 1 : 0;
  const arcSweepFlag = compass.deltaDegrees >= 0 ? 1 : 0;
  const sectorPath =
    absDelta < 2
      ? ''
      : `M ${topPoint.x} ${topPoint.y} A ${DIAL_RADIUS} ${DIAL_RADIUS} 0 ${arcLargeFlag} ${arcSweepFlag} ${kaabaPoint.x} ${kaabaPoint.y}`;

  // Curved outer perimeter paths (distance on left rim, elevation on right rim) & bottom inner curve
  const META_RADIUS = DIAL_RADIUS + 26;
  const distText = isAr ? qiblaInfo.distanceLabelAr : qiblaInfo.distanceLabelId;
  const elevText = isAr ? qiblaInfo.elevationLabelAr : qiblaInfo.elevationLabelId;

  const leftRimStart = polarXY(222, META_RADIUS);
  const leftRimEnd = polarXY(326, META_RADIUS);
  const leftRimPath = `M ${leftRimStart.x} ${leftRimStart.y} A ${META_RADIUS} ${META_RADIUS} 0 0 1 ${leftRimEnd.x} ${leftRimEnd.y}`;
  const leftIconDeg = Math.max(226, 274 - (distText.length * 2.55) / 2 - 5);
  const leftIconPt = polarXY(leftIconDeg, META_RADIUS + 2);

  const rightRimStart = polarXY(36, META_RADIUS);
  const rightRimEnd = polarXY(144, META_RADIUS);
  const rightRimPath = `M ${rightRimStart.x} ${rightRimStart.y} A ${META_RADIUS} ${META_RADIUS} 0 0 1 ${rightRimEnd.x} ${rightRimEnd.y}`;
  const rightIconDeg = Math.max(40, 90 - (elevText.length * 2.55) / 2 - 5);
  const rightIconPt = polarXY(rightIconDeg, META_RADIUS + 2);

  const INNER_STATUS_R = DIAL_RADIUS - 16;
  const innerStart = polarXY(234, INNER_STATUS_R);
  const innerEnd = polarXY(126, INNER_STATUS_R);
  const bottomInnerPath = `M ${innerStart.x} ${innerStart.y} A ${INNER_STATUS_R} ${INNER_STATUS_R} 0 0 0 ${innerEnd.x} ${innerEnd.y}`;

  // Subtle dashed radial sightlines matching the reference dial geometry
  const topGuideEnd = polarXY(0, DIAL_RADIUS - 24);
  const qiblaGuideStart = polarXY(compass.relativeQiblaDeg, 30);
  const qiblaGuideEnd = polarXY(compass.relativeQiblaDeg, DIAL_RADIUS - 18);

  const solarPoint = polarXY(solarPos.azimuthDegrees, DIAL_RADIUS - 4);

  const ticks = Array.from({ length: 36 }, (_, idx) => {
    const deg = idx * 10;
    const isMajor = deg % 30 === 0;
    const outer = polarXY(deg, DIAL_RADIUS - 1);
    const inner = polarXY(deg, DIAL_RADIUS - (isMajor ? 5 : 2.5));
    return { deg, isMajor, outer, inner };
  });

  const northPoint = polarXY(0, DIAL_RADIUS - 13);

  const handleQuickGpsSync = async () => {
    setIsSyncingGps(true);
    setGpsStatusMsg(null);
    try {
      const gps = await getCurrentGpsPosition();
      const nearest = findNearestRegency(gps.latitude, gps.longitude);
      locationStore.setGpsLocation(gps, nearest);
      setGpsStatusMsg(
        isAr
          ? `تم تحديث الموقع (${gps.latitude.toFixed(3)}°, ${gps.longitude.toFixed(3)}°)`
          : `GPS aktif (${gps.latitude.toFixed(3)}°, ${gps.longitude.toFixed(3)}° • akurasi ~${gps.accuracy}m)`
      );
    } catch (err: unknown) {
      setGpsStatusMsg(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر الوصول إلى GPS'
            : 'Gagal membaca GPS perangkat'
      );
    } finally {
      setIsSyncingGps(false);
    }
  };

  // Directional action instruction
  let guidanceText: string;
  if (compass.mode === 'sensor') {
    if (compass.isAligned) {
      guidanceText = isAr
        ? `ممتاز! أنت تواجه القبلة (${qiblaInfo.bearingDegrees}°)`
        : `Tepat Mengarah Kiblat (${qiblaInfo.bearingDegrees}° ${facingCardinal.hintId === 'BBL' ? 'BBL' : ''})`.trim();
    } else if (compass.deltaDegrees < 0) {
      guidanceText = isAr
        ? `استدر يساراً ${absDelta}° نحو القبلة`
        : `Putar kiri ${absDelta}° menghadap Kiblat`;
    } else {
      guidanceText = isAr
        ? `استدر يميناً ${absDelta}° نحو القبلة`
        : `Putar kanan ${absDelta}° menghadap Kiblat`;
    }
  } else if (compass.manualFacingDeg === 0) {
    guidanceText = isAr
      ? `القبلة ${qiblaInfo.bearingDegrees}° (الشمال للأعلى)`
      : `Kiblat ${qiblaInfo.bearingDegrees}° (Utara di Atas)`;
  } else if (compass.isAligned) {
    guidanceText = isAr
      ? `محاكاة متطابقة مع القبلة (${qiblaInfo.bearingDegrees}°)`
      : `Simulasi sejajar Kiblat (${qiblaInfo.bearingDegrees}°)`;
  } else {
    guidanceText = isAr
      ? `من اتجاه ${compass.manualFacingDeg}° (${facingCardinal.hintAr}): استدر ${absDelta}° ${compass.deltaDegrees < 0 ? 'يساراً' : 'يميناً'}`
      : `Dari ${facingCardinal.hintId} (${compass.manualFacingDeg}°): belok ${compass.deltaDegrees < 0 ? 'kiri' : 'kanan'} ${absDelta}°`;
  }

  // Concise curved status label nestled inside lower dial perimeter
  const dialInnerLabel = compass.isAligned
    ? isAr
      ? 'اتجاه القبلة'
      : 'Hadap Kiblat'
    : compass.mode === 'sensor' || compass.manualFacingDeg !== 0
      ? compass.deltaDegrees < 0
        ? isAr
          ? 'اتجه يساراً'
          : 'Belok Kiri'
        : isAr
          ? 'اتجه يميناً'
          : 'Belok Kanan'
      : isAr
        ? `القبلة ${qiblaInfo.bearingDegrees}°`
        : `Kiblat ${qiblaInfo.bearingDegrees}°`;

  return (
    <div className="w-full flex flex-col items-center">
      {/* Interactive & Sensor-Driven Frosted Compass Dial with Curved Perimeter Telemetry */}
      <div className="w-full pt-1 pb-0.5 px-4 flex items-center justify-center">
        <div
          data-testid="qibla-compass-gauge"
          data-compass-mode={compass.mode}
          data-qibla-bearing={qiblaInfo.bearingDegrees}
          data-relative-qibla={compass.relativeQiblaDeg}
          className="relative flex items-center justify-center select-none"
          style={{ width: DIAL_SIZE, height: DIAL_SIZE }}
        >
          <svg
            width={DIAL_SIZE}
            height={DIAL_SIZE}
            viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
            aria-hidden="true"
            className="overflow-visible"
          >
            <defs>
              <radialGradient id={dialFillId} cx="50%" cy="46%" r="58%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
                <stop offset="55%" stopColor="#F3DCAD" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.14" />
              </radialGradient>
              <filter id={arcGlowId} x="-25%" y="-25%" width="150%" height="150%">
                <feDropShadow dx="0" dy="1" stdDeviation="2" floodColor="rgba(105, 72, 18, 0.24)" />
              </filter>
              <path id={leftRimPathId} d={leftRimPath} />
              <path id={rightRimPathId} d={rightRimPath} />
              <path id={bottomInnerPathId} d={bottomInnerPath} />
            </defs>

            {/* Subtle contrast outer hairline for pale sky phases */}
            <circle
              cx={CX}
              cy={CY}
              r={DIAL_RADIUS + 0.75}
              fill="none"
              stroke="var(--nx-ink)"
              strokeOpacity="0.10"
              strokeWidth="1"
            />

            {/* Frosted Pearlescent Translucent Dial Surface */}
            <circle
              cx={CX}
              cy={CY}
              r={DIAL_RADIUS}
              fill={`url(#${dialFillId})`}
              stroke="rgba(255, 255, 255, 0.85)"
              strokeWidth="1.5"
            />

            {/* Rotating True-North Compass Rose + Real Solar Azimuth Beacon */}
            <g
              data-testid="qibla-compass-rose"
              transform={`rotate(${-compass.effectiveHeadingDeg} ${CX} ${CY})`}
            >
              {ticks.map((t) => (
                <line
                  key={t.deg}
                  x1={t.outer.x}
                  y1={t.outer.y}
                  x2={t.inner.x}
                  y2={t.inner.y}
                  stroke="var(--nx-ink)"
                  strokeOpacity={t.isMajor ? 0.14 : 0.05}
                  strokeWidth={t.isMajor ? 1.1 : 0.75}
                />
              ))}

              <text
                x={northPoint.x}
                y={northPoint.y}
                textAnchor="middle"
                dominantBaseline="central"
                transform={`rotate(${compass.effectiveHeadingDeg} ${northPoint.x} ${northPoint.y})`}
                fill="var(--nx-ink)"
                fillOpacity="0.34"
                fontSize="8.5"
                fontWeight="600"
              >
                {isAr ? 'ش' : 'U'}
              </text>

              {/* Live Astronomical Sun Marker on Compass Rose during Daylight */}
              {solarPos.isDaylight && (
                <g data-testid="qibla-solar-marker">
                  <circle
                    cx={solarPoint.x}
                    cy={solarPoint.y}
                    r="5.5"
                    fill="#D97706"
                    fillOpacity="0.22"
                  />
                  <circle
                    cx={solarPoint.x}
                    cy={solarPoint.y}
                    r="3.2"
                    fill="#D97706"
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                  />
                </g>
              )}
            </g>

            {/* Delicate Radial Dashed Guide Sightlines */}
            <line
              x1={topPoint.x}
              y1={topPoint.y + 8}
              x2={topGuideEnd.x}
              y2={topGuideEnd.y}
              stroke="rgba(255, 255, 255, 0.82)"
              strokeDasharray="2.5 2.5"
              strokeWidth="1.2"
            />
            {absDelta >= 2 && (
              <line
                x1={qiblaGuideStart.x}
                y1={qiblaGuideStart.y}
                x2={qiblaGuideEnd.x}
                y2={qiblaGuideEnd.y}
                stroke="rgba(255, 255, 255, 0.55)"
                strokeDasharray="2.5 3"
                strokeWidth="1.15"
              />
            )}

            {/* Dynamic Pure-White Qibla Sector Arc from Top 12 o'clock to Kaaba Medallion */}
            {sectorPath && (
              <path
                data-testid="qibla-sector-arc"
                d={sectorPath}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="4.5"
                strokeLinecap="round"
                filter={`url(#${arcGlowId})`}
              />
            )}

            {/* Warm Amber Sighting Beacon Dot at Top Heading Origin */}
            <circle
              data-testid="qibla-bearing-dot"
              cx={topPoint.x}
              cy={topPoint.y}
              r="5.5"
              fill="#DF8518"
              stroke="#FFFFFF"
              strokeWidth="2"
              filter={`url(#${arcGlowId})`}
            />

            {/* Lower-Curve Warm Gold Directional Callout inside Dial */}
            <text
              fill="currentColor"
              fontSize="13.5"
              fontWeight="500"
              className="text-[#C47412] dark:text-[#FBBF24] tracking-tight"
            >
              <textPath href={`#${bottomInnerPathId}`} startOffset="50%" textAnchor="middle">
                {dialInnerLabel}
              </textPath>
            </text>

            {/* Left Outer Rim Curved Kaaba Glyph & Distance Telemetry */}
            <g transform={`translate(${leftIconPt.x}, ${leftIconPt.y}) rotate(${leftIconDeg})`}>
              <g
                transform="translate(-5, -5) scale(0.42)"
                fill="none"
                stroke="var(--nx-ink)"
                strokeOpacity="0.68"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="12 3 20 7 12 11 4 7 12 3" />
                <polyline points="4 7 4 17 12 21 20 17 20 7" />
                <line x1="12" y1="11" x2="12" y2="21" />
                <polyline points="4 11 12 15 20 11" />
              </g>
            </g>
            <text
              fill="var(--nx-ink)"
              fillOpacity="0.72"
              fontSize="9.5"
              fontWeight="500"
              className="nx-tabular"
            >
              <textPath href={`#${leftRimPathId}`} startOffset="50%" textAnchor="middle">
                {distText}
              </textPath>
            </text>

            {/* Right Outer Rim Curved Sea-Level Glyph & Elevation Telemetry */}
            <g transform={`translate(${rightIconPt.x}, ${rightIconPt.y}) rotate(${rightIconDeg})`}>
              <g
                transform="translate(-5, -5) scale(0.42)"
                fill="none"
                stroke="var(--nx-ink)"
                strokeOpacity="0.68"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
                <path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
              </g>
            </g>
            <text
              fill="var(--nx-ink)"
              fillOpacity="0.72"
              fontSize="9.5"
              fontWeight="500"
              className="nx-tabular"
            >
              <textPath href={`#${rightRimPathId}`} startOffset="50%" textAnchor="middle">
                {elevText}
              </textPath>
            </text>
          </svg>

          {/* Orbiting Circular White Kaaba Medallion along Perimeter Ring */}
          {(() => {
            const badgePt = polarXY(compass.relativeQiblaDeg, DIAL_RADIUS);
            return (
              <div
                data-testid="qibla-kaaba-marker"
                style={{
                  left: `${badgePt.x}px`,
                  top: `${badgePt.y}px`,
                }}
                className={cn(
                  'absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[var(--nx-surface)] border flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-colors text-[var(--nx-ink)]',
                  compass.isAligned
                    ? 'border-[#C47412] ring-2 ring-[#F59E0B]/30'
                    : 'border-white/90'
                )}
              >
                <KaabaEmblemIcon className="w-4 h-4" />
              </div>
            );
          })()}

          {/* Unboxed Pure-White Center Directional Arrowhead */}
          <div
            style={{ left: `${CX}px`, top: `${CY}px` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center"
          >
            <svg
              data-testid="qibla-needle-pointer"
              viewBox="0 0 24 24"
              className="w-10 h-10 text-white transition-transform duration-150 ease-out drop-shadow-[0_2px_6px_rgba(110,74,16,0.28)]"
              style={{ transform: `rotate(${compass.relativeQiblaDeg}deg)` }}
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2.5C12.35 2.5 12.68 2.7 12.84 3.02L20.1 19.3C20.42 20.02 19.65 20.75 18.96 20.38L12.45 16.9C12.17 16.75 11.83 16.75 11.55 16.9L5.04 20.38C4.35 20.75 3.58 20.02 3.9 19.3L11.16 3.02C11.32 2.7 11.65 2.5 12 2.5Z" />
            </svg>
          </div>
        </div>
      </div>

      {/* Minimal Direction Headline & Borderless Telemetry */}
      <div className="w-full flex flex-col items-center gap-0.5 mt-0.5 px-2">
        <div
          data-testid="qibla-direction-status"
          className={cn(
            'px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 nx-tabular text-[var(--nx-ink)]',
            compass.isAligned
              ? 'bg-[var(--nx-surface)]/85 border border-[var(--nx-hairline-strong)] shadow-xs'
              : 'bg-transparent'
          )}
        >
          {compass.isAligned ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
          ) : (
            <Compass className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-75 shrink-0" />
          )}
          <span>{guidanceText}</span>
        </div>

        <span
          data-testid="qibla-mode-badge"
          className="inline-flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-[var(--nx-ink)] opacity-70 nx-tabular px-2"
        >
          <span
            className={cn(
              'w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0',
              compass.mode === 'sensor' && 'animate-pulse'
            )}
            aria-hidden="true"
          />
          <span>
            {compass.mode === 'sensor'
              ? isAr
                ? `بوصلة حية • ${compass.effectiveHeadingDeg}° ${facingCardinal.hintAr}`
                : `Kompas Live • ${compass.effectiveHeadingDeg}° ${facingCardinal.hintId}`
              : isAr
                ? `وضع الشمال (${compass.effectiveHeadingDeg}°)`
                : compass.effectiveHeadingDeg === 0
                  ? 'Mode Utara (U = 0°)'
                  : `Simulasi Hadap ${compass.effectiveHeadingDeg}° (${facingCardinal.hintId})`}
          </span>
        </span>
      </div>

      {/* Sensor Calibration or Tilt Hint */}
      {compass.mode === 'sensor' && (!compass.isFlat || compass.needsCalibration) && (
        <p className="mt-1 text-[11px] text-[var(--nx-ink)] opacity-85 px-3">
          {!compass.isFlat
            ? isAr
              ? 'أمسك الهاتف بشكل أفقي للحصول على دقة أفضل'
              : 'Pegang ponsel mendatar agar pembacaan kompas akurat.'
            : isAr
              ? 'حرّك الهاتف على شكل الرقم 8 لمعايرة البوصلة'
              : 'Gerakkan ponsel membentuk angka 8 untuk kalibrasi kompas.'}
        </p>
      )}

      {/* Unboxed Astronomical Sun / North Sighting Line */}
      <div
        data-testid="qibla-solar-guide"
        className="mt-0.5 px-2 text-[11px] leading-snug text-[var(--nx-ink)] opacity-75 inline-flex items-center justify-center gap-1.5 max-w-full text-center nx-tabular"
      >
        {solarPos.isDaylight ? (
          <>
            <Sun className="w-3 h-3 text-[var(--nx-ink)] shrink-0 opacity-85" />
            <span>
              {Math.abs(sunToQiblaDelta) <= 4
                ? isAr
                  ? `الشمس الآن (${solarPos.azimuthDegrees}°) باتجاه القبلة!`
                  : `Matahari (${solarPos.azimuthDegrees}°) searah Kiblat!`
                : isAr
                  ? `الشمس في ${solarPos.azimuthDegrees}° (${solarPos.cardinalAr}) • القبلة ${Math.abs(sunToQiblaDelta)}° ${sunToQiblaDelta > 0 ? 'يمين' : 'يسار'}`
                  : `Matahari di ${solarPos.azimuthDegrees}° (${solarPos.cardinalId}) • Kiblat ${Math.abs(sunToQiblaDelta)}° ${sunToQiblaDelta > 0 ? 'kanan' : 'kiri'}`}
            </span>
          </>
        ) : (
          <>
            <Moon className="w-3 h-3 text-[var(--nx-ink)] shrink-0 opacity-85" />
            <span>
              {isAr
                ? `دليل الشمال (${qiblaInfo.bearingDegrees}°)`
                : `Panduan Utara (U) ke ${qiblaInfo.bearingDegrees}°`}
            </span>
          </>
        )}
      </div>

      {/* Unified Minimal Segmented Action Capsule: GPS Sync + Sensor Permission + Manual Dial */}
      <div
        data-testid="qibla-action-bar"
        className="mt-2 inline-flex flex-wrap items-center justify-center gap-0.5 p-0.5 rounded-full bg-[var(--nx-surface)]/45 border border-[var(--nx-hairline)]"
      >
        <button
          type="button"
          data-testid="btn-qibla-gps-sync"
          onClick={handleQuickGpsSync}
          disabled={isSyncingGps}
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-medium text-[var(--nx-ink)] opacity-85 hover:opacity-100 hover:bg-[var(--nx-surface)]/70 active:scale-[0.98] transition-all cursor-pointer"
        >
          {isSyncingGps ? (
            <Loader2 className="w-3 h-3 animate-spin text-[var(--nx-ink)]" />
          ) : (
            <Crosshair className="w-3 h-3 text-[var(--nx-ink)]" />
          )}
          <span>{isAr ? 'تحديد GPS' : 'Perbarui GPS'}</span>
        </button>

        {compass.needsPermission && (
          <button
            type="button"
            data-testid="btn-enable-compass-sensor"
            onClick={() => void compass.requestCompassPermission()}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-medium text-[var(--nx-ink)] opacity-85 hover:opacity-100 hover:bg-[var(--nx-surface)]/70 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Navigation className="w-3 h-3" />
            <span>{isAr ? 'البوصلة' : 'Sensor Kompas'}</span>
          </button>
        )}

        {compass.mode === 'sensor' ? (
          <button
            type="button"
            data-testid="btn-toggle-manual-compass"
            onClick={() => {
              compass.setMode('manual');
              setShowManualDial(true);
            }}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-medium text-[var(--nx-ink)] opacity-85 hover:opacity-100 hover:bg-[var(--nx-surface)]/70 active:scale-[0.98] transition-all cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{isAr ? 'يدوي' : 'Putar Manual'}</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="btn-toggle-manual-dial"
            onClick={() => {
              if (compass.deviceHeadingDeg !== null) {
                compass.setMode('sensor');
                setShowManualDial(false);
              } else {
                setShowManualDial((prev) => !prev);
              }
            }}
            className={cn(
              'inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-medium text-[var(--nx-ink)] active:scale-[0.98] transition-all cursor-pointer',
              showManualDial
                ? 'bg-[var(--nx-surface)] shadow-xs opacity-100'
                : 'opacity-85 hover:opacity-100 hover:bg-[var(--nx-surface)]/70'
            )}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>
              {compass.deviceHeadingDeg !== null
                ? isAr
                  ? 'البوصلة الحية'
                  : 'Live Kompas'
                : isAr
                  ? 'توجيه يدوي'
                  : 'Atur Arah'}
            </span>
          </button>
        )}
      </div>

      {/* Interactive Facing Reference Panel for Desktop / No-Magnetometer Devices */}
      {showManualDial && compass.mode === 'manual' && (
        <div
          data-testid="qibla-manual-dial-panel"
          className="w-full mt-2 p-2.5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-2"
        >
          <div className="flex flex-wrap items-center justify-center gap-1">
            {[
              { label: isAr ? 'شمال 0°' : 'Utara 0°', deg: 0 },
              { label: isAr ? 'شرق 90°' : 'Timur 90°', deg: 90 },
              { label: isAr ? 'جنوب 180°' : 'Selatan 180°', deg: 180 },
              { label: isAr ? 'غرب 270°' : 'Barat 270°', deg: 270 },
            ].map((preset) => (
              <button
                key={preset.deg}
                type="button"
                onClick={() => compass.setManualFacingDeg(preset.deg)}
                className={cn(
                  'px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors',
                  compass.manualFacingDeg === preset.deg
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)]'
                    : 'bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)] hover:opacity-80'
                )}
              >
                {preset.label}
              </button>
            ))}
            {solarPos.isDaylight && (
              <button
                type="button"
                data-testid="btn-align-facing-sun"
                onClick={() => compass.setManualFacingDeg(solarPos.azimuthDegrees)}
                className={cn(
                  'px-2.5 py-1 rounded-full text-[11px] font-medium border inline-flex items-center gap-1 cursor-pointer transition-colors',
                  compass.manualFacingDeg === solarPos.azimuthDegrees
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)]'
                    : 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)]'
                )}
              >
                <Sun className="w-3 h-3" />
                <span>{isAr ? 'اتجاه الشمس' : `Matahari ${solarPos.azimuthDegrees}°`}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => compass.setManualFacingDeg(0)}
              title={isAr ? 'إعادة تعيين للشمال' : 'Reset Utara'}
              className="p-1 rounded-full text-[var(--nx-ink)] hover:opacity-80 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 px-1">
            <span className="text-[11px] text-[var(--nx-ink)] w-12 text-start nx-tabular">
              {normalizeDegrees(compass.manualFacingDeg)}°
            </span>
            <input
              type="range"
              min={0}
              max={359}
              value={compass.manualFacingDeg}
              onChange={(e) => compass.setManualFacingDeg(Number(e.target.value))}
              aria-label={isAr ? 'تعديل زاوية الاتجاه يدوياً' : 'Atur arah hadap kompas'}
              data-testid="qibla-manual-slider"
              className="flex-1 accent-[var(--nx-ink)] cursor-pointer"
            />
            <button
              type="button"
              onClick={onOpenLocationModal}
              className="text-[11px] font-medium text-[var(--nx-ink)] hover:underline shrink-0 cursor-pointer"
            >
              {isAr ? 'تغيير المدينة' : 'Pilih Kota'}
            </button>
          </div>
        </div>
      )}

      {compass.permissionState === 'denied' && (
        <p className="mt-1.5 text-[11px] text-[var(--nx-ink)]">
          {isAr
            ? 'تم رفض إذن مستشعر الاتجاه. استخدم التوجيه اليدوي أو دليل الشمس أعلاه.'
            : 'Izin sensor gerak ditolak browser. Gunakan panduan Matahari atau Atur Arah Hadap.'}
        </p>
      )}

      {gpsStatusMsg && (
        <p
          data-testid="qibla-gps-status"
          className="mt-1.5 text-[11px] text-[var(--nx-ink)] nx-tabular"
        >
          {gpsStatusMsg}
        </p>
      )}
    </div>
  );
}
