// Dependency-free responsive SVG charts for Weight, Body Fat, and Weekly Energy
import { daysBetween, formatShortDate } from './store.js';

export function renderWeightChart(weighIns, profile, showBodyFat = false) {
  const width = 620;
  const height = 230;
  const pad = { top: 20, right: 20, bottom: 32, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const sorted = [...weighIns].sort((a, b) => a.date.localeCompare(b.date));
  const earliestRecent = sorted.find((w) => daysBetween(w.date, profile.startDate) <= 14)?.date;
  const chartStartISO = earliestRecent && earliestRecent < profile.startDate ? earliestRecent : profile.startDate;
  const endISO = profile.targetDate;
  const totalDays = Math.max(14, daysBetween(chartStartISO, endISO));

  const startW = Number(profile.startWeightKg) || 82;
  const goalW = Number(profile.goalWeightKg) || 67;

  // Sustainable pace (~0.65 kg/week)
  const sprintDays = Math.max(14, daysBetween(profile.startDate, endISO));
  const sustainableEndW = Math.max(goalW, startW - (sprintDays / 7) * 0.65);

  const visibleWeighIns = sorted.filter((w) => w.date >= chartStartISO);
  const weights = visibleWeighIns.map((w) => w.weightKg);
  const allY = [startW, goalW, ...weights];
  const minY = Math.floor(Math.min(...allY) - 1.5);
  const maxY = Math.ceil(Math.max(...allY) + 1.5);

  const xScale = (iso) => {
    const d = Math.max(0, Math.min(totalDays, daysBetween(chartStartISO, iso)));
    return pad.left + (d / totalDays) * plotW;
  };

  const yScale = (val) => {
    const ratio = (val - minY) / Math.max(1, maxY - minY);
    return pad.top + plotH - ratio * plotH;
  };

  // Horizontal grid lines (4 ticks)
  const yTicks = [];
  const stepY = (maxY - minY) / 4;
  for (let i = 0; i <= 4; i++) {
    const val = minY + stepY * i;
    yTicks.push({ val: Math.round(val * 10) / 10, y: yScale(val) });
  }

  // Target 3-month trajectory line (from profile.startDate to profile.targetDate)
  const x0 = xScale(profile.startDate);
  const xLeft = pad.left;
  const xEnd = pad.left + plotW;
  const yStart = yScale(startW);
  const yGoal = yScale(goalW);
  const ySust = yScale(sustainableEndW);

  // Sustainable zone polygon between 0.5 kg/wk and 0.85 kg/wk
  const sustSlow = Math.max(goalW, startW - (sprintDays / 7) * 0.5);
  const sustFast = Math.max(goalW, startW - (sprintDays / 7) * 0.85);
  const zonePoints = `${x0},${yStart} ${xEnd},${yScale(sustFast)} ${xEnd},${yScale(sustSlow)}`;

  // Actual weigh-in polyline
  const actualCoords = visibleWeighIns.map((w) => ({
    x: xScale(w.date),
    y: yScale(w.weightKg),
    raw: w
  }));
  const actualPath = actualCoords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  // Optional Body Fat % line (scaled to secondary right axis)
  let bfSvg = '';
  if (showBodyFat) {
    const bfPoints = visibleWeighIns.filter((w) => w.bodyFatPct !== null && w.bodyFatPct !== undefined);
    if (bfPoints.length > 0) {
      const bfMin = Math.max(5, Math.floor(Math.min(...bfPoints.map((b) => b.bodyFatPct)) - 3));
      const bfMax = Math.ceil(Math.max(...bfPoints.map((b) => b.bodyFatPct)) + 3);
      const yBf = (v) => pad.top + plotH - ((v - bfMin) / Math.max(1, bfMax - bfMin)) * plotH;
      const bfPath = bfPoints.map((w, i) => `${i === 0 ? 'M' : 'L'} ${xScale(w.date).toFixed(1)} ${yBf(w.bodyFatPct).toFixed(1)}`).join(' ');
      bfSvg = `
        <path d="${bfPath}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="4 3" />
        ${bfPoints.map((w) => `<circle cx="${xScale(w.date).toFixed(1)}" cy="${yBf(w.bodyFatPct).toFixed(1)}" r="3.5" fill="#f59e0b"><title>${formatShortDate(w.date)}: ${w.bodyFatPct}% BF</title></circle>`).join('')}
      `;
    }
  }

  // X-axis labels (Start, Mid, Goal)
  const midDays = Math.round(totalDays / 2);
  const [sy, sm, sd] = chartStartISO.split('-').map(Number);
  const midDt = new Date(sy, sm - 1, sd + midDays);
  const midISO = `${midDt.getFullYear()}-${String(midDt.getMonth() + 1).padStart(2, '0')}-${String(midDt.getDate()).padStart(2, '0')}`;

  return `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Weight progress chart">
      <defs>
        <linearGradient id="sustZone" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#34d399" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#34d399" stop-opacity="0.16"/>
        </linearGradient>
      </defs>

      <!-- Grid -->
      ${yTicks.map((t) => `
        <line x1="${pad.left}" y1="${t.y.toFixed(1)}" x2="${xEnd}" y2="${t.y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3 3" />
        <text x="${pad.left - 8}" y="${(t.y + 4).toFixed(1)}" text-anchor="end" fill="var(--text-muted)" font-size="11">${t.val}kg</text>
      `).join('')}

      <!-- Sustainable fat-loss zone (0.5 - 0.85 kg/wk) -->
      <polygon points="${zonePoints}" fill="url(#sustZone)" />

      <!-- 3-Month Target Pace Line -->
      <line x1="${x0}" y1="${yStart.toFixed(1)}" x2="${xEnd}" y2="${yGoal.toFixed(1)}" stroke="#06b6d4" stroke-width="1.75" stroke-dasharray="6 4" opacity="0.85" />
      <text x="${xEnd - 6}" y="${(yGoal + 13).toFixed(1)}" text-anchor="end" fill="#06b6d4" font-size="10.5" font-weight="600">Goal ${goalW} kg</text>

      <!-- Sustainable pace label -->
      <text x="${xEnd - 4}" y="${(ySust - 4).toFixed(1)}" text-anchor="end" fill="#34d399" font-size="10" opacity="0.85">Sustainable zone</text>

      <!-- Actual Weigh-ins -->
      ${actualCoords.length > 1 ? `<path d="${actualPath}" fill="none" stroke="#34d399" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${actualCoords.map((p) => `
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#0b0f17" stroke="#34d399" stroke-width="2.5">
          <title>${formatShortDate(p.raw.date)}: ${p.raw.weightKg.toFixed(1)} kg${p.raw.bodyFatPct ? ` (${p.raw.bodyFatPct}% BF)` : ''}</title>
        </circle>
      `).join('')}

      ${bfSvg}

      <!-- X-axis dates -->
      <text x="${xLeft}" y="${height - 8}" text-anchor="start" fill="var(--text-muted)" font-size="11">${formatShortDate(chartStartISO)}</text>
      <text x="${(xLeft + xEnd) / 2}" y="${height - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${formatShortDate(midISO)}</text>
      <text x="${xEnd}" y="${height - 8}" text-anchor="end" fill="var(--text-muted)" font-size="11">${formatShortDate(endISO)}</text>
    </svg>
  `;
}

export function renderProgressRing(percent, color = '#34d399', size = 68, strokeWidth = 6, label = '') {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return `
    <div class="ring-wrap" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${strokeWidth}" />
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"
          stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"
          transform="rotate(-90 ${size / 2} ${size / 2})" />
      </svg>
      <span class="ring-label">${label}</span>
    </div>
  `;
}
