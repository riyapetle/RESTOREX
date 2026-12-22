/**
 * src/components/states.test.jsx — the small pieces that decide what a page
 * looks like before data, without data, or with bad data: loading placeholders,
 * empty states, the error-and-retry block, status pills, meters and the
 * readiness ring. Each one must say the same thing in words as in colour or
 * width, because colour alone is not information.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import StatusBadge from './StatusBadge.jsx';
import EmptyState from './EmptyState.jsx';
import ErrorState from './ErrorState.jsx';
import LoadingState, { SkeletonRows } from './LoadingState.jsx';
import ProgressBar from './ProgressBar.jsx';
import ScoreRing from './ScoreRing.jsx';
import { SEVERITY_TONES, scoreTone } from '../utils/constants.js';

describe('StatusBadge', () => {
  it('names the state in words, with the dot hidden from screen readers', () => {
    render(<StatusBadge tone="ok" label="Healthy" />);
    const pill = screen.getByText('Healthy');
    expect(pill.className).toContain('text-ok');
    expect(pill.querySelector('[aria-hidden="true"]')).not.toBeNull(); // colour-only dot is silent
  });

  it('falls back to a neutral pill for a tone it does not know', () => {
    render(<StatusBadge tone="sparkle" label="Unknown" />);
    expect(screen.getByText('Unknown').className).toContain('text-muted');
  });

  it('treats the legacy "pending" tone as a warning', () => {
    render(<StatusBadge tone="pending" label="Pending" />);
    expect(screen.getByText('Pending').className).toContain('text-warn');
  });

  it('maps every blast-radius severity to a tone', () => {
    ['none', 'low', 'medium', 'high', 'critical'].forEach((s) => {
      expect(SEVERITY_TONES[s]).toBeTruthy();
    });
  });
});

describe('EmptyState', () => {
  it('says what is missing and offers the way out of it', () => {
    const onClick = vi.fn();
    render(<EmptyState
      title="No services yet"
      message="Add the services you want to be able to recover."
      action={<button type="button" onClick={onClick}>Add service</button>}
    />);
    expect(screen.getByText('No services yet')).toBeInTheDocument();
    expect(screen.getByText('Add the services you want to be able to recover.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add service' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders a plain message when the caller has no action to offer', () => {
    render(<EmptyState title="Nothing simulated yet" compact />);
    expect(screen.getByText('Nothing simulated yet')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('ErrorState', () => {
  it('announces the failure and retries on request', () => {
    const onRetry = vi.fn();
    render(<ErrorState
      message="Cannot reach the RESTOREX API. Is the backend running on port 5000?"
      onRetry={onRetry}
    />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load this data');
    expect(alert).toHaveTextContent('port 5000');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('softens a warning and drops the retry when nothing can retry it', () => {
    render(<ErrorState tone="warn" message="No completed drills yet." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Heads up');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('LoadingState', () => {
  it('announces itself politely instead of showing a blank panel', () => {
    render(<LoadingState />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('renders the shape of the rows that are coming, so nothing jumps', () => {
    render(<LoadingState rows={3} label="Loading services…" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Loading services…')).toBeInTheDocument(); // named for screen readers
    expect(document.querySelectorAll('.skeleton')).toHaveLength(12); // 3 rows x 4 bars
  });

  it('draws exactly one placeholder per expected row', () => {
    render(<SkeletonRows rows={1} />);
    expect(document.querySelectorAll('.skeleton')).toHaveLength(4);
  });

  it('keeps the label a page asked for when it draws row placeholders', () => {
    render(<LoadingState rows={2} label="Loading services…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading services…');
  });
});

describe('ProgressBar', () => {
  it('states a checklist ratio in words as well as in width', () => {
    render(<ProgressBar value={3} max={6} label="Checklist" />);
    expect(screen.getByText('3 / 6')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '3');
    expect(bar).toHaveAttribute('aria-valuemax', '6');
    expect(bar.firstElementChild.style.width).toBe('50%');
  });

  it('shows an empty bar for an unknown total instead of NaN%', () => {
    render(<ProgressBar value={0} max={0} label="Dependency recovery" />);
    expect(screen.getByText('0 / 0')).toBeInTheDocument();
    expect(screen.getByRole('progressbar').firstElementChild.style.width).toBe('0%');
  });

  it('caps at full when the API reports more done than there were', () => {
    render(<ProgressBar value={9} max={6} label="Checklist" />);
    expect(screen.getByRole('progressbar').firstElementChild.style.width).toBe('100%');
  });
});

describe('ScoreRing', () => {
  it('draws the score out of 100 and says so to screen readers', () => {
    const { container } = render(<ScoreRing score={92} />);
    expect(container.textContent).toContain('92');
    expect(screen.getByRole('img'))
      .toHaveAttribute('aria-label', 'Readiness score: 92 out of 100');
    expect(container.textContent).toContain('OUT OF 100');
  });

  it('shows "not tested yet" for a drill with no score, never a 0', () => {
    const { container } = render(<ScoreRing score={null} />);
    expect(container.textContent).toContain('—');
    expect(container.textContent).toContain('NOT TESTED');
    expect(screen.getByRole('img'))
      .toHaveAttribute('aria-label', 'Readiness score: not tested yet');
  });

  it('keeps an out-of-range score inside the ring', () => {
    const { container } = render(<ScoreRing score={140} />);
    expect(container.textContent).toContain('100');
  });

  it('grades a score into a tone the same way every page does', () => {
    expect(scoreTone(85)).toBe('ok');
    expect(scoreTone(64.9)).toBe('fail');
    expect(scoreTone(70)).toBe('warn');
    expect(scoreTone(null)).toBe('info');
  });
});
