/**
 * components/SimulatedNotice.jsx — the safety line that has to sit next to
 * every simulated number, so a blast radius or a readiness score can never be
 * read as a real production recovery. Uses the API's own wording where the
 * response carries one (`impact.note`, `report.disclaimer`), otherwise the
 * shared SIMULATED_NOTE constant.
 */
import { ShieldAlert } from 'lucide-react';
import { SIMULATED_NOTE } from '../utils/constants.js';

export default function SimulatedNotice({ text, size = 'md', className = '' }) {
  const small = size === 'sm';
  return (
    <p
      className={`flex items-start gap-2 rounded-lg border border-accent/25 bg-accent/8 text-accent ${
        small ? 'px-2.5 py-1.5 text-[0.7rem]' : 'px-3 py-2.5 text-xs'
      } leading-relaxed ${className}`}
    >
      <ShieldAlert aria-hidden="true" size={small ? 13 : 15} className="mt-0.5 shrink-0" />
      <span className="min-w-0">{text || SIMULATED_NOTE}</span>
    </p>
  );
}
