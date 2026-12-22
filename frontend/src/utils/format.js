/**
 * utils/format.js — display helpers. Every value here is derived from an API
 * field; nothing in this file invents data. Each function handles null/NaN
 * with a visible placeholder so a missing field never renders as "NaN" or a
 * silent zero.
 */

export const DASH = '—';

const DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric',
});
const TIME_FMT = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', hour12: false,
});

function asDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "12 Mar 2026" */
export function formatDate(value) {
  const d = asDate(value);
  return d ? DATE_FMT.format(d) : DASH;
}

/** "12 Mar 2026, 14:05" */
export function formatDateTime(value) {
  const d = asDate(value);
  return d ? `${DATE_FMT.format(d)}, ${TIME_FMT.format(d)}` : DASH;
}

/** "3 min ago" / "2 h ago" — for activity feeds and "last drill". */
export function formatRelative(value) {
  const d = asDate(value);
  if (!d) return DASH;
  const secs = Math.round((Date.now() - d.getTime()) / 1000);
  if (secs < 45) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} mo ago`;
  return `${Math.round(months / 12)} y ago`;
}

/**
 * Minutes → "45 min" / "2 h 05 m" / "3 d 4 h". RTO/RPO are stored in minutes
 * (0–10080), so everything above a day is shown in days + hours.
 */
export function formatMinutes(minutes) {
  if (minutes == null || minutes === '' || Number.isNaN(Number(minutes))) return DASH;
  const total = Math.round(Number(minutes));
  if (total === 0) return '0 min';
  const negative = total < 0;
  const abs = Math.abs(total);
  let out;
  if (abs < 60) out = `${abs} min`;
  else if (abs < 1440) {
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    out = m ? `${h} h ${String(m).padStart(2, '0')} m` : `${h} h`;
  } else {
    const d = Math.floor(abs / 1440);
    const h = Math.round((abs % 1440) / 60);
    out = h ? `${d} d ${h} h` : `${d} d`;
  }
  return negative ? `−${out}` : out;
}

/** Plain numeric render with a fixed number of decimals. */
export function formatNumber(value, decimals = 0) {
  if (value == null || value === '' || Number.isNaN(Number(value))) return DASH;
  return Number(value).toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Readiness score out of 100 — null means "never scored", not zero. */
export function formatScore(score) {
  if (score == null || Number.isNaN(Number(score))) return DASH;
  const n = Number(score);
  return `${Number.isInteger(n) ? n : n.toFixed(1)}`;
}

/** 0–1 fraction → "62%" */
export function formatPercent(fraction, decimals = 0) {
  if (fraction == null || fraction === '' || Number.isNaN(Number(fraction))) return DASH;
  return `${(Number(fraction) * 100).toFixed(decimals)}%`;
}

/** "3 of 6" with a safe fallback when the total is unknown. */
export function formatRatio(done, total) {
  if (done == null || total == null) return DASH;
  return `${done} of ${total}`;
}

/** Signed delta for RTO/RPO comparisons: "+18 min over target". */
export function formatDelta(minutes) {
  if (minutes == null || Number.isNaN(Number(minutes))) return DASH;
  const n = Number(minutes);
  if (n === 0) return 'on target';
  return `${n > 0 ? '+' : '−'}${formatMinutes(Math.abs(n))}`;
}

/** Collapse whitespace for labels/tooltips that may hold newlines. */
export function oneLine(text, max = 160) {
  if (!text) return '';
  const flat = String(text).replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Suffix-safe id shortener for table columns (Mongo ObjectIds). */
export function shortId(id) {
  return id ? String(id).slice(-6) : DASH;
}
