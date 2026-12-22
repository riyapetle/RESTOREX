/**
 * src/components/ScoreBreakdown.test.jsx — showing the Recovery Readiness Score
 * honestly. The API (backend/utils/recoveryScore.js, rubric v2) decides the
 * points; this component must not round them away, must keep RTO/RPO as separate
 * verdicts instead of folding them into the total, must flag a drill that is
 * still running as provisional, and must never turn "no score yet" into 0.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ScoreBreakdown from './ScoreBreakdown.jsx';

/** A trimmed real-shaped payload: total 62, backup half-scored, RPO missed. */
const breakdown = {
  version: 2,
  total: 62,
  maxTotal: 100,
  provisional: true,
  categories: [
    {
      key: 'backup',
      label: 'Backup restoration',
      maxPoints: 25,
      points: 15,
      awarded: ['Backup restored and referenced'],
      deducted: ['Integrity of the restore was never verified'],
    },
    {
      key: 'checklist',
      label: 'Checklist completion',
      maxPoints: 20,
      points: 20,
      awarded: ['All 6 checklist steps completed'],
      deducted: [],
    },
  ],
  rto: { result: 'Passed', targetMinutes: 60, actualMinutes: 42 },
  rpo: { result: 'Failed', targetMinutes: 15, actualMinutes: 40 },
  missingEvidence: ['data-loss measurement', 'rollback test'],
};

const setup = (props = {}) => render(<ScoreBreakdown breakdown={breakdown} {...props} />);

describe('ScoreBreakdown — the score itself', () => {
  it('renders nothing when the drill has no score to show', () => {
    const { container } = render(<ScoreBreakdown breakdown={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the total against the maximum, not a percentage of something else', () => {
    const { container } = setup();
    expect(container.textContent).toContain('62');
    expect(container.textContent).toContain('/ 100');
  });

  it('shows the placeholder instead of a fake zero when the score is null', () => {
    const { container } = render(<ScoreBreakdown
      breakdown={{ ...breakdown, total: null, provisional: true }}
    />);
    expect(container.textContent).toContain('—');
    expect(container.textContent).not.toMatch(/\b0 \/ 100/);
  });

  it('labels an unfinished drill as provisional, and only an unfinished one', () => {
    const { unmount } = setup();
    expect(screen.getByText('Provisional — drill still running')).toBeInTheDocument();
    unmount();
    render(<ScoreBreakdown breakdown={{ ...breakdown, provisional: false }} />);
    expect(screen.queryByText('Provisional — drill still running')).not.toBeInTheDocument();
  });
});

describe('ScoreBreakdown — the evidence behind each category', () => {
  it('lists the awarded and deducted reasons per category', () => {
    setup();
    expect(screen.getByText('Backup restoration')).toBeInTheDocument();
    expect(screen.getByText('Backup restored and referenced')).toBeInTheDocument();
    expect(screen.getByText('Integrity of the restore was never verified')).toBeInTheDocument();
    expect(screen.getByText('All 6 checklist steps completed')).toBeInTheDocument();
  });

  it('keeps RTO and RPO as their own verdicts, beside the total', () => {
    setup();
    const passed = screen.getByText('Passed');
    const failed = screen.getByText('Failed');
    expect(passed.className).toContain('text-ok');
    expect(failed.className).toContain('text-fail');
  });

  it('calls out evidence the drill never captured', () => {
    setup();
    expect(screen.getByText('data-loss measurement · rollback test')).toBeInTheDocument();
  });

  it('states which rubric version produced the numbers', () => {
    setup();
    expect(screen.getByText(/^Rubric v2:/)).toBeInTheDocument();
  });
});

describe('ScoreBreakdown — compact mode inside tables', () => {
  it('drops the reason lists, the verdicts stay', () => {
    setup({ compact: true });
    expect(screen.getByText('Backup restoration')).toBeInTheDocument();
    expect(screen.queryByText('Backup restored and referenced')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Rubric v2:/)).not.toBeInTheDocument();
    expect(screen.queryByText('data-loss measurement · rollback test')).not.toBeInTheDocument();
    expect(screen.getByText('Passed')).toBeInTheDocument();
  });
});
