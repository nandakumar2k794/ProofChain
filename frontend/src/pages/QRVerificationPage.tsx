import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  MapPin,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { ProductVerifyResponse } from '../types';

export const QRVerificationPage: React.FC = () => {
  const [productId, setProductId] = useState('MED-0901');
  const [qrPayload, setQrPayload] = useState('');
  const [location, setLocation] = useState('CityCare Pharmacy Verification Terminal');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [verifying, setVerifying] = useState(false);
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
    setError('');
    setVerifying(true);
    try {
      const payloadToSend = overridePayload ?? (qrPayload.trim() || undefined);
      const idToSend = overrideId ?? (!payloadToSend ? productId.trim() : undefined);
      const res = await api.verifyProduct({
        product_id: idToSend,
        qr_payload: payloadToSend,
        location: location.trim() || 'Verification Terminal',
        latitude: latitude ? parseFloat(latitude) : undefined,
        longitude: longitude ? parseFloat(longitude) : undefined,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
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
    } catch (err) {
      setScanning(false);
      setCameraError(
        'Camera unavailable or permission denied. Use manual Product ID entry, JSON payload, or QR image upload below.'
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

  const bannerConfig =
    result?.status === 'VERIFIED'
      ? {
          bg: 'bg-emerald-50 border-emerald-300 text-emerald-900',
          icon: <ShieldCheck className="w-7 h-7 text-emerald-600" />,
        }
      : result?.status === 'SUSPICIOUS'
        ? {
            bg: 'bg-amber-50 border-amber-300 text-amber-900',
            icon: <AlertTriangle className="w-7 h-7 text-amber-600" />,
          }
        : {
            bg: 'bg-red-50 border-red-300 text-red-900',
            icon: <XCircle className="w-7 h-7 text-red-600" />,
          };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">QR Identity &amp; Custody Verification</h1>
        <p className="text-sm text-slate-500">
          Verify Ed25519 product signatures, custody consistency, and behavioural scan anomalies. Note: A QR
          code proves cryptographic identity, not physical packaging authenticity alone.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Scanner & Manual Entry */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-cyan-600" />
                Camera &amp; Image QR Scanner
              </h2>
              <div className="flex items-center gap-2">
                {!scanning ? (
                  <button
                    onClick={startCamera}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Open Camera
                  </button>
                ) : (
                  <button
                    onClick={stopCamera}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                  >
                    <CameraOff className="w-3.5 h-3.5" />
                    Stop Camera
                  </button>
                )}
              </div>
            </div>

            <div
              id="qr-reader"
              className={`rounded-lg overflow-hidden bg-slate-900 ${scanning ? 'min-h-[240px]' : 'h-0'}`}
            />
            <div id="qr-file-reader" className="hidden" />

            {cameraError && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                {cameraError}
              </div>
            )}

            <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-300 hover:border-cyan-500 text-xs font-semibold text-slate-600 cursor-pointer">
              <Upload className="w-4 h-4 text-cyan-600" />
              Upload QR PNG Image
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-slate-800">Manual Product ID or Signed Payload</h2>
            {error && (
              <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product ID</label>
              <input
                type="text"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                placeholder="e.g. MED-0901 or MED-1001"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Signed QR JSON Payload (optional — overrides Product ID)
              </label>
              <textarea
                rows={3}
                value={qrPayload}
                onChange={(e) => setQrPayload(e.target.value)}
                placeholder='{"product_id":"MED-0901",...}'
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                Scan Location (Demo Telemetry)
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Lat (optional)"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Lon (optional)"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              onClick={() => runVerification()}
              disabled={verifying}
              className="w-full py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {verifying ? 'Verifying Cryptographic Signature...' : 'Verify Product Identity'}
            </button>
          </div>
        </div>

        {/* Right: Verification Result */}
        <div className="lg:col-span-7">
          {!result ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-400">
              <ShieldCheck className="w-12 h-12 mx-auto mb-3 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">
                Scan a QR code or enter a Product ID to run cryptographic verification.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Status Banner */}
              <div className={`p-5 rounded-xl border-2 flex items-start gap-4 ${bannerConfig.bg}`}>
                {bannerConfig.icon}
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-lg font-extrabold tracking-wide">{result.status}</span>
                    {result.scan_id && (
                      <span className="text-xs font-mono opacity-75">Scan: {result.scan_id}</span>
                    )}
                  </div>
                  <p className="text-sm font-medium">{result.message}</p>
                </div>
              </div>

              {/* 3 Independent Verification Checks */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold uppercase">Identity &amp; Ed25519</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-bold">
                    {result.signature_valid ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600" />
                    )}
                    {result.signature_valid ? 'Signature Valid' : 'Invalid Signature'}
                  </div>
                </div>
                <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold uppercase">Custody Chain</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-bold">
                    {result.custody_consistent ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600" />
                    )}
                    {result.custody_consistent ? 'Hash-Consistent' : 'Inconsistent'}
                  </div>
                </div>
                <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold uppercase">Behavioural Scans</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-bold">
                    {result.alerts_triggered.length === 0 ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-amber-600" />
                    )}
                    {result.alerts_triggered.length === 0
                      ? 'Normal Activity'
                      : `${result.alerts_triggered.length} Alert(s)`}
                  </div>
                </div>
              </div>

              {/* Product Details */}
              {result.product && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-800 mb-3">Product &amp; Custodian Details</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <div className="text-slate-400">Product Name</div>
                      <div className="font-semibold text-slate-800">{result.product.name}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Batch Number</div>
                      <div className="font-mono font-semibold text-slate-800">{result.product.batch_number}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Manufacturer</div>
                      <div className="font-semibold text-slate-800">{result.product.manufacturer_name}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Current Custodian</div>
                      <div className="font-semibold text-cyan-700">{result.product.current_custodian_name}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Mfg / Expiry</div>
                      <div className="font-mono text-slate-700">
                        {result.product.manufacturing_date} → {result.product.expiry_date}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Product Status</div>
                      <StatusBadge value={result.product.status} />
                    </div>
                  </div>
                </div>
              )}

              {/* Custody History */}
              {result.custody_history.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-800 mb-3">Verified Custody Chain</h3>
                  <div className="space-y-2.5">
                    {result.custody_history.map((ev, idx) => (
                      <div key={ev.event_id} className="flex items-start gap-3 text-xs">
                        <div className="w-6 h-6 rounded-full bg-navy-900 text-cyan-400 flex items-center justify-center font-bold shrink-0">
                          {idx + 1}
                        </div>
                        <div className="flex-1 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>{ev.event_type.replace(/_/g, ' ')}</span>
                            <span className="text-slate-400 font-normal">
                              {new Date(ev.timestamp).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-slate-600 mt-0.5">
                            {ev.actor_org_name} ({ev.actor_org_role}) • {ev.location}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-1 truncate">
                            SHA-256: {ev.event_hash}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
