import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ShieldCheck, AlertCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const DEMO_ACCOUNTS = [
  { role: 'MANUFACTURER', email: 'manufacturer@proofchain.demo', org: 'Apex BioPharma Manufacturing' },
  { role: 'DISTRIBUTOR', email: 'distributor@proofchain.demo', org: 'MedLine Global Distribution' },
  { role: 'TRANSPORTER', email: 'transporter@proofchain.demo', org: 'ColdChain Express Logistics' },
  { role: 'RETAILER', email: 'retailer@proofchain.demo', org: 'CityCare Pharmacy Group' },
  { role: 'ADMIN', email: 'admin@proofchain.demo', org: 'ProofChain Security Operations' },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('manufacturer@proofchain.demo');
  const [password, setPassword] = useState('ProofChain@2026');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('ProofChain@2026');
    setError('');
    setSubmitting(true);
    try {
      await login(demoEmail, 'ProofChain@2026');
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-navy-900 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-2 bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-800">
        {/* Left Brand Panel */}
        <div className="bg-navy-950 text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-wider">PROOFCHAIN</h1>
                <p className="text-xs text-cyan-400 font-semibold uppercase tracking-widest">
                  HACKZ 2026 • Supply Chain Security
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              Cryptographic product identity &amp; supply-chain custody verification platform. Detects
              counterfeit IDs, tampered QR payloads, unauthorised transfers, replay attacks, and
              impossible-travel scans.
            </p>
            <div className="space-y-2 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Ed25519 Manufacturer Digital Signatures
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                SHA-256 Hash-Linked Custody Event Ledger
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                Real-Time Anomaly &amp; Replay Protection
              </div>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-slate-800 text-[11px] text-slate-500">
            Note: QR codes verify cryptographic identity, not physical packaging integrity alone.
          </div>
        </div>

        {/* Right Login Form & Demo Accounts */}
        <div className="p-8 flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 mb-1">Sign in to Workspace</h2>
            <p className="text-xs text-slate-500 mb-5">
              Authenticate with your organisation account or select a demonstration role below.
            </p>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {submitting ? 'Authenticating...' : 'Sign In'}
              </button>
            </form>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Demonstration Accounts
              </span>
              <span className="text-[11px] font-mono text-slate-500">Pass: ProofChain@2026</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => quickLogin(acc.email)}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg border border-slate-200 hover:border-cyan-500 hover:bg-cyan-50/50 text-left transition-colors"
                >
                  <span className="text-xs font-medium text-slate-700 truncate">{acc.org}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {acc.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
