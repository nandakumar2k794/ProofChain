import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Cpu,
  FileSearch,
  History,
  Loader2,
  MinusCircle,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  XCircle,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import {
  CustodyTransfer,
  Organisation,
  Product,
  ProductVerifyResponse,
  SimulatorResult,
  SimulatorStage,
} from '../types';

type ScenarioKey =
  | 'tamper-signature'
  | 'unauthorised-transfer'
  | 'replay-transfer'
  | 'duplicate-scan'
  | 'unknown-product';

interface ScenarioMeta {
  code: string;
  key: ScenarioKey;
  name: string;
  severity: 'CRITICAL' | 'HIGH';
  objective: string;
  vulnerability: string;
  mechanism: string;
  expectedOutcome: string;
}

const SCENARIOS: ScenarioMeta[] = [
  {
    code: 'A',
    key: 'tamper-signature',
    name: 'Modified Product Payload',
    severity: 'CRITICAL',
    objective: 'Alter signed batch or expiry fields in a QR payload to spoof product metadata.',
    vulnerability: 'Unsigned or poorly canonicalised QR metadata tampering.',
    mechanism: 'Ed25519 Asymmetric Signature Verification',
    expectedOutcome: 'INVALID SIGNATURE',
  },
  {
    code: 'B',
    key: 'unauthorised-transfer',
    name: 'Unauthorised Custody Transfer',
    severity: 'HIGH',
    objective: 'Initiate a custody transfer from an organisation that does not hold the product.',
    vulnerability: 'Missing custodian ownership check or broken RBAC state machine.',
    mechanism: 'Custodian Ownership & State-Machine RBAC',
    expectedOutcome: 'TRANSFER BLOCKED',
  },
  {
    code: 'C',
    key: 'replay-transfer',
    name: 'Replayed Transaction',
    severity: 'CRITICAL',
    objective: 'Resubmit an already-processed transfer event_id to duplicate custody transitions.',
    vulnerability: 'Lack of event-ID idempotency and replay protection.',
    mechanism: 'Unique Event-ID Replay Protection',
    expectedOutcome: 'DUPLICATE EVENT REJECTED',
  },
  {
    code: 'D',
    key: 'duplicate-scan',
    name: 'Suspicious Duplicate Scan',
    severity: 'HIGH',
    objective: 'Scan a valid QR code at two distant cities within an implausibly short window.',
    vulnerability: 'QR label cloning across parallel physical supply chains.',
    mechanism: 'Haversine Impossible-Travel & Scan Anomaly Engine',
    expectedOutcome: 'SUSPICIOUS ACTIVITY ALERT',
  },
  {
    code: 'E',
    key: 'unknown-product',
    name: 'Unknown Product Verification',
    severity: 'HIGH',
    objective: 'Submit an unregistered counterfeit product identifier for verification.',
    vulnerability: 'Accepting unverified or unindexed product identifiers.',
    mechanism: 'Cryptographic Product Registry Lookup',
    expectedOutcome: 'UNKNOWN PRODUCT',
  },
];

const PIPELINE_ORDER = [
  'Request Received',
  'Input Validation',
  'Product Identity Verification',
  'Organisation Authentication',
  'Custody Permission Validation',
  'Event Uniqueness & Replay Validation',
  'Scan Anomaly Analysis',
  'Final Security Decision',
];

function safeParseJson<T>(raw?: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const AttackSimulatorPage: React.FC = () => {
  const { user } = useAuth();
  const [selectedKey, setSelectedKey] = useState<ScenarioKey>('tamper-signature');
  const [products, setProducts] = useState<Product[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [transfers, setTransfers] = useState<CustodyTransfer[]>([]);
  const [results, setResults] = useState<SimulatorResult[]>([]);
  const [activeReport, setActiveReport] = useState<SimulatorResult | null>(null);

  const [executing, setExecuting] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [runAllProgress, setRunAllProgress] = useState<string>('');
  const [pipelineTick, setPipelineTick] = useState<number>(-1);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Expandable incident report sections
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    request: true,
    validation: true,
    evidence: true,
    response: false,
    rawJson: false,
  });

  // Searchable History
  const [historySearch, setHistorySearch] = useState('');

  // Attack Configuration States
  const [tamperProductId, setTamperProductId] = useState('MED-0905');
  const [tamperBatch, setTamperBatch] = useState('FORGED-BATCH-999');
  const [tamperExpiry, setTamperExpiry] = useState('2099-12-31');

  const [unauthProductId, setUnauthProductId] = useState('MED-0903');
  const [unauthImpostorOrgId, setUnauthImpostorOrgId] = useState<number | ''>('');
  const [unauthRecipientOrgId, setUnauthRecipientOrgId] = useState<number | ''>('');

  const [replayTransferId, setReplayTransferId] = useState('');

  const [dupProductId, setDupProductId] = useState('MED-0904');
  const [dupLoc1, setDupLoc1] = useState('Mumbai Bhiwandi Hub, Maharashtra');
  const [dupLat1, setDupLat1] = useState('19.0760');
  const [dupLon1, setDupLon1] = useState('72.8777');
  const [dupLoc2, setDupLoc2] = useState('New Delhi Terminal, Delhi');
  const [dupLat2, setDupLat2] = useState('28.6139');
  const [dupLon2, setDupLon2] = useState('77.2090');
  const [dupSeconds, setDupSeconds] = useState('25');

  const [unknownProductId, setUnknownProductId] = useState('MED-FAKE-2026');

  // Judge Guided Demo State
  const [showJudgeGuide, setShowJudgeGuide] = useState(false);
  const [judgeBaseline, setJudgeBaseline] = useState<ProductVerifyResponse | null>(null);

  const loadData = async () => {
    const [p, o, t, r] = await Promise.all([
      api.getProducts(),
      api.getOrganisations(),
      api.getTransfers(),
      api.getSimulatorResults(),
    ]);
    setProducts(p);
    setOrgs(o);
    setTransfers(t);
    setResults(r);
    if (r.length > 0 && !activeReport) {
      setActiveReport(r[0]);
    }
    const accepted = t.find((x) => x.status === 'ACCEPTED') || t[0];
    if (accepted && !replayTransferId) {
      setReplayTransferId(accepted.transfer_id);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedScenario = SCENARIOS.find((s) => s.key === selectedKey) || SCENARIOS[0];
  const tamperProduct = products.find((p) => p.product_id === tamperProductId) || products[0];
  const unauthProduct = products.find((p) => p.product_id === unauthProductId) || products[0];

  const nonCustodianOrgs = useMemo(() => {
    if (!unauthProduct) return [];
    return orgs.filter((o) => o.id !== unauthProduct.current_custodian_id && o.role !== 'ADMIN');
  }, [orgs, unauthProduct]);

  useEffect(() => {
    if (nonCustodianOrgs.length > 0 && !nonCustodianOrgs.find((o) => o.id === unauthImpostorOrgId)) {
      setUnauthImpostorOrgId(nonCustodianOrgs[0].id);
    }
    if (nonCustodianOrgs.length > 0 && !nonCustodianOrgs.find((o) => o.id === unauthRecipientOrgId)) {
      setUnauthRecipientOrgId(nonCustodianOrgs[nonCustodianOrgs.length - 1].id);
    }
  }, [nonCustodianOrgs]);

  const buildPayloadForScenario = (key: ScenarioKey): Record<string, unknown> => {
    switch (key) {
      case 'tamper-signature':
        return {
          product_id: tamperProductId,
          batch_number: tamperBatch.trim() || 'FORGED-BATCH-999',
          expiry_date: tamperExpiry.trim() || '2099-12-31',
        };
      case 'unauthorised-transfer':
        return {
          product_id: unauthProductId,
          impostor_org_id: unauthImpostorOrgId || undefined,
          recipient_org_id: unauthRecipientOrgId || undefined,
        };
      case 'replay-transfer':
        return {
          transfer_id: replayTransferId || undefined,
        };
      case 'duplicate-scan':
        return {
          product_id: dupProductId,
          location_1: dupLoc1,
          lat_1: parseFloat(dupLat1) || 19.076,
          lon_1: parseFloat(dupLon1) || 72.8777,
          location_2: dupLoc2,
          lat_2: parseFloat(dupLat2) || 28.6139,
          lon_2: parseFloat(dupLon2) || 77.209,
          seconds_apart: Math.max(1, parseInt(dupSeconds, 10) || 25),
        };
      case 'unknown-product':
        return {
          product_id: unknownProductId.trim() || 'MED-FAKE-2026',
        };
    }
  };

  const executeSingleAttack = async (key: ScenarioKey, customPayload?: Record<string, unknown>) => {
    if (executing || runningAll) return;
    setError('');
    setMessage('');
    setExecuting(true);
    setPipelineTick(0);

    try {
      const apiPromise = api.runSimulatorTest(key, customPayload || buildPayloadForScenario(key));
      for (let i = 0; i < PIPELINE_ORDER.length; i++) {
        setPipelineTick(i);
        await new Promise((r) => setTimeout(r, 90));
      }
      const res = await apiPromise;
      setPipelineTick(PIPELINE_ORDER.length);
      setActiveReport(res);
      await loadData();
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attack execution failed');
      setPipelineTick(-1);
    } finally {
      setExecuting(false);
    }
  };

  const executeAllAttacks = async () => {
    if (executing || runningAll) return;
    setError('');
    setMessage('');
    setRunningAll(true);

    // Use isolated target products so one test does not pollute MED-0901
    const suitePayloads: Record<ScenarioKey, Record<string, unknown>> = {
      'tamper-signature': { product_id: 'MED-0905', batch_number: 'FORGED-BATCH-999', expiry_date: '2099-12-31' },
      'unauthorised-transfer': { product_id: 'MED-0903' },
      'replay-transfer': { transfer_id: replayTransferId || undefined },
      'duplicate-scan': { product_id: 'MED-0904', seconds_apart: 25 },
      'unknown-product': { product_id: 'MED-FAKE-SUITE' },
    };

    try {
      let passedCount = 0;
      for (let i = 0; i < SCENARIOS.length; i++) {
        const sc = SCENARIOS[i];
        setSelectedKey(sc.key);
        setRunAllProgress(`Executing ${sc.code}. ${sc.name} (${i + 1}/${SCENARIOS.length})...`);
        setPipelineTick(2);
        const res = await api.runSimulatorTest(sc.key, suitePayloads[sc.key]);
        setActiveReport(res);
        if (res.passed) passedCount += 1;
      }
      setPipelineTick(PIPELINE_ORDER.length);
      await loadData();
      if (passedCount === SCENARIOS.length) {
        setMessage(`All ${SCENARIOS.length} security scenarios passed (${passedCount}/${SCENARIOS.length} attacks blocked).`);
      } else {
        setError(`Suite finished with failures: ${passedCount}/${SCENARIOS.length} scenarios passed.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suite execution failed');
    } finally {
      setRunAllProgress('');
      setRunningAll(false);
    }
  };

  const handleReset = async () => {
    setError('');
    setMessage('');
    try {
      const res = await api.resetDemoData();
      setActiveReport(null);
      setJudgeBaseline(null);
      setPipelineTick(-1);
      await loadData();
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  const runJudgeBaseline = async () => {
    setError('');
    const ver = await api.verifyProduct({
      product_id: tamperProductId,
      location: 'Judge Guided Lab — Normal Verification',
    });
    setJudgeBaseline(ver);
  };

  // Telemetry Calculations (Scenario-wise deduplicated)
  const latestByScenario = useMemo(() => {
    const map: Record<string, SimulatorResult> = {};
    for (const r of results) {
      if (!map[r.test_key]) {
        map[r.test_key] = r;
      }
    }
    return map;
  }, [results]);

  const telemetry = useMemo(() => {
    const totalAttempts = results.length;
    const detectedCount = results.filter((r) => r.passed).length;
    const failedCount = results.filter((r) => !r.passed).length;
    const executedScenarios = Object.keys(latestByScenario).length;
    const pendingScenarios = SCENARIOS.length - executedScenarios;
    const detectionRate = totalAttempts > 0 ? Math.round((detectedCount / totalAttempts) * 100) : 0;
    const avgTime =
      totalAttempts > 0
        ? (results.reduce((acc, r) => acc + r.execution_time_ms, 0) / totalAttempts).toFixed(1)
        : '0.0';
    return { totalAttempts, detectedCount, failedCount, pendingScenarios, detectionRate, avgTime };
  }, [results, latestByScenario]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (r) =>
        r.attack_name.toLowerCase().includes(q) ||
        (r.target_product || '').toLowerCase().includes(q) ||
        r.actual_outcome.toLowerCase().includes(q) ||
        r.run_id.toLowerCase().includes(q)
    );
  }, [results, historySearch]);

  const parsedStages = safeParseJson<SimulatorStage[]>(activeReport?.stages_json) || [];
  const parsedComparison = safeParseJson<{
    legitimate_action?: string;
    legitimate_result?: string;
    malicious_action?: string;
    malicious_result?: string;
  }>(activeReport?.legitimate_comparison_json);

  const toggleSection = (k: string) => setOpenSections((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Swords className="w-6 h-6 text-cyan-400" />
            Cyber Attack Laboratory
          </h1>
          <p className="text-sm text-slate-400">
            Interactive adversary testing environment executing real backend cryptographic, RBAC, replay, and anomaly defenses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setShowJudgeGuide((v) => !v)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors ${
              showJudgeGuide
                ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                : 'bg-slate-900 text-teal-300 border-slate-700 hover:border-teal-500/40'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Judge Guided Lab
          </button>
          <button
            onClick={executeAllAttacks}
            disabled={executing || runningAll}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold disabled:opacity-50"
          >
            {runningAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {runningAll ? 'Running Suite...' : 'Run All 5 Attacks'}
          </button>
          {user?.role === 'ADMIN' && (
            <button
              onClick={handleReset}
              disabled={executing || runningAll}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Demo Data
            </button>
          )}
        </div>
      </div>

      {/* Telemetry Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          { label: 'Total Attack Attempts', value: telemetry.totalAttempts, color: 'text-white' },
          { label: 'Detected & Blocked', value: telemetry.detectedCount, color: 'text-emerald-400' },
          { label: 'Failed Security Tests', value: telemetry.failedCount, color: 'text-red-400' },
          { label: 'Pending Scenarios', value: telemetry.pendingScenarios, color: 'text-amber-400' },
          { label: 'Detection Rate', value: `${telemetry.detectionRate}%`, color: 'text-cyan-400' },
          { label: 'Avg Execution Time', value: `${telemetry.avgTime} ms`, color: 'text-teal-300' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-400 font-medium">{kpi.label}</div>
            <div className={`text-xl font-bold mt-1 font-mono ${kpi.color}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {runAllProgress && (
        <div className="p-3 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-xs font-semibold text-cyan-200 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          {runAllProgress}
        </div>
      )}
      {message && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-200">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs font-semibold text-red-300">
          {error}
        </div>
      )}

      {/* Judge Guided Demonstration Panel */}
      {showJudgeGuide && (
        <div className="bg-teal-950/30 border border-teal-500/30 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-teal-300">Judge Guided Demonstration — Payload Tampering Walkthrough</h2>
              <p className="text-xs text-slate-400">
                Compare a legitimate verification against a tampered payload attack on the same product.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={runJudgeBaseline}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-semibold hover:bg-emerald-500/30"
              >
                1. Run Normal Verification ({tamperProductId})
              </button>
              <button
                onClick={() => {
                  setSelectedKey('tamper-signature');
                  executeSingleAttack('tamper-signature');
                }}
                disabled={executing}
                className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 border border-red-500/40 text-xs font-semibold hover:bg-red-500/30"
              >
                2. Launch Modified Payload Attack
              </button>
            </div>
          </div>
          {judgeBaseline && (
            <div className="p-3 rounded-lg bg-slate-950/70 border border-emerald-500/30 text-xs flex items-center justify-between">
              <span className="text-slate-300">
                Normal Verification of <strong className="font-mono text-white">{tamperProductId}</strong>:{' '}
                <strong className="text-emerald-400">{judgeBaseline.status}</strong> (Ed25519 signature_valid=
                {String(judgeBaseline.signature_valid)})
              </span>
              <StatusBadge value={judgeBaseline.status} />
            </div>
          )}
        </div>
      )}

      {/* Main Lab Grid: Scenario Selector + Config Workspace + Pipeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Scenario Selector */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
            Attack Scenario Selector
          </div>
          {SCENARIOS.map((sc) => {
            const latest = latestByScenario[sc.key];
            const isSelected = selectedKey === sc.key;
            return (
              <button
                key={sc.key}
                type="button"
                onClick={() => {
                  setSelectedKey(sc.key);
                  if (latest) setActiveReport(latest);
                }}
                className={`w-full text-left p-4 rounded-xl border transition-all ${
                  isSelected
                    ? 'bg-cyan-500/10 border-cyan-400/70 shadow-lg shadow-cyan-500/5'
                    : 'bg-slate-900/75 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-slate-950 border border-slate-700 flex items-center justify-center text-xs font-bold text-cyan-300">
                      {sc.code}
                    </span>
                    <span className="text-sm font-bold text-white">{sc.name}</span>
                  </div>
                  <StatusBadge value={sc.severity} />
                </div>
                <p className="text-xs text-slate-400 mb-2">{sc.objective}</p>
                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-800/80">
                  <span className="text-slate-500 truncate max-w-[60%]">{sc.mechanism}</span>
                  {latest ? (
                    <StatusBadge value={latest.passed ? 'TEST PASSED' : 'TEST FAILED'} />
                  ) : (
                    <StatusBadge value="PENDING" />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Configuration Workspace + Live Pipeline */}
        <div className="lg:col-span-8 space-y-6">
          {/* Configuration Workspace */}
          <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300">
                    Scenario {selectedScenario.code}
                  </span>
                  <h2 className="text-base font-bold text-white">{selectedScenario.name}</h2>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  <strong>Vulnerability:</strong> {selectedScenario.vulnerability} •{' '}
                  <strong>Expected:</strong> <span className="font-mono text-cyan-300">{selectedScenario.expectedOutcome}</span>
                </p>
              </div>
              <button
                onClick={() => executeSingleAttack(selectedKey)}
                disabled={executing || runningAll}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-extrabold transition-colors disabled:opacity-50"
              >
                {executing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Swords className="w-4 h-4" />}
                {executing ? 'Executing Attack...' : 'EXECUTE ATTACK'}
              </button>
            </div>

            {/* Scenario-Specific Parameters */}
            {selectedKey === 'tamper-signature' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Target Product</label>
                  <select
                    value={tamperProductId}
                    onChange={(e) => setTamperProductId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                  >
                    {products.map((p) => (
                      <option key={p.product_id} value={p.product_id}>
                        {p.product_id} — {p.name}
                      </option>
                    ))}
                  </select>
                  {tamperProduct && (
                    <div className="text-[11px] text-slate-500 mt-1">
                      Original: <span className="font-mono text-slate-300">{tamperProduct.batch_number}</span> /{' '}
                      <span className="font-mono text-slate-300">{tamperProduct.expiry_date}</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Forged Batch Number</label>
                  <input
                    type="text"
                    value={tamperBatch}
                    onChange={(e) => setTamperBatch(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-red-500/40 rounded-lg text-red-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Forged Expiry Date</label>
                  <input
                    type="date"
                    value={tamperExpiry}
                    onChange={(e) => setTamperExpiry(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-red-500/40 rounded-lg text-red-300 font-mono"
                  />
                </div>
              </div>
            )}

            {selectedKey === 'unauthorised-transfer' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Target Product</label>
                  <select
                    value={unauthProductId}
                    onChange={(e) => setUnauthProductId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                  >
                    {products.map((p) => (
                      <option key={p.product_id} value={p.product_id}>
                        {p.product_id} — {p.name}
                      </option>
                    ))}
                  </select>
                  {unauthProduct && (
                    <div className="text-[11px] text-cyan-300 mt-1">
                      Current Custodian: <strong>{unauthProduct.current_custodian_name}</strong>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Unauthorised Sender (Impostor)</label>
                  <select
                    value={unauthImpostorOrgId}
                    onChange={(e) => setUnauthImpostorOrgId(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-red-500/40 rounded-lg text-red-300"
                  >
                    {nonCustodianOrgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Recipient Organisation</label>
                  <select
                    value={unauthRecipientOrgId}
                    onChange={(e) => setUnauthRecipientOrgId(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
                  >
                    {nonCustodianOrgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {selectedKey === 'replay-transfer' && (
              <div className="text-xs">
                <label className="block font-semibold text-slate-300 mb-1">
                  Select Previously Processed Transfer (Event ID to Replay)
                </label>
                <select
                  value={replayTransferId}
                  onChange={(e) => setReplayTransferId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                >
                  {transfers
                    .filter((t) => t.status === 'ACCEPTED' || t.status === 'PENDING')
                    .map((t) => (
                      <option key={t.transfer_id} value={t.transfer_id}>
                        {t.transfer_id} | {t.product_id} | event_id={t.event_id} ({t.status})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {selectedKey === 'duplicate-scan' && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Target Product</label>
                  <select
                    value={dupProductId}
                    onChange={(e) => setDupProductId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                  >
                    {products.map((p) => (
                      <option key={p.product_id} value={p.product_id}>
                        {p.product_id} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Scan 1 Location</label>
                  <input
                    type="text"
                    value={dupLoc1}
                    onChange={(e) => setDupLoc1(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white mb-1"
                  />
                  <div className="flex gap-1">
                    <input value={dupLat1} onChange={(e) => setDupLat1(e.target.value)} className="w-1/2 px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[11px]" />
                    <input value={dupLon1} onChange={(e) => setDupLon1(e.target.value)} className="w-1/2 px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[11px]" />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Scan 2 Location</label>
                  <input
                    type="text"
                    value={dupLoc2}
                    onChange={(e) => setDupLoc2(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-red-500/40 rounded-lg text-red-300 mb-1"
                  />
                  <div className="flex gap-1">
                    <input value={dupLat2} onChange={(e) => setDupLat2(e.target.value)} className="w-1/2 px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[11px]" />
                    <input value={dupLon2} onChange={(e) => setDupLon2(e.target.value)} className="w-1/2 px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[11px]" />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Time Delta (seconds)</label>
                  <input
                    type="number"
                    min={1}
                    value={dupSeconds}
                    onChange={(e) => setDupSeconds(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                  />
                </div>
              </div>
            )}

            {selectedKey === 'unknown-product' && (
              <div className="text-xs">
                <label className="block font-semibold text-slate-300 mb-1">Unregistered Product ID</label>
                <input
                  type="text"
                  value={unknownProductId}
                  onChange={(e) => setUnknownProductId(e.target.value)}
                  placeholder="e.g. MED-FAKE-2026"
                  className="w-full max-w-sm px-3 py-2 bg-slate-950 border border-red-500/40 rounded-lg text-red-300 font-mono"
                />
              </div>
            )}
          </div>

          {/* Live Security Pipeline Visualisation */}
          <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-cyan-400" />
                Live Backend Security Pipeline
              </h3>
              {activeReport && (
                <span className="text-[11px] font-mono text-slate-400">
                  Run {activeReport.run_id} • {activeReport.execution_time_ms.toFixed(1)} ms
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {PIPELINE_ORDER.map((stageName, idx) => {
                const isProcessing = (executing || runningAll) && pipelineTick === idx;
                const stageData =
                  !executing && !runningAll && activeReport?.test_key === selectedKey
                    ? parsedStages.find((s) => s.stage === stageName)
                    : undefined;

                const status = isProcessing
                  ? 'processing'
                  : stageData
                    ? stageData.status
                    : 'pending';

                return (
                  <div
                    key={stageName}
                    className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 transition-all ${
                      status === 'processing'
                        ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                        : status === 'passed'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : status === 'rejected'
                            ? 'bg-red-500/15 border-red-500/40 text-red-200'
                            : status === 'not_applicable'
                              ? 'bg-slate-950/40 border-slate-800/70 text-slate-500'
                              : 'bg-slate-950/60 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {status === 'processing' ? (
                        <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                      ) : status === 'passed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : status === 'rejected' ? (
                        <XCircle className="w-4 h-4 text-red-400" />
                      ) : status === 'not_applicable' ? (
                        <MinusCircle className="w-4 h-4 text-slate-600" />
                      ) : (
                        <Clock className="w-4 h-4 text-slate-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold">
                        {idx + 1}. {stageName}
                      </div>
                      <div className="text-[11px] opacity-80 truncate">
                        {status === 'processing'
                          ? 'Evaluating...'
                          : stageData?.detail || (status === 'not_applicable' ? 'Not applicable' : 'Awaiting execution')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Incident Report & Legitimate vs Malicious Comparison */}
      {activeReport && (
        <div className="space-y-6">
          {/* Side-by-Side Legitimate vs Malicious */}
          {parsedComparison && (
            <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-bold text-white">
                  Parallel Execution Comparison — {activeReport.attack_name}
                </h2>
                <span className="text-xs font-mono text-cyan-300">{activeReport.security_mechanism}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-300 uppercase mb-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    Legitimate Transaction (Accepted)
                  </div>
                  <div className="text-xs text-slate-200 mb-1">{parsedComparison.legitimate_action}</div>
                  <div className="text-xs font-mono text-emerald-300 font-bold">
                    {parsedComparison.legitimate_result}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30">
                  <div className="flex items-center gap-2 text-xs font-bold text-red-300 uppercase mb-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    Malicious Transaction (Blocked)
                  </div>
                  <div className="text-xs text-slate-200 mb-1">{parsedComparison.malicious_action}</div>
                  <div className="text-xs font-mono text-red-300 font-bold">
                    {parsedComparison.malicious_result}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Detailed Incident Report */}
          <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <FileSearch className="w-5 h-5 text-cyan-400" />
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Incident Report — {activeReport.attack_name} ({activeReport.run_id})
                  </h2>
                  <div className="text-xs text-slate-400">
                    HTTP {activeReport.http_status ?? 200} • Product:{' '}
                    <span className="font-mono text-cyan-300">{activeReport.target_product || 'N/A'}</span> • Org:{' '}
                    {activeReport.related_organisation || 'N/A'} • Event ID:{' '}
                    <span className="font-mono text-amber-300">{activeReport.security_event_id || 'N/A'}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge value={activeReport.passed ? 'ATTACK BLOCKED' : 'FAILED'} />
                <StatusBadge value={activeReport.passed ? 'TEST PASSED' : 'TEST FAILED'} />
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200">
              <strong className="text-cyan-300">Decision Reason: </strong>
              {activeReport.details}
            </div>

            {/* Expandable Readable Sections + Raw JSON */}
            <div className="space-y-2">
              {[
                { key: 'request', title: 'Attack Request Details', body: activeReport.attack_request_json },
                { key: 'validation', title: 'Backend Validation Checks', body: activeReport.validation_steps_json },
                { key: 'response', title: 'Actual Backend Response', body: activeReport.actual_response_json },
              ].map((sec) => (
                <div key={sec.key} className="border border-slate-800 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection(sec.key)}
                    className="w-full px-4 py-2.5 bg-slate-950/60 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-slate-800/50"
                  >
                    <span>{sec.title}</span>
                    {openSections[sec.key] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                  {openSections[sec.key] && (
                    <div className="p-3 bg-slate-950 text-xs font-mono text-cyan-300 overflow-x-auto">
                      {sec.body || 'Detailed backend telemetry unavailable for this record.'}
                    </div>
                  )}
                </div>
              ))}

              <div className="border border-slate-800 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection('rawJson')}
                  className="w-full px-4 py-2.5 bg-slate-950/60 flex items-center justify-between text-xs font-semibold text-slate-400 hover:bg-slate-800/50"
                >
                  <span className="flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5" />
                    Raw JSON Technical Inspection
                  </span>
                  {openSections.rawJson ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
                {openSections.rawJson && (
                  <pre className="p-3 bg-slate-950 text-[11px] font-mono text-slate-300 overflow-x-auto">
                    {JSON.stringify(activeReport, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Searchable Attack Execution History */}
      <div className="bg-slate-900/75 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-400" />
            Searchable Attack Execution History ({filteredHistory.length})
          </h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search scenario, product, run ID..."
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Incident Ref</th>
                <th className="px-4 py-3 font-semibold">Scenario</th>
                <th className="px-4 py-3 font-semibold">Product ID</th>
                <th className="px-4 py-3 font-semibold">Actual Result</th>
                <th className="px-4 py-3 font-semibold">Test Status</th>
                <th className="px-4 py-3 font-semibold">Response Time</th>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No attack executions recorded yet. Select a scenario and click EXECUTE ATTACK.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((r) => (
                  <tr
                    key={r.run_id}
                    onClick={() => {
                      setActiveReport(r);
                      setSelectedKey(r.test_key as ScenarioKey);
                    }}
                    className={`cursor-pointer hover:bg-slate-800/50 ${
                      activeReport?.run_id === r.run_id ? 'bg-cyan-500/10' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-cyan-300">{r.run_id}</td>
                    <td className="px-4 py-3 font-semibold text-white">{r.attack_name}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{r.target_product || '—'}</td>
                    <td className="px-4 py-3 font-mono text-slate-200">{r.actual_outcome}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={r.passed ? 'TEST PASSED' : 'TEST FAILED'} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">{r.execution_time_ms.toFixed(1)} ms</td>
                    <td className="px-4 py-3 text-slate-400">{new Date(r.created_at).toLocaleString()}</td>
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
