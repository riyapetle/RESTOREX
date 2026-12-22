/**
 * components/ScoreRing.jsx — Recovery Readiness Score as a ring. The arc is the
 * live average from GET /analytics/overview (drills with a stored official
 * score only); `null` renders a dashed ring labelled "Not tested yet" rather
 * than a 0, because no score means no evidence, not a failed drill.
 */
import { scoreTone } from '../utils/constants.js';
import { formatScore } from '../utils/format.js';

const STROKE = {
  ok: 'var(--color-ok)',
  warn: 'var(--color-warn)',
  fail: 'var(--color-fail)',
  info: 'var(--color-faint)',
};

export default function ScoreRing({ score, size = 168, label = 'Readiness score', sublabel }) {
  const radius = (size - 18) / 2;
  const circumference = 2 * Math.PI * radius;
  const numeric = score == null ? null : Math.max(0, Math.min(100, Number(score)));
  const tone = scoreTone(numeric);
  const dash = numeric == null ? 0 : (numeric / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-2">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`${label}: ${numeric == null ? 'not tested yet' : `${formatScore(numeric)} out of 100`}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-line)"
          strokeWidth="12"
          strokeDasharray={numeric == null ? '4 7' : undefined}
        />
        {numeric != null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={STROKE[tone]}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference - dash}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: 'stroke-dasharray 0.6s ease' }}
          />
        )}
        <text
          x="50%"
          y="46%"
          textAnchor="middle"
          fill={numeric == null ? 'var(--color-muted)' : STROKE[tone]}
          fontSize={size * 0.24}
          fontWeight="800"
        >
          {numeric == null ? '—' : formatScore(numeric)}
        </text>
        <text
          x="50%"
          y="60%"
          textAnchor="middle"
          fill="var(--color-faint)"
          fontSize={size * 0.075}
          fontWeight="600"
          letterSpacing="0.06em"
        >
          {numeric == null ? 'NOT TESTED' : 'OUT OF 100'}
        </text>
      </svg>
      <p className="text-xs font-semibold text-fog">{label}</p>
      {sublabel && <p className="max-w-[15rem] text-center text-[0.7rem] leading-snug text-muted">{sublabel}</p>}
    </div>
  );
}
