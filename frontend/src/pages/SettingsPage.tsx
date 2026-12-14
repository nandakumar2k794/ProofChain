import React from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export const SettingsPage: React.FC = () => {
  const { user, logout } = useAuth();

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System &amp; Security Settings</h1>
        <p className="text-sm text-slate-500">
          Active session identity, cryptographic policy, and demonstration security controls.
        </p>
      </div>

      {user && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-600" />
            Authenticated Session Profile
          </h2>
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-400">Full Name</div>
              <div className="font-semibold text-slate-900">{user.full_name}</div>
            </div>
            <div>
              <div className="text-slate-400">Email</div>
              <div className="font-mono text-slate-800">{user.email}</div>
            </div>
            <div>
              <div className="text-slate-400">Organisation</div>
              <div className="font-semibold text-slate-900">{user.organisation_name}</div>
            </div>
            <div>
              <div className="text-slate-400">Role</div>
              <div className="font-bold text-cyan-700">{user.role}</div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-teal-600" />
          Cryptographic &amp; Anomaly Policy
        </h2>
        <ul className="text-xs text-slate-600 space-y-2 list-disc pl-5">
          <li>Digital Signatures: Ed25519 asymmetric keys; private keys remain strictly on the backend.</li>
          <li>Custody Integrity: SHA-256 hash-linked custody event ledger with unique event IDs.</li>
          <li>Authentication: JWT Bearer tokens with bcrypt-hashed credentials and backend RBAC.</li>
          <li>Anomaly Rules: 300s duplicate scan window &amp; 800 km/h impossible-travel detection.</li>
        </ul>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <Lock className="w-4 h-4 text-slate-500" />
          <span>Switch demonstration role by signing out and choosing another demo account.</span>
        </div>
        <button
          onClick={logout}
          className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
        >
          Sign Out
        </button>
      </div>
    </div>
  );
};
