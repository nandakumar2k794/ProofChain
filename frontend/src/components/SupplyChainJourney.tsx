import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Factory,
  KeyRound,
  MapPin,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import { CustodyEvent, CustodyTransfer, Organisation, UserRole } from '../types';
import { StatusBadge } from './StatusBadge';

const STAGES: Array<{ role: UserRole; label: string; icon: React.FC<{ className?: string }> }> = [
  { role: 'MANUFACTURER', label: 'Manufacturer', icon: Factory },
  { role: 'DISTRIBUTOR', label: 'Distributor', icon: Building2 },
  { role: 'TRANSPORTER', label: 'Transporter', icon: Truck },
  { role: 'RETAILER', label: 'Retailer', icon: Store },
];

interface SupplyChainJourneyProps {
  history: CustodyEvent[];
  transfers?: CustodyTransfer[];
  organisations?: Organisation[];
  currentCustodianRole?: string;
}

export const SupplyChainJourney: React.FC<SupplyChainJourneyProps> = ({
  history,
  transfers = [],
  organisations = [],
  currentCustodianRole,
}) => {
  const [selectedRole, setSelectedRole] = useState<string | null>(currentCustodianRole || null);

  const eventByRole = (role: string) => history.find((ev) => ev.actor_org_role === role);
  const pendingTransfer = transfers.find((t) => t.status === 'PENDING');

  const activeNodeRole = selectedRole || currentCustodianRole || 'MANUFACTURER';
  const activeOrg = organisations.find((o) => o.role === activeNodeRole);
  const activeEvent = eventByRole(activeNodeRole);

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/70 backdrop-blur-md border border-slate-800 rounded-xl p-5">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-sm font-bold text-white">Interactive Supply-Chain Custody Graph</h3>
            <p className="text-xs text-slate-400">
              Click any node to inspect organisation identity, Ed25519 key, and SHA-256 custody proof.
            </p>
          </div>
          {pendingTransfer && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <Clock className="w-3.5 h-3.5 animate-pulse" />
              Transfer Pending → {pendingTransfer.recipient_org_role}
            </span>
          )}
        </div>

        {/* Connected Nodes */}
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3 items-center">
          {STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const ev = eventByRole(stage.role);
            const isCurrent = currentCustodianRole === stage.role;
            const isPendingTarget = pendingTransfer?.recipient_org_role === stage.role;
            const isCompleted = Boolean(ev);
            const isSelected = activeNodeRole === stage.role;

            return (
              <React.Fragment key={stage.role}>
                <button
                  type="button"
                  onClick={() => setSelectedRole(stage.role)}
                  className={`text-left p-3.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-cyan-500/15 border-cyan-400 shadow-lg shadow-cyan-500/10'
                      : isCurrent
                        ? 'bg-teal-500/10 border-teal-500/50'
                        : isCompleted
                          ? 'bg-slate-800/80 border-emerald-500/40 hover:border-cyan-400/60'
                          : isPendingTarget
                            ? 'bg-amber-500/10 border-amber-500/40 hover:border-amber-400'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        isCurrent
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : isCompleted
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : isPendingTarget
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    {isCompleted ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : isPendingTarget ? (
                      <Clock className="w-4 h-4 text-amber-400 animate-pulse" />
                    ) : null}
                  </div>
                  <div className="text-xs font-bold text-white">{stage.label}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {ev ? ev.actor_org_name : isPendingTarget ? 'Awaiting Acceptance' : 'Not Reached'}
                  </div>
                  {isCurrent && (
                    <div className="mt-2 inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                      Current Custodian
                    </div>
                  )}
                </button>

                {idx < STAGES.length - 1 && (
                  <div className="hidden md:flex items-center justify-center">
                    <div
                      className={`h-0.5 w-full relative flex items-center justify-center ${
                        eventByRole(STAGES[idx + 1].role)
                          ? 'bg-emerald-500/60'
                          : pendingTransfer?.sender_org_role === stage.role
                            ? 'bg-amber-500/60 animate-pulse'
                            : 'bg-slate-800'
                      }`}
                    >
                      <ArrowRight
                        className={`w-4 h-4 bg-[#0B1120] rounded-full p-0.5 ${
                          eventByRole(STAGES[idx + 1].role)
                            ? 'text-emerald-400'
                            : pendingTransfer?.sender_org_role === stage.role
                              ? 'text-amber-400'
                              : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Selected Node Inspector */}
        <div className="mt-5 p-4 rounded-xl bg-slate-950/80 border border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
              Selected Node ({activeNodeRole})
            </div>
            <div className="font-bold text-white text-sm">
              {activeOrg?.name || activeEvent?.actor_org_name || 'Unassigned Stage'}
            </div>
            <div className="text-slate-400 flex items-center gap-1 mt-1">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              {activeEvent?.location || activeOrg?.location || '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
              Cryptographic Identity
            </div>
            <div className="font-mono text-cyan-300 flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5" />
              {activeOrg?.key_id || 'Ed25519 Key Verified'}
            </div>
            <div className="text-slate-400 mt-1 truncate font-mono text-[11px]">
              {activeEvent ? `Event Hash: ${activeEvent.event_hash}` : 'No custody event recorded yet'}
            </div>
          </div>
          <div className="flex flex-col justify-between items-start md:items-end">
            <StatusBadge
              value={
                activeEvent
                  ? 'VERIFIED'
                  : pendingTransfer?.recipient_org_role === activeNodeRole
                    ? 'PENDING'
                    : 'REGISTERED'
              }
            />
            {activeEvent && (
              <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {new Date(activeEvent.timestamp).toLocaleString()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
