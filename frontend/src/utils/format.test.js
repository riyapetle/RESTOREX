/**
 * src/utils/format.test.js — the display helpers every page renders through.
 * The rule they must keep: a missing value renders as a visible "—", never as
 * "NaN", "undefined" or a misleading 0, and RTO/RPO minutes always read as time.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  DASH, formatDate, formatDateTime, formatRelative, formatMinutes, formatNumber,
  formatScore, formatPercent, formatRatio, formatDelta, oneLine, shortId,
} from './format.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('formatDate / formatDateTime', () => {
  it('prints day-month-year in en-GB order', () => {
    expect(formatDate(new Date(2026, 2, 12))).toBe('12 Mar 2026');
  });

  it('adds a 24-hour time to the date', () => {
    expect(formatDateTime(new Date(2026, 2, 12, 14, 5))).toBe('12 Mar 2026, 14:05');
  });

  it('shows the placeholder instead of "Invalid Date"', () => {
    [null, undefined, '', 'not a date', NaN].forEach((v) => {
      expect(formatDate(v)).toBe(DASH);
      expect(formatDateTime(v)).toBe(DASH);
    });
  });
});

describe('formatRelative', () => {
  const NOW = new Date(2026, 2, 12, 12, 0, 0);

  const ago = (ms) => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    return formatRelative(new Date(NOW.getTime() - ms));
  };

  it('collapses anything under 45 seconds to "just now"', () => {
    expect(ago(20 * 1000)).toBe('just now');
  });

  it('steps through minutes, hours, days, months and years', () => {
    expect(ago(10 * 60 * 1000)).toBe('10 min ago');
    expect(ago(3 * 60 * 60 * 1000)).toBe('3 h ago');
    expect(ago(5 * 24 * 60 * 60 * 1000)).toBe('5 d ago');
    expect(ago(60 * 24 * 60 * 60 * 1000)).toBe('2 mo ago');
    expect(ago(400 * 24 * 60 * 60 * 1000)).toBe('1 y ago');
  });

  it('never renders a future or absent timestamp as a number', () => {
    expect(formatRelative(null)).toBe(DASH);
    expect(formatRelative('nope')).toBe(DASH);
  });
});

describe('formatMinutes — RTO/RPO are stored as minutes', () => {
  it('scales from minutes to hours to days', () => {
    expect(formatMinutes(0)).toBe('0 min');
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(125)).toBe('2 h 05 m');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(1500)).toBe('1 d 1 h');
    expect(formatMinutes(10080)).toBe('7 d'); // the backend maximum
  });

  it('keeps a negative delta visibly negative', () => {
    expect(formatMinutes(-30)).toBe('−30 min');
  });

  it('shows the placeholder for anything that is not a number', () => {
    [null, undefined, '', 'abc', NaN].forEach((v) => {
      expect(formatMinutes(v)).toBe(DASH);
    });
  });

  it('rounds a fractional value instead of printing decimals', () => {
    expect(formatMinutes(30.4)).toBe('30 min');
  });
});

describe('formatScore / formatPercent / formatNumber / formatRatio', () => {
  it('renders a readiness score without inventing a zero for "never scored"', () => {
    expect(formatScore(100)).toBe('100');
    expect(formatScore(87.5)).toBe('87.5');
    expect(formatScore(null)).toBe(DASH);
    expect(formatScore(undefined)).toBe(DASH);
  });

  it('turns a 0-1 fraction into a percentage', () => {
    expect(formatPercent(0.62)).toBe('62%');
    expect(formatPercent(0.6234, 1)).toBe('62.3%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(null)).toBe(DASH);
  });

  it('groups large numbers in en-GB style with fixed decimals', () => {
    expect(formatNumber(1234)).toBe('1,234');
    expect(formatNumber(1234.567, 1)).toBe('1,234.6');
    expect(formatNumber(0)).toBe('0'); // a real zero is not the placeholder
    expect(formatNumber(null)).toBe(DASH);
  });

  it('prints a checklist ratio, or the placeholder when the total is unknown', () => {
    expect(formatRatio(3, 6)).toBe('3 of 6');
    expect(formatRatio(0, 0)).toBe('0 of 0');
    expect(formatRatio(2, null)).toBe(DASH);
  });
});

describe('formatDelta — RTO/RPO overshoot', () => {
  it('calls an exact hit "on target" rather than "+0 min"', () => {
    expect(formatDelta(0)).toBe('on target');
  });

  it('signs the overshoot and the slack', () => {
    expect(formatDelta(18)).toBe('+18 min');
    expect(formatDelta(61)).toBe('+1 h 01 m');
    expect(formatDelta(-30)).toBe('−30 min');
  });

  it('holds the placeholder when the timing was never recorded', () => {
    expect(formatDelta(null)).toBe(DASH);
  });
});

describe('oneLine / shortId', () => {
  it('flattens newlines and runs of whitespace', () => {
    expect(oneLine('alert  fired\nthen restored')).toBe('alert fired then restored');
    expect(oneLine('')).toBe('');
    expect(oneLine(null)).toBe('');
  });

  it('truncates with an ellipsis instead of overflowing a tooltip', () => {
    const out = oneLine('x'.repeat(20), 10);
    expect(out).toHaveLength(10);
    expect(out.endsWith('…')).toBe(true);
  });

  it('shortens a Mongo id to its last characters', () => {
    expect(shortId('64b7f0abcdef123456')).toBe('123456');
    expect(shortId('')).toBe(DASH);
    expect(shortId(null)).toBe(DASH);
  });
});
