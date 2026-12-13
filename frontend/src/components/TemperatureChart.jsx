import { useState } from 'react';

export function TemperatureChart({ dayData, readingsPayload, loading }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (loading) {
    return (
      <div className="glass-card panel-card">
        <h2 className="panel-title">Temperature Log — Day {dayData?.day}</h2>
        <div className="loading-box">Loading logger readings...</div>
      </div>
    );
  }

  const readings = readingsPayload?.readings || [];
  const safeMin = readingsPayload?.safe_min ?? 2.0;
  const safeMax = readingsPayload?.safe_max ?? 8.0;

  if (readings.length === 0) {
    return (
      <div className="glass-card panel-card">
        <div className="panel-header">
          <h2 className="panel-title">
            Temperature Log — Day {dayData?.day} ({dayData?.date})
          </h2>
          <span className="cb-badge cb-badge--provisional">Provisional</span>
        </div>
        <div className="empty-chart-box">
          <p style={{ fontWeight: 600, fontSize: '1.05rem', marginBottom: 6, color: '#ffe8b3' }}>
            No logger readings synced yet
          </p>
          <p style={{ color: 'var(--text-soft)', fontSize: '0.94rem' }}>
            Safe band is {safeMin.toFixed(1)} °C to {safeMax.toFixed(1)} °C.
            Provisional days are billed at the in-range rate until logger backfill or dispute.
          </p>
        </div>
      </div>
    );
  }

  const width = 680;
  const height = 286;
  const padLeft = 56;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const temps = readings.map((r) => r.temp_c);
  const minY = Math.min(0, Math.floor(Math.min(...temps) - 1));
  const maxY = Math.max(14, Math.ceil(Math.max(...temps) + 1));

  const xFor = (i) =>
    padLeft + (readings.length === 1 ? plotW / 2 : (i / (readings.length - 1)) * plotW);
  const yFor = (temp) =>
    padTop + ((maxY - temp) / (maxY - minY)) * plotH;

  const safeTopY = yFor(safeMax);
  const safeBottomY = yFor(safeMin);

  const outWindows = [];
  let spanStart = null;
  readings.forEach((r, i) => {
    const isOut = r.temp_c < safeMin || r.temp_c > safeMax;
    if (isOut && spanStart === null) {
      spanStart = i;
    } else if (!isOut && spanStart !== null) {
      outWindows.push([spanStart, i - 1]);
      spanStart = null;
    }
  });
  if (spanStart !== null) {
    outWindows.push([spanStart, readings.length - 1]);
  }

  const polylinePoints = readings
    .map((r, i) => `${xFor(i).toFixed(1)},${yFor(r.temp_c).toFixed(1)}`)
    .join(' ');

  const outReadings = readings.filter(
    (r) => r.temp_c < safeMin || r.temp_c > safeMax
  );
  const aboveCount = outReadings.filter((r) => r.temp_c > safeMax).length;
  const belowCount = outReadings.filter((r) => r.temp_c < safeMin).length;
  const startWindow = outReadings[0]?.t.slice(11, 16);
  const endWindow = outReadings[outReadings.length - 1]?.t.slice(11, 16);
  const peakTemp =
    outReadings.length > 0
      ? aboveCount >= belowCount
        ? Math.max(...outReadings.map((r) => r.temp_c))
        : Math.min(...outReadings.map((r) => r.temp_c))
      : null;

  let summaryText = 'All readings in range';
  if (outReadings.length > 0) {
    const dir =
      belowCount === 0
        ? `above ${safeMax.toFixed(1)} °C`
        : aboveCount === 0
          ? `below ${safeMin.toFixed(1)} °C`
          : `outside ${safeMin.toFixed(1)}–${safeMax.toFixed(1)} °C`;
    const plural = outReadings.length === 1 ? 'reading' : 'readings';
    summaryText = `${outReadings.length} ${plural} ${dir}, ${startWindow}–${endWindow}, peak ${peakTemp.toFixed(1)} °C`;
  }

  const hovered = hoveredIdx !== null ? readings[hoveredIdx] : null;
  const yTicks = [minY, safeMin, 5, safeMax, maxY].filter(
    (v, idx, arr) => arr.indexOf(v) === idx
  );

  return (
    <div className="glass-card panel-card">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            Temperature Log — Day {dayData?.day} ({dayData?.date})
          </h2>
          <p style={{ color: 'var(--text-soft)', fontSize: '0.88rem', marginTop: 3 }}>
            Safe band: <strong>{safeMin.toFixed(1)}–{safeMax.toFixed(1)} °C</strong> &middot;{' '}
            {readings.length} readings (30-min intervals)
          </p>
        </div>
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-dot safe" /> Safe
          </span>
          <span className="legend-item">
            <span className="legend-dot out" /> Out of range
          </span>
        </div>
      </div>

      <div className="chart-wrap">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="temp-svg"
          role="img"
          aria-label={`Temperature chart for day ${dayData?.day}`}
        >
          {/* Safe 2-8 C band in translucent mint */}
          <rect
            x={padLeft}
            y={safeTopY}
            width={plotW}
            height={Math.max(0, safeBottomY - safeTopY)}
            fill="rgba(94, 230, 168, 0.16)"
          />

          {/* Out-of-range time window shading in translucent rose */}
          {outWindows.map(([startIdx, endIdx]) => {
            const x1 = xFor(Math.max(0, startIdx - 0.35));
            const x2 = xFor(Math.min(readings.length - 1, endIdx + 0.35));
            return (
              <rect
                key={`${startIdx}-${endIdx}`}
                x={x1}
                y={padTop}
                width={Math.max(8, x2 - x1)}
                height={plotH}
                fill="rgba(246, 71, 99, 0.24)"
              />
            );
          })}

          {/* Horizontal grid & Y labels */}
          {yTicks.map((val) => {
            const y = yFor(val);
            const isBound = val === safeMin || val === safeMax;
            return (
              <g key={val}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={isBound ? 'rgba(94, 230, 168, 0.7)' : 'rgba(255, 255, 255, 0.12)'}
                  strokeWidth={isBound ? 1.5 : 1}
                  strokeDasharray={isBound ? '5 4' : undefined}
                />
                <text
                  x={padLeft - 8}
                  y={y + 5}
                  textAnchor="end"
                  fontSize="13"
                  fontWeight={isBound ? '700' : '500'}
                  fill={isBound ? '#b9f7dc' : 'rgba(255, 255, 255, 0.82)'}
                >
                  {val}°C
                </text>
              </g>
            );
          })}

          {/* X-axis time labels */}
          {[0, 12, 24, 36, readings.length - 1].map((idx) => {
            if (idx < 0 || idx >= readings.length) return null;
            const x = xFor(idx);
            const label = readings[idx].t.slice(11, 16);
            return (
              <text
                key={idx}
                x={x}
                y={height - 10}
                textAnchor="middle"
                fontSize="13"
                fill="rgba(255, 255, 255, 0.82)"
              >
                {label}
              </text>
            );
          })}

          {/* Temperature line */}
          <polyline
            fill="none"
            stroke="#e8e0fb"
            strokeWidth="2.4"
            points={polylinePoints}
          />

          {/* Data points */}
          {readings.map((r, i) => {
            const out = r.temp_c < safeMin || r.temp_c > safeMax;
            const cx = xFor(i);
            const cy = yFor(r.temp_c);
            const isHovered = hoveredIdx === i;
            return (
              <circle
                key={r.t}
                cx={cx}
                cy={cy}
                r={isHovered ? 6.5 : out ? 4.8 : 3.2}
                fill={out ? '#F64763' : '#5EE6A8'}
                stroke="#1a0b3d"
                strokeWidth="1.2"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>
      </div>

      <div className="chart-readout">
        <span style={{ color: outReadings.length > 0 ? '#ffd0d8' : '#b9f7dc', fontWeight: 600 }}>
          {summaryText}
        </span>
        {hovered && (
          <span style={{ marginLeft: 14, color: 'var(--text-soft)' }}>
            &middot; {hovered.t.slice(11, 16)} UTC: <strong>{hovered.temp_c.toFixed(1)} °C</strong>
          </span>
        )}
      </div>
    </div>
  );
}
