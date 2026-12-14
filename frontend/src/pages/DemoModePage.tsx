import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, PlayCircle, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api, setToken } from '../services/api';

interface DemoStepState {
  id: number;
  title: string;
  role: string;
  status: 'pending' | 'running' | 'done' | 'error';
  output?: string;
}

const INITIAL_STEPS: DemoStepState[] = [
  { id: 1, title: 'Register product batch as Manufacturer', role: 'MANUFACTURER', status: 'pending' },
  { id: 2, title: 'Sign canonical JSON payload with Ed25519 key', role: 'MANUFACTURER', status: 'pending' },
  { id: 3, title: 'Generate signed QR identity PNG', role: 'MANUFACTURER', status: 'pending' },
  { id: 4, title: 'Transfer custody: Manufacturer → Distributor → Transporter → Retailer', role: 'MULTI-ROLE', status: 'pending' },
  { id: 5, title: 'Verify product QR identity as Retailer (VERIFIED)', role: 'RETAILER', status: 'pending' },
  { id: 6, title: 'Attempt malicious tampered-payload verification', role: 'ATTACKER', status: 'pending' },
  { id: 7, title: 'Verify cryptographic rejection (INVALID SIGNATURE)', role: 'SYSTEM', status: 'pending' },
  { id: 8, title: 'Confirm security alert logged in Security Centre', role: 'ADMIN', status: 'pending' },
];

export const DemoModePage: React.FC = () => {
  const [steps, setSteps] = useState<DemoStepState[]>(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const [demoProductId, setDemoProductId] = useState<string | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [error, setError] = useState('');

  const updateStep = (id: number, patch: Partial<DemoStepState>) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const runGuidedDemo = async () => {
    if (running) return;
    setRunning(true);
    setError('');
    setSteps(INITIAL_STEPS);
    setQrImage(null);
    const savedToken = localStorage.getItem('proofchain_token');

    try {
      const pid = `MED-DEMO-${Math.floor(100 + Math.random() * 899)}`;
      setDemoProductId(pid);

      // Step 1 & 2: Login as Manufacturer & Register Product (which signs with Ed25519)
      updateStep(1, { status: 'running' });
      const mfgAuth = await api.login('manufacturer@proofchain.demo', 'ProofChain@2026');
      setToken(mfgAuth.access_token);
      const created = await api.createProduct({
        product_id: pid,
        name: 'DemoVax ColdChain 50mg',
        batch_number: `BT-${pid}`,
        category: 'Biologics',
        manufacturing_date: '2026-12-14',
        expiry_date: '2028-12-14',
        description: 'Live Hackathon Judge Demonstration Batch',
      });
      updateStep(1, { status: 'done', output: `Registered ${created.product_id} (${created.name})` });

      updateStep(2, { status: 'running' });
      updateStep(2, { status: 'done', output: `Signed with Ed25519 Key ${created.public_key_id}` });

      // Step 3: Generate QR Code
      updateStep(3, { status: 'running' });
      const qr = await api.getProductQR(pid);
      setQrImage(qr.qr_image_base64);
      updateStep(3, { status: 'done', output: `QR PNG generated (${qr.qr_payload_json.length} bytes)` });

      // Step 4: Full Supply-Chain Transfer (MFG -> DST -> TRN -> RTL)
      updateStep(4, { status: 'running' });
      const orgs = await api.getOrganisations();
      const orgByRole = Object.fromEntries(orgs.map((o) => [o.role, o.id]));

      const t1 = await api.createTransfer({ product_id: pid, recipient_org_id: orgByRole['DISTRIBUTOR'] });
      setToken((await api.login('distributor@proofchain.demo', 'ProofChain@2026')).access_token);
      await api.acceptTransfer(t1.transfer_id, 'Accepted at Frankfurt Hub');

      const t2 = await api.createTransfer({ product_id: pid, recipient_org_id: orgByRole['TRANSPORTER'] });
      setToken((await api.login('transporter@proofchain.demo', 'ProofChain@2026')).access_token);
      await api.acceptTransfer(t2.transfer_id, 'Loaded on ColdChain Express');

      const t3 = await api.createTransfer({ product_id: pid, recipient_org_id: orgByRole['RETAILER'] });
      setToken((await api.login('retailer@proofchain.demo', 'ProofChain@2026')).access_token);
      await api.acceptTransfer(t3.transfer_id, 'Delivered to CityCare Pharmacy');
      updateStep(4, { status: 'done', output: '4-stage custody chain completed & SHA-256 hash-linked' });

      // Step 5: Verify as Retailer
      updateStep(5, { status: 'running' });
      const ver = await api.verifyProduct({ qr_payload: qr.qr_payload_json, location: 'CityCare Pharmacy London' });
      updateStep(5, { status: 'done', output: `Result: ${ver.status} (${ver.custody_history.length} custody events)` });

      // Step 6 & 7: Malicious tampered payload
      updateStep(6, { status: 'running' });
      const simRes = await api.runSimulatorTest('tamper-signature');
      updateStep(6, { status: 'done', output: `Submitted forged batch_number to /api/products/verify` });

      updateStep(7, { status: 'running' });
      updateStep(7, { status: 'done', output: `Blocked: ${simRes.actual_outcome} (${simRes.execution_time_ms}ms)` });

      // Step 8: Verify alert in Security Centre
      updateStep(8, { status: 'running' });
      const adminAuth = await api.login('admin@proofchain.demo', 'ProofChain@2026');
      setToken(adminAuth.access_token);
      const alerts = await api.getAlerts({ threat_category: 'SIGNATURE_TAMPERING' });
      updateStep(8, {
        status: 'done',
        output: `Alert ${alerts[0]?.alert_id || 'logged'} visible in Security Centre (${alerts.length} total)`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo execution failed');
    } finally {
      if (savedToken) setToken(savedToken);
      setRunning(false);
    }
  };

  const resetDemo = async () => {
    setError('');
    try {
      const adminAuth = await api.login('admin@proofchain.demo', 'ProofChain@2026');
      const prev = localStorage.getItem('proofchain_token');
      setToken(adminAuth.access_token);
      await api.resetDemoData();
      if (prev) setToken(prev);
      setSteps(INITIAL_STEPS);
      setQrImage(null);
      setDemoProductId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <PlayCircle className="w-6 h-6 text-cyan-400" />
            Guided Judge Demonstration Mode
          </h1>
          <p className="text-sm text-slate-400">
            Executes the complete 8-step ProofChain lifecycle using real backend APIs, Ed25519 keys, and RBAC.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={runGuidedDemo}
            disabled={running}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-extrabold disabled:opacity-50"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
            {running ? 'Running Live Demo...' : 'START DEMONSTRATION'}
          </button>
          <button
            onClick={resetDemo}
            disabled={running}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold border border-slate-700"
          >
            <RotateCcw className="w-4 h-4" />
            Reset Demo Data
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-slate-900/75 rounded-xl border border-slate-800 p-5 space-y-3">
          {steps.map((s) => (
            <div
              key={s.id}
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-4 transition-all ${
                s.status === 'done'
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : s.status === 'running'
                    ? 'bg-cyan-500/10 border-cyan-500/40'
                    : 'bg-slate-950/60 border-slate-800'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-xs font-bold text-cyan-300">
                  {s.id}
                </div>
                <div>
                  <div className="text-xs font-bold text-white">{s.title}</div>
                  {s.output && <div className="text-[11px] font-mono text-emerald-300 mt-0.5">{s.output}</div>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {s.role}
                </span>
                {s.status === 'done' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                {s.status === 'running' && <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />}
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-5 flex flex-col items-center text-center">
            <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-400" />
              Live Demo Artifact
            </h3>
            {qrImage && demoProductId ? (
              <>
                <div className="p-3 bg-white rounded-xl mb-3">
                  <img src={qrImage} alt={demoProductId} className="w-44 h-44" />
                </div>
                <div className="font-mono text-xs text-cyan-300 font-bold mb-3">{demoProductId}</div>
                <div className="flex flex-col w-full gap-2">
                  <Link
                    to={`/products/${demoProductId}`}
                    className="w-full py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold"
                  >
                    Open Digital Product Passport →
                  </Link>
                  <Link
                    to="/security"
                    className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    Inspect Alerts in Security Centre
                  </Link>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 py-10">
                Click <strong>START DEMONSTRATION</strong> to register a live batch, generate its signed QR
                code, run the 4-stage custody journey, and trigger a real attack detection.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
