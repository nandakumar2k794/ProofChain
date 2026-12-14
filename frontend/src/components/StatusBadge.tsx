import React from 'react';

const STATUS_STYLES: Record<string, string> = {
  VERIFIED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  ACCEPTED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  DELIVERED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  RESOLVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  PASSED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'TEST PASSED': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'ATTACK BLOCKED': 'bg-red-500/15 text-red-300 border-red-500/30',
  'TEST FAILED': 'bg-red-500/15 text-red-300 border-red-500/30',
  ACTIVE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  SUCCESS: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',

  REGISTERED: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  IN_TRANSIT: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  ROTATED: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
  PENDING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  SUSPICIOUS: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  INVESTIGATING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  MEDIUM: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  LOW: 'bg-slate-700/60 text-slate-300 border-slate-600/60',

  INVALID: 'bg-red-500/15 text-red-300 border-red-500/30',
  REJECTED: 'bg-red-500/15 text-red-300 border-red-500/30',
  BLOCKED: 'bg-red-500/15 text-red-300 border-red-500/30',
  FLAGGED: 'bg-red-500/15 text-red-300 border-red-500/30',
  REVOKED: 'bg-red-500/15 text-red-300 border-red-500/30',
  OPEN: 'bg-red-500/15 text-red-300 border-red-500/30',
  HIGH: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  CRITICAL: 'bg-red-600/25 text-red-200 border-red-500/50',
  FAILED: 'bg-red-500/15 text-red-300 border-red-500/30',
};

export const StatusBadge: React.FC<{ value: string; className?: string }> = ({ value, className = '' }) => {
  const key = value.toUpperCase();
  const style = STATUS_STYLES[key] || 'bg-slate-800 text-slate-300 border-slate-700';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tracking-wide ${style} ${className}`}
    >
      {value}
    </span>
  );
};
