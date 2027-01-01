// Device Integrations: Xiaomi Smart Scale (Web Bluetooth + Zepp Life / Mi Fitness CSV)
// and Garmin Watch (Garmin Connect CSV + garmin_sync.py JSON)
import { todayISO } from './store.js';

// --- 1. Xiaomi Mi Scale / Mi Body Composition Scale 2 via Web Bluetooth ---
// Standard GATT Body Composition (0x181B) & Weight Scale (0x181D) services
export function isWebBluetoothSupported() {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

/**
 * Estimates Body Fat % from weight, height, age, sex, and bio-impedance (Xiaomi Mi Scale 2 algorithm).
 */
function estimateXiaomiBodyFat(weightKg, heightCm, age, sex, impedance) {
  if (!impedance || impedance <= 0 || impedance >= 3000) return null;
  let lbm = (heightCm * 9.058 / 100) * (heightCm / 100);
  lbm += weightKg * 0.32 + 12.226;
  lbm -= impedance * 0.0068;
  lbm -= age * 0.0542;

  let coeff = 1.0;
  if (sex === 'female') {
    if (age <= 49) coeff = 9.25;
    else coeff = 7.25;
  } else {
    if (weightKg < 61) coeff = 0.98;
  }
  const fatPct = (1.0 - ((lbm - coeff) / weightKg)) * 100;
  if (isNaN(fatPct) || fatPct < 4 || fatPct > 65) return null;
  return Math.round(fatPct * 10) / 10;
}

/**
 * Connects to a Xiaomi Smart Scale over Web Bluetooth and listens for a stabilized reading.
 * Resolves with { date, weightKg, bodyFatPct, impedance, source }.
 */
export async function connectXiaomiScaleBLE(profile, onStatus) {
  if (!isWebBluetoothSupported()) {
    throw new Error('Web Bluetooth is not supported in this browser. Use Chrome/Edge on Android or Desktop, or import a Zepp Life / Mi Fitness CSV.');
  }
  onStatus?.('Scanning for Xiaomi / Mi Scale… Step onto the scale now.');
  const device = await navigator.bluetooth.requestDevice({
    filters: [
      { namePrefix: 'MIBCS' },
      { namePrefix: 'MIBFS' },
      { namePrefix: 'MI_SCALE' },
      { namePrefix: 'XMTZC' },
      { services: [0x181b] },
      { services: [0x181d] }
    ],
    optionalServices: [0x181b, 0x181d]
  });

  onStatus?.(`Connecting to ${device.name || 'Xiaomi Scale'}…`);
  const server = await device.gatt.connect();

  let char = null;
  let isBodyComp = false;
  try {
    const svc = await server.getPrimaryService(0x181b);
    char = await svc.getCharacteristic(0x2a9c);
    isBodyComp = true;
  } catch {
    const svc = await server.getPrimaryService(0x181d);
    char = await svc.getCharacteristic(0x2a9d);
  }

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      try { device.gatt.disconnect(); } catch {}
      reject(new Error('Timed out waiting for a stabilized reading. Step on the scale barefoot and try again.'));
    }, 35000);

    const handleNotification = (event) => {
      const dv = event.target.value;
      if (!dv || dv.byteLength < 3) return;

      if (isBodyComp && dv.byteLength >= 13) {
        const ctrlByte0 = dv.getUint8(0);
        const ctrlByte1 = dv.getUint8(1);
        const isStabilized = (ctrlByte1 & (1 << 5)) !== 0;
        const hasImpedance = (ctrlByte1 & (1 << 1)) !== 0;
        const isLbs = (ctrlByte0 & 0x01) !== 0;
        const rawWeight = dv.getUint16(11, true);
        const weightKg = isLbs ? (rawWeight * 0.01) * 0.453592 : rawWeight / 200;
        const impedance = hasImpedance ? dv.getUint16(9, true) : 0;

        onStatus?.(`Reading: ${weightKg.toFixed(1)} kg${isStabilized ? ' (locked!)' : '…'}`);
        if (isStabilized && weightKg > 20 && weightKg < 250) {
          clearTimeout(timeout);
          char.removeEventListener('characteristicvaluechanged', handleNotification);
          try { device.gatt.disconnect(); } catch {}
          const bodyFatPct = estimateXiaomiBodyFat(weightKg, profile.heightCm || 175, profile.age || 30, profile.sex || 'male', impedance);
          resolve({
            date: todayISO(),
            weightKg: Math.round(weightKg * 10) / 10,
            bodyFatPct,
            source: 'Xiaomi BLE'
          });
        }
      } else {
        // Weight Scale Service 0x2A9D
        const flags = dv.getUint8(0);
        const isLbs = (flags & 0x01) !== 0;
        const isStabilized = (flags & (1 << 5)) !== 0 || dv.byteLength >= 3;
        const rawWeight = dv.getUint16(1, true);
        const weightKg = isLbs ? (rawWeight * 0.01) * 0.453592 : rawWeight / 200;
        if (isStabilized && weightKg > 20 && weightKg < 250) {
          clearTimeout(timeout);
          char.removeEventListener('characteristicvaluechanged', handleNotification);
          try { device.gatt.disconnect(); } catch {}
          resolve({
            date: todayISO(),
            weightKg: Math.round(weightKg * 10) / 10,
            bodyFatPct: null,
            source: 'Xiaomi BLE'
          });
        }
      }
    };

    char.addEventListener('characteristicvaluechanged', handleNotification);
    char.startNotifications().catch((err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

// --- 2. Generic CSV Parser ---
function parseCSVRows(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const splitLine = (line) => {
    const result = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    result.push(cur.trim());
    return result;
  };
  const headers = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = cols[i] ?? '';
    });
    return obj;
  });
}

function normalizeDate(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = trimmed.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  // Unix timestamp (seconds or ms)
  if (/^\d{10,13}$/.test(trimmed)) {
    const ms = trimmed.length === 10 ? Number(trimmed) * 1000 : Number(trimmed);
    const dt = new Date(ms);
    if (!isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return null;
}

function parseNumber(val) {
  if (val === undefined || val === null || val === '') return null;
  const cleaned = String(val).replace(/,/g, '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return isNaN(n) ? null : n;
}

// --- 3. Xiaomi Zepp Life / Mi Fitness CSV & JSON Importer ---
export function parseXiaomiExport(text) {
  const trimmed = text.trim();
  const entries = [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = JSON.parse(trimmed);
    const arr = Array.isArray(json) ? json : (json.weighIns || json.data || json.body || []);
    arr.forEach((row) => {
      const date = normalizeDate(row.date || row.time || row.timestamp);
      const weightKg = parseNumber(row.weightKg ?? row.weight);
      const bodyFatPct = parseNumber(row.bodyFatPct ?? row.fatRate ?? row.bodyFat ?? row.fat);
      const muscleKg = parseNumber(row.muscleKg ?? row.muscle ?? row.muscleRate);
      if (date && weightKg && weightKg > 20 && weightKg < 250) {
        entries.push({ date, weightKg: Math.round(weightKg * 10) / 10, bodyFatPct, muscleKg, source: 'Xiaomi Import' });
      }
    });
    return entries;
  }

  const rows = parseCSVRows(text);
  rows.forEach((r) => {
    const date = normalizeDate(r.time || r.date || r.timestamp || r.datetime);
    const weightKg = parseNumber(r.weight || r.weightkg);
    const bodyFatPct = parseNumber(r.fatrate || r.bodyfat || r.bodyfatpct || r.fat || r.bodyfatpercentage);
    const muscleKg = parseNumber(r.muscle || r.musclemass || r.musclekg);
    if (date && weightKg && weightKg > 20 && weightKg < 250) {
      entries.push({
        date,
        weightKg: Math.round(weightKg * 10) / 10,
        bodyFatPct: bodyFatPct && bodyFatPct > 2 && bodyFatPct < 70 ? Math.round(bodyFatPct * 10) / 10 : null,
        muscleKg: muscleKg && muscleKg > 10 && muscleKg < 120 ? Math.round(muscleKg * 10) / 10 : null,
        source: 'Xiaomi CSV'
      });
    }
  });
  return entries;
}

// --- 4. Garmin Connect CSV & JSON Importer (Steps & Calories Burned) ---
export function parseGarminExport(text) {
  const trimmed = text.trim();
  const entries = [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = JSON.parse(trimmed);
    const arr = Array.isArray(json) ? json : (json.days || json.activityLogs || json.data || []);
    arr.forEach((row) => {
      const date = normalizeDate(row.date || row.calendarDate || row.day);
      if (!date) return;
      entries.push({
        date,
        steps: parseNumber(row.steps ?? row.totalSteps) ?? 0,
        activeCalories: parseNumber(row.activeCalories ?? row.activeKilocalories) ?? 0,
        totalCalories: parseNumber(row.totalCalories ?? row.totalKilocalories) ?? 0,
        restingHr: parseNumber(row.restingHr ?? row.restingHeartRate),
        source: 'Garmin Sync'
      });
    });
    return entries;
  }

  const rows = parseCSVRows(text);
  rows.forEach((r) => {
    const date = normalizeDate(r.date || r.calendardate || r.day || r.time);
    if (!date) return;
    const steps = parseNumber(r.steps || r.actual || r.totalsteps || r.stepcount);
    const activeCalories = parseNumber(r.activecalories || r.activekilocalories || r.calories || r.burned);
    const totalCalories = parseNumber(r.totalcalories || r.totalkilocalories);
    const restingHr = parseNumber(r.restinghr || r.restingheartrate || r.rhr);
    if (steps !== null || activeCalories !== null || totalCalories !== null) {
      entries.push({
        date,
        steps: steps ?? 0,
        activeCalories: activeCalories ?? 0,
        totalCalories: totalCalories ?? 0,
        restingHr,
        source: 'Garmin CSV'
      });
    }
  });
  return entries;
}
