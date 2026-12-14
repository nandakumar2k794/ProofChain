import React from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export const SettingsPage: React.FC = () => {
  const { user, logout } = useAuth();

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">System &amp; Security Settings</h1>
        <p className="text-sm text-slate-400">
          Active session identity, cryptographic policy, and demonstration security controls.
        </p>
      </div>

      {user && (
        <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-6 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            Authenticated Session Profile
          </h2>
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-500">Full Name</div>
              <div className="font-semibold text-white">{user.full_name}</div>
            </div>
            <div>
              <div className="text-slate-500">Email</div>
              <div className="font-mono text-slate-300">{user.email}</div>
            </div>
            <div>
              <div className="text-slate-500">Organisation</div>
              <div className="font-semibold text-white">{user.organisation_name}</div>
            </div>
            <div>
              <div className="text-slate-500">Role</div>
              <div className="font-bold text-cyan-300">{user.role}</div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-6 space-y-3">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-teal-400" />
          Cryptographic &amp; API Security Policy
        </h2>
        <ul className="text-xs text-slate-300 space-y-2 list-disc pl-5">
          <li>Digital Signatures: Ed25519 asymmetric keys with key rotation and revocation registry.</li>
          <li>Custody Integrity: SHA-256 hash-linked custody event ledger with unique event IDs.</li>
          <li>Authentication &amp; Audit: JWT Bearer tokens, bcrypt password hashing, RBAC, and AuditLog.</li>
          <li>API Protection: Sliding-window IP rate limiter (240 req/min) &amp; replay protection.</li>
          <li>Anomaly Rules: 300s duplicate scan window &amp; 800 km/h impossible-travel detection.</li>
        </ul>
      </div>

      <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-6 flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <Lock className="w-4 h-4 text-slate-400" />
          <span>Switch demonstration role by signing out and choosing another demo account.</span>
        </div>
        <button
          onClick={logout}
          className="px-4 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 text-xs font-semibold"
        >
          Sign Out
        </button>
      </div>
    </div>
  );
};
