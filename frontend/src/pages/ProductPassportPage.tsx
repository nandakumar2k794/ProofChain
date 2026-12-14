import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  KeyRound,
  Package,
  QrCode,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { SupplyChainJourney } from '../components/SupplyChainJourney';
import { api } from '../services/api';
import { Organisation, ProductDetail, QRCodeData } from '../types';

export const ProductPassportPage: React.FC = () => {
  const { productId } = useParams<{ productId: string }>();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [qr, setQr] = useState<QRCodeData | null>(null);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    setError('');
    Promise.all([api.getProduct(productId), api.getProductQR(productId), api.getOrganisations()])
      .then(([p, q, o]) => {
        setProduct(p);
        setQr(q);
        setOrgs(o);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load passport'))
      .finally(() => setLoading(false));
  }, [productId]);

  if (loading) {
    return <div className="text-sm text-slate-400 animate-pulse">Loading Digital Product Passport...</div>;
  }

  if (error || !product) {
    const custodyHistory = product.custody_history ?? [];
  const scanHistory = product.scan_history ?? [];
  const productAlerts = product.alerts ?? [];

  return (
      <div className="p-6 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
        {error || 'Product not found.'}
      </div>
    );
  }

  const custodyHistory = product.custody_history ?? [];
  const scanHistory = product.scan_history ?? [];
  const productAlerts = product.alerts ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/products"
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-white">Digital Product Passport</h1>
              <span className="font-mono text-sm px-2.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {product.product_id}
              </span>
              <StatusBadge value={product.status} />
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Cryptographic identity, custody provenance, scan telemetry, and alert history.
            </p>
          </div>
        </div>
      </div>

      {/* Identity & QR Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-slate-900/75 backdrop-blur-md border border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Package className="w-7 h-7 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">{product.name}</h2>
              <p className="text-xs text-slate-400 mt-1">{product.description || 'Pharmaceutical batch unit'}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-800 text-xs">
            <div>
              <div className="text-slate-500">Batch Number</div>
              <div className="font-mono font-bold text-white mt-0.5">{product.batch_number}</div>
            </div>
            <div>
              <div className="text-slate-500">Category</div>
              <div className="font-semibold text-slate-200 mt-0.5">{product.category}</div>
            </div>
            <div>
              <div className="text-slate-500">Manufacturer</div>
              <div className="font-semibold text-slate-200 mt-0.5">{product.manufacturer_name}</div>
            </div>
            <div>
              <div className="text-slate-500">Current Custodian</div>
              <div className="font-semibold text-cyan-300 mt-0.5">{product.current_custodian_name}</div>
            </div>
            <div>
              <div className="text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Manufacturing Date
              </div>
              <div className="font-mono text-slate-200 mt-0.5">{product.manufacturing_date}</div>
            </div>
            <div>
              <div className="text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Expiry Date
              </div>
              <div className="font-mono text-slate-200 mt-0.5">{product.expiry_date}</div>
            </div>
            <div>
              <div className="text-slate-500 flex items-center gap-1">
                <KeyRound className="w-3 h-3" /> Signing Key ID
              </div>
              <div className="font-mono text-cyan-300 mt-0.5">{product.public_key_id}</div>
            </div>
            <div>
              <div className="text-slate-500 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Ed25519 Signature
              </div>
              <div className="font-mono text-emerald-300 mt-0.5 truncate">{product.signature_b64}</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-slate-900/75 backdrop-blur-md border border-slate-800 rounded-xl p-6 flex flex-col items-center justify-center">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-300 mb-3">
            <QrCode className="w-4 h-4 text-cyan-400" />
            Signed Product QR Identity
          </div>
          {qr && (
            <div className="p-3 bg-white rounded-xl">
              <img src={qr.qr_image_base64} alt={product.product_id} className="w-40 h-40" />
            </div>
          )}
          <div className="text-[11px] text-slate-400 mt-3 text-center">
            Proves cryptographic identity of the registered batch record.
          </div>
        </div>
      </div>

      {/* Interactive Supply-Chain Journey */}
      <SupplyChainJourney
        history={custodyHistory}
        organisations={orgs}
        currentCustodianRole={product.current_custodian_role}
      />

      {/* Scan History & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-cyan-400" />
            Verification &amp; Scan History ({scanHistory.length})
          </h3>
          {scanHistory.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">No verification scans recorded yet.</div>
          ) : (
            <div className="space-y-2.5">
              {scanHistory.map((s) => (
                <div key={s.scan_id} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-slate-300">{s.scan_id}</span>
                    <StatusBadge value={s.verification_result} />
                  </div>
                  <div className="text-slate-400">
                    {s.location} • {new Date(s.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            Product Security Alerts ({productAlerts.length})
          </h3>
          {productAlerts.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">No security alerts for this product.</div>
          ) : (
            <div className="space-y-2.5">
              {productAlerts.map((a) => (
                <div key={a.alert_id} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-slate-200">{a.threat_category}</span>
                    <div className="flex gap-1.5">
                      <StatusBadge value={a.severity} />
                      <StatusBadge value={a.status} />
                    </div>
                  </div>
                  <p className="text-slate-400">{a.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
