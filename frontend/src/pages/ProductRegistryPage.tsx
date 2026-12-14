import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Download, ExternalLink, KeyRound, Plus, QrCode, Search, X } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { Product, QRCodeData } from '../types';

export const ProductRegistryPage: React.FC = () => {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [qrModal, setQrModal] = useState<QRCodeData | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const [form, setForm] = useState({
    product_id: '',
    name: '',
    batch_number: '',
    category: 'Antibiotics',
    manufacturing_date: '2026-12-14',
    expiry_date: '2028-12-14',
    description: '',
  });

  const loadProducts = async (q = search) => {
    setLoading(true);
    try {
      const data = await api.getProducts(q);
      setProducts(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts('');
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const created = await api.createProduct({
        product_id: form.product_id.trim() || undefined,
        name: form.name,
        batch_number: form.batch_number,
        category: form.category,
        manufacturing_date: form.manufacturing_date,
        expiry_date: form.expiry_date,
        description: form.description,
      });
      setShowCreate(false);
      setForm({
        product_id: '',
        name: '',
        batch_number: '',
        category: 'Antibiotics',
        manufacturing_date: '2026-12-14',
        expiry_date: '2028-12-14',
        description: '',
      });
      await loadProducts('');
      const qr = await api.getProductQR(created.product_id);
      setQrModal(qr);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register product');
    }
  };

  const openQR = async (productId: string) => {
    const qr = await api.getProductQR(productId);
    setQrModal(qr);
  };

  const copyPayload = () => {
    if (!qrModal) return;
    navigator.clipboard.writeText(qrModal.qr_payload_json);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Product Registry</h1>
          <p className="text-sm text-slate-400">
            Cryptographically signed product batches. Click any Product ID to open its Digital Product Passport.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search ID, name, batch..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                loadProducts(e.target.value);
              }}
              className="pl-9 pr-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>
          {user?.role === 'MANUFACTURER' && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Register Product
            </button>
          )}
        </div>
      </div>

      <div className="bg-slate-900/75 rounded-xl border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Product ID (Passport)</th>
                <th className="px-4 py-3 font-semibold">Product Name</th>
                <th className="px-4 py-3 font-semibold">Batch</th>
                <th className="px-4 py-3 font-semibold">Manufacturer</th>
                <th className="px-4 py-3 font-semibold">Current Custodian</th>
                <th className="px-4 py-3 font-semibold">Key ID</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Signed QR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                    Loading products...
                  </td>
                </tr>
              ) : (
                products.map((p) => (
                  <tr key={p.product_id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-bold">
                      <Link
                        to={`/products/${p.product_id}`}
                        className="inline-flex items-center gap-1.5 text-cyan-400 hover:underline"
                      >
                        {p.product_id}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-white">{p.name}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{p.batch_number}</td>
                    <td className="px-4 py-3 text-slate-300">{p.manufacturer_name}</td>
                    <td className="px-4 py-3 text-slate-200">
                      <span className="font-medium">{p.current_custodian_name}</span>
                      <span className="ml-1.5 text-[10px] text-slate-500">({p.current_custodian_role})</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-cyan-300">
                      <span className="inline-flex items-center gap-1">
                        <KeyRound className="w-3 h-3" />
                        {p.public_key_id}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => openQR(p.product_id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 font-semibold border border-cyan-500/30 transition-colors"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        View QR
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Product Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 rounded-xl max-w-lg w-full p-6 border border-slate-700 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white">Register &amp; Sign New Product</h2>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && (
              <div className="mb-3 p-2.5 rounded bg-red-500/15 border border-red-500/30 text-xs text-red-300">
                {error}
              </div>
            )}
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Product ID (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. MED-1001"
                    value={form.product_id}
                    onChange={(e) => setForm({ ...form, product_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Batch Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BT-2026-1001"
                    value={form.batch_number}
                    onChange={(e) => setForm({ ...form, batch_number: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. NeuroCare 100mg Vial"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Category *</label>
                  <input
                    type="text"
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Mfg Date *</label>
                  <input
                    type="date"
                    required
                    value={form.manufacturing_date}
                    onChange={(e) => setForm({ ...form, manufacturing_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-700 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm rounded-lg bg-cyan-500 text-slate-950 font-bold hover:bg-cyan-400"
                >
                  Sign &amp; Register Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Modal */}
      {qrModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 rounded-xl max-w-md w-full p-6 border border-slate-700 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-white">Signed Product QR Identity</h2>
                <p className="text-xs font-mono text-cyan-300">
                  {qrModal.product_id} • {qrModal.public_key_id}
                </p>
              </div>
              <button onClick={() => setQrModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex justify-center p-4 bg-white rounded-xl mb-4">
              <img src={qrModal.qr_image_base64} alt={qrModal.product_id} className="w-52 h-52" />
            </div>
            <div className="mb-4">
              <div className="text-[11px] font-semibold text-slate-400 uppercase mb-1">
                Signed QR JSON Payload (Ed25519)
              </div>
              <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-cyan-300 text-[10px] overflow-x-auto max-h-28">
                {qrModal.qr_payload_json}
              </pre>
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={copyPayload}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied ? 'Copied!' : 'Copy JSON Payload'}
              </button>
              <a
                href={qrModal.qr_image_base64}
                download={`${qrModal.product_id}-qr.png`}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold hover:bg-cyan-400"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
