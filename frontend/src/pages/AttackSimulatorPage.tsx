import React, { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Play, RotateCcw, ShieldAlert, Swords, XCircle } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { SimulatorResult } from '../types';

const ATTACK_TESTS = [
  {
    key: 'tamper-signature',
    title: 'TEST 1 — Modified Product Payload',
    desc: 'Alters batch_number & expiry_date and submits to /api/products/verify.',
    expected: 'INVALID SIGNATURE',
  },
  {
    key: 'unauthorised-transfer',
    title: 'TEST 2 — Unauthorised Custody Transfer',
    desc: 'Attempts to initiate transfer from a non-custodian organisation.',
    expected: 'TRANSFER BLOCKED',
  },
  {
    key: 'replay-transfer',
    title: 'TEST 3 — Replayed Transaction',
    desc: 'Re-submits an already-processed transfer event_id.',
    expected: 'DUPLICATE EVENT REJECTED',
  },
  {
    key: 'duplicate-scan',
    title: 'TEST 4 — Suspicious Duplicate Scan',
    desc: 'Scans the same product in Basel and Tokyo 25 seconds apart.',
    expected: 'SUSPICIOUS ACTIVITY ALERT',
  },
  {
    key: 'unknown-product',
    title: 'TEST 5 — Unknown Product Verification',
    desc: 'Verifies an unregistered counterfeit product ID.',
    expected: 'UNKNOWN PRODUCT',
  },
];

export const AttackSimulatorPage: React.FC = () => {
  const { user } = useAuth();
  const [results, setResults] = useState<SimulatorResult[]>([]);
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const loadResults = async () => {
    const data = await api.getSimulatorResults();
    setResults(data);
    if (data.length > 0 && !expandedRunId) {
      setExpandedRunId(data[0].run_id);
    }
  };

  useEffect(() => {
    loadResults();
  }, []);

  const runTest = async (key: string) => {
    if (runningKey) return;
    setRunningKey(key);
    setMessage('');
    try {
      const res = await api.runSimulatorTest(key);
      await loadResults();
      setExpandedRunId(res.run_id);
    } finally {
      setRunningKey(null);
    }
  };

  const runAllTests = async () => {
    if (runningKey) return;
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

  const latestResult = results[0];
  let comparison: {
    legitimate_action?: string;
    legitimate_result?: string;
    malicious_action?: string;
    malicious_result?: string;
  } | null = null;
  if (latestResult?.legitimate_comparison_json) {
    try {
      comparison = JSON.parse(latestResult.legitimate_comparison_json);
    } catch {
      comparison = null;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Swords className="w-6 h-6 text-cyan-400" />
            Advanced Attack Simulator
          </h1>
          <p className="text-sm text-slate-400">
            Executes real backend attack vectors with side-by-side Legitimate vs Malicious transaction inspection.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={runAllTests}
            disabled={runningKey !== null}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            Run All 5 Attacks
          </button>
          {user?.role === 'ADMIN' && (
            <button
              onClick={handleReset}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold border border-slate-700"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Demo Data
            </button>
          )}
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-xs font-semibold text-cyan-200">
          {message}
        </div>
      )}

      {/* Attack Buttons */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        {ATTACK_TESTS.map((t) => (
          <div
            key={t.key}
            className="bg-slate-900/75 rounded-xl border border-slate-800 p-4 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-white mb-1.5">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <span>{t.title}</span>
              </div>
              <p className="text-xs text-slate-400 mb-3">{t.desc}</p>
              <div className="text-[11px] font-mono text-slate-500 mb-3">
                Expected: <span className="font-bold text-cyan-300">{t.expected}</span>
              </div>
            </div>
            <button
              onClick={() => runTest(t.key)}
              disabled={runningKey !== null}
              className="w-full py-2 rounded-lg bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-white text-xs font-bold border border-slate-700 transition-colors disabled:opacity-50"
            >
              {runningKey === t.key ? 'Executing...' : 'Execute Attack'}
            </button>
          </div>
        ))}
      </div>

      {/* Side-by-Side Comparison: Legitimate vs Malicious */}
      {comparison && latestResult && (
        <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-white">
              Side-by-Side Comparison — {latestResult.attack_name}
            </h2>
            <span className="text-xs font-mono text-cyan-300">{latestResult.security_mechanism}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300 uppercase mb-2">
                <CheckCircle2 className="w-4 h-4" />
                Legitimate Transaction (Accepted)
              </div>
              <div className="text-xs text-slate-200 mb-1">{comparison.legitimate_action}</div>
              <div className="text-xs font-mono text-emerald-300 font-bold">{comparison.legitimate_result}</div>
            </div>
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30">
              <div className="flex items-center gap-2 text-xs font-bold text-red-300 uppercase mb-2">
                <XCircle className="w-4 h-4" />
                Malicious Transaction (Blocked)
              </div>
              <div className="text-xs text-slate-200 mb-1">{comparison.malicious_action}</div>
              <div className="text-xs font-mono text-red-300 font-bold">{comparison.malicious_result}</div>
            </div>
          </div>
        </div>
      )}

      {/* Execution Report */}
      <div className="bg-slate-900/75 rounded-xl border border-slate-800 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 font-bold text-sm text-white">
          Execution Report &amp; Validation Telemetry
        </div>
        <div className="divide-y divide-slate-800/70">
          {results.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              Execute any attack scenario above to inspect real backend validation steps and responses.
            </div>
          ) : (
            results.map((r) => {
              const isExpanded = expandedRunId === r.run_id;
              let steps: string[] = [];
              try {
                if (r.validation_steps_json) steps = JSON.parse(r.validation_steps_json);
              } catch {
                steps = [];
              }
              return (
                <div key={r.run_id} className="p-4 hover:bg-slate-800/30">
                  <div
                    onClick={() => setExpandedRunId(isExpanded ? null : r.run_id)}
                    className="flex flex-wrap items-center justify-between gap-3 cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <StatusBadge value={r.passed ? 'PASSED' : 'FAILED'} />
                      <span className="font-bold text-white">{r.attack_name}</span>
                      {r.target_product && (
                        <span className="font-mono text-cyan-300">Target: {r.target_product}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-slate-400">
                        Actual: <strong className="text-white">{r.actual_outcome}</strong>
                      </span>
                      <span className="font-mono text-slate-500">{r.execution_time_ms.toFixed(1)} ms</span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                      <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="text-slate-500 font-semibold uppercase mb-1">Attack Request</div>
                        <pre className="font-mono text-amber-300 overflow-x-auto">
                          {r.attack_request_json || r.details}
                        </pre>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="text-slate-500 font-semibold uppercase mb-1">
                          Backend Validation Steps
                        </div>
                        <ul className="list-disc pl-4 text-slate-300 space-y-0.5">
                          {steps.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="text-slate-500 font-semibold uppercase mb-1">Actual Response</div>
                        <pre className="font-mono text-cyan-300 overflow-x-auto">
                          {r.actual_response_json || r.details}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
