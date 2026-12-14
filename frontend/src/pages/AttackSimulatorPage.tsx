import React, { useEffect, useState } from 'react';
import { Play, RotateCcw, ShieldAlert, Swords } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { SimulatorResult } from '../types';

const ATTACK_TESTS = [
  {
    key: 'tamper-signature',
    title: 'TEST 1 — Modified QR Payload',
    desc: 'Modifies a signed product field (batch_number & expiry) and submits to /api/products/verify.',
    expected: 'INVALID SIGNATURE',
  },
  {
    key: 'unauthorised-transfer',
    title: 'TEST 2 — Unauthorised Custody Transfer',
    desc: 'Attempts to initiate a custody transfer from an organisation that is not the current custodian.',
    expected: 'TRANSFER BLOCKED',
  },
  {
    key: 'replay-transfer',
    title: 'TEST 3 — Replay Attack',
    desc: 'Submits an already-processed transfer event_id a second time to test replay protection.',
    expected: 'DUPLICATE EVENT REJECTED',
  },
  {
    key: 'duplicate-scan',
    title: 'TEST 4 — Duplicate QR Scan',
    desc: 'Simulates scanning the same product in Basel and Tokyo 25 seconds apart.',
    expected: 'SUSPICIOUS ACTIVITY ALERT',
  },
  {
    key: 'unknown-product',
    title: 'TEST 5 — Unknown Product',
    desc: 'Attempts to verify an unregistered counterfeit product ID.',
    expected: 'UNKNOWN PRODUCT',
  },
];

export const AttackSimulatorPage: React.FC = () => {
  const { user } = useAuth();
  const [results, setResults] = useState<SimulatorResult[]>([]);
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const loadResults = async () => {
    const data = await api.getSimulatorResults();
    setResults(data);
  };

  useEffect(() => {
    loadResults();
  }, []);

  const runTest = async (key: string) => {
    setRunningKey(key);
    setMessage('');
    try {
      await api.runSimulatorTest(key);
      await loadResults();
    } finally {
      setRunningKey(null);
    }
  };

  const runAllTests = async () => {
    setMessage('');
    for (const t of ATTACK_TESTS) {
      setRunningKey(t.key);
      await api.runSimulatorTest(t.key);
    }
    setRunningKey(null);
    await loadResults();
    setMessage('All 5 live backend attack simulations executed.');
  };

  const handleReset = async () => {
    setMessage('');
    const res = await api.resetDemoData();
    setMessage(res.message);
    await loadResults();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Swords className="w-6 h-6 text-cyan-600" />
            Live Security Attack Simulator
          </h1>
          <p className="text-sm text-slate-500">
            Executes real backend API attack vectors against Ed25519 verification, RBAC, replay protection, and
            anomaly detection.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={runAllTests}
            disabled={runningKey !== null}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            Run All 5 Attacks
          </button>
          {user?.role === 'ADMIN' && (
            <button
              onClick={handleReset}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Demo Data
            </button>
          )}
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-cyan-50 border border-cyan-200 text-xs font-semibold text-cyan-900">
          {message}
        </div>
      )}

      {/* Attack Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        {ATTACK_TESTS.map((t) => (
          <div key={t.key} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 mb-1.5">
                <ShieldAlert className="w-4 h-4 text-red-500 shrink-0" />
                <span>{t.title}</span>
              </div>
              <p className="text-xs text-slate-600 mb-3">{t.desc}</p>
              <div className="text-[11px] font-mono text-slate-500 mb-3">
                Expected: <span className="font-bold text-slate-800">{t.expected}</span>
              </div>
            </div>
            <button
              onClick={() => runTest(t.key)}
              disabled={runningKey !== null}
              className="w-full py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {runningKey === t.key ? 'Executing...' : 'Execute Attack'}
            </button>
          </div>
        ))}
      </div>

      {/* Live Test Report Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm text-slate-800">
          Execution Test Report (Real Backend Responses)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Attack Name</th>
                <th className="px-4 py-3 font-semibold">Expected Outcome</th>
                <th className="px-4 py-3 font-semibold">Actual Outcome</th>
                <th className="px-4 py-3 font-semibold">Result</th>
                <th className="px-4 py-3 font-semibold">Exec Time</th>
                <th className="px-4 py-3 font-semibold">Backend Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Click an attack button above to execute a live test.
                  </td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.run_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.attack_name}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{r.expected_outcome}</td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">{r.actual_outcome}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={r.passed ? 'PASSED' : 'FAILED'} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">{r.execution_time_ms.toFixed(1)} ms</td>
                    <td className="px-4 py-3 text-slate-600 max-w-md truncate">{r.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
