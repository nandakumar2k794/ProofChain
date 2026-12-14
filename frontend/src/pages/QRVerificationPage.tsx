import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  MapPin,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { ProductVerifyResponse } from '../types';
import { StatusBadge } from '../components/StatusBadge';

const VERIFICATION_STAGES = [
  '1. Checking product registration',
  '2. Validating manufacturer Ed25519 signature',
  '3. Checking organisation authority & key status',
  '4. Validating SHA-256 custody history',
  '5. Checking suspicious scan activity',
];

export const QRVerificationPage: React.FC = () => {
  const [productId, setProductId] = useState('MED-0901');
  const [qrPayload, setQrPayload] = useState('');
  const [location, setLocation] = useState('CityCare Pharmacy Verification Terminal');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [activeStage, setActiveStage] = useState<number>(-1);
  const [result, setResult] = useState<ProductVerifyResponse | null>(null);
  const [error, setError] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    return () => {
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const runVerification = async (overridePayload?: string, overrideId?: string) => {
    if (verifying) return;
    setError('');
    setResult(null);
    setVerifying(true);
    setActiveStage(0);

    try {
      const payloadToSend = overridePayload ?? (qrPayload.trim() || undefined);
      const idToSend = overrideId ?? (!payloadToSend ? productId.trim() : undefined);

      const apiPromise = api.verifyProduct({
        product_id: idToSend,
        qr_payload: payloadToSend,
        location: location.trim() || 'Verification Terminal',
        latitude: latitude ? parseFloat(latitude) : undefined,
        longitude: longitude ? parseFloat(longitude) : undefined,
      });

      // Staged visual progression while real verification executes
      for (let i = 0; i < VERIFICATION_STAGES.length; i++) {
        setActiveStage(i);
        await new Promise((r) => setTimeout(r, 180));
      }

      const res = await apiPromise;
      setActiveStage(VERIFICATION_STAGES.length);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
      setActiveStage(-1);
    } finally {
      setVerifying(false);
    }
  };

  const startCamera = async () => {
    setCameraError('');
    try {
      const qr = new Html5Qrcode('qr-reader');
      scannerRef.current = qr;
      setScanning(true);
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          setQrPayload(decodedText);
          await qr.stop();
          setScanning(false);
          await runVerification(decodedText);
        },
        () => {}
      );
    } catch {
      setScanning(false);
      setCameraError(
        'Camera unavailable or permission denied. Use manual Product ID entry, JSON payload, or QR image upload.'
      );
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current?.isScanning) {
      await scannerRef.current.stop();
    }
    setScanning(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    try {
      const qr = new Html5Qrcode('qr-file-reader');
      const decoded = await qr.scanFile(file, true);
      setQrPayload(decoded);
      await runVerification(decoded);
    } catch {
      setCameraError('Could not decode a valid QR code from the uploaded image.');
    }
  };

  const stagePassed = (idx: number): boolean | null => {
    if (!result) return null;
    if (idx === 0) return result.product_exists;
    if (idx === 1) return result.signature_valid;
    if (idx === 2) return result.manufacturer_authorised;
    if (idx === 3) return result.custody_consistent;
    if (idx === 4) return result.alerts_triggered.length === 0;
    return true;
  };

  const bannerConfig =
    result?.status === 'VERIFIED'
      ? {
          bg: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200',
          icon: <ShieldCheck className="w-7 h-7 text-emerald-400" />,
        }
      : result?.status === 'SUSPICIOUS'
        ? {
            bg: 'bg-amber-500/15 border-amber-500/40 text-amber-200',
            icon: <AlertTriangle className="w-7 h-7 text-amber-400" />,
          }
        : {
            bg: 'bg-red-500/15 border-red-500/40 text-red-200',
            icon: <XCircle className="w-7 h-7 text-red-400" />,
          };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Advanced Product Verification</h1>
        <p className="text-sm text-slate-400">
          5-stage cryptographic &amp; behavioural verification. Note: QR codes prove cryptographic identity,
          not physical packaging authenticity alone.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Scanner & Manual Entry */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-cyan-400" />
                Camera &amp; Image QR Scanner
              </h2>
              {!scanning ? (
                <button
                  onClick={startCamera}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Open Camera
                </button>
              ) : (
                <button
                  onClick={stopCamera}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 border border-red-500/40 text-xs font-semibold"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Stop Camera
                </button>
              )}
            </div>

            <div
              id="qr-reader"
              className={`rounded-lg overflow-hidden bg-slate-950 ${scanning ? 'min-h-[240px]' : 'h-0'}`}
            />
            <div id="qr-file-reader" className="hidden" />

            {cameraError && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                {cameraError}
              </div>
            )}

            <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-slate-700 hover:border-cyan-500/60 text-xs font-semibold text-slate-300 cursor-pointer">
              <Upload className="w-4 h-4 text-cyan-400" />
              Upload QR PNG Image
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">Manual Product ID or Signed Payload</h2>
            {error && (
              <div className="p-2.5 rounded bg-red-500/15 border border-red-500/30 text-xs text-red-300">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Product ID</label>
              <input
                type="text"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                placeholder="e.g. MED-0901 or MED-1001"
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Signed QR JSON Payload (optional)
              </label>
              <textarea
                rows={3}
                value={qrPayload}
                onChange={(e) => setQrPayload(e.target.value)}
                placeholder='{"product_id":"MED-0901",...}'
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg text-cyan-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                Scan Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Lat (optional)"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
              <input
                type="text"
                placeholder="Lon (optional)"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <button
              onClick={() => runVerification()}
              disabled={verifying}
              className="w-full py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold transition-colors disabled:opacity-50"
            >
              {verifying ? 'Running 5-Stage Verification...' : 'Verify Product Identity'}
            </button>
          </div>
        </div>

        {/* Right: Staged Pipeline & Result */}
        <div className="lg:col-span-7 space-y-4">
          {/* 5-Stage Verification Pipeline */}
          <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
              Verification Pipeline Stages
            </h3>
            <div className="space-y-2">
              {VERIFICATION_STAGES.map((label, idx) => {
                const passed = stagePassed(idx);
                const isRunning = verifying && activeStage === idx;
                const isDone = result !== null || activeStage > idx;

                return (
                  <div
                    key={label}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-xs transition-all ${
                      isRunning
                        ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-200'
                        : passed === true
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : passed === false
                            ? 'bg-red-500/10 border-red-500/30 text-red-200'
                            : 'bg-slate-950/60 border-slate-800 text-slate-400'
                    }`}
                  >
                    <span className="font-medium">{label}</span>
                    {isRunning ? (
                      <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                    ) : isDone && passed === true ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : isDone && passed === false ? (
                      <XCircle className="w-4 h-4 text-red-400" />
                    ) : (
                      <span className="text-[11px] text-slate-600">Pending</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {result && (
            <>
              <div className={`p-5 rounded-xl border-2 flex items-start gap-4 ${bannerConfig.bg}`}>
                {bannerConfig.icon}
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-lg font-extrabold tracking-wide">{result.status}</span>
                    {result.scan_id && <span className="text-xs font-mono opacity-80">Scan: {result.scan_id}</span>}
                  </div>
                  <p className="text-sm font-medium">{result.message}</p>
                </div>
              </div>

              {result.product && (
                <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-5">
                  <h3 className="text-sm font-bold text-white mb-3">Product &amp; Custodian Details</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500">Product Name</div>
                      <div className="font-semibold text-white">{result.product.name}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Batch Number</div>
                      <div className="font-mono font-semibold text-white">{result.product.batch_number}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Manufacturer</div>
                      <div className="font-semibold text-slate-200">{result.product.manufacturer_name}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Current Custodian</div>
                      <div className="font-semibold text-cyan-300">{result.product.current_custodian_name}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Mfg / Expiry</div>
                      <div className="font-mono text-slate-300">
                        {result.product.manufacturing_date} → {result.product.expiry_date}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Product Status</div>
                      <StatusBadge value={result.product.status} />
                    </div>
                  </div>
                </div>
              )}

              {result.alerts_triggered.length > 0 && (
                <div className="bg-slate-900/75 rounded-xl border border-amber-500/30 p-5 space-y-2">
                  <h3 className="text-sm font-bold text-amber-300 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4" />
                    Alerts Triggered During Verification ({result.alerts_triggered.length})
                  </h3>
                  {result.alerts_triggered.map((a) => (
                    <div key={a.alert_id} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-white">{a.threat_category}</span>
                        <StatusBadge value={a.severity} />
                      </div>
                      <p className="text-slate-300">{a.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
