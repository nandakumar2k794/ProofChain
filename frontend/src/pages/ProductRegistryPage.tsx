import React, { useEffect, useState } from 'react';
import { Copy, Download, KeyRound, Plus, QrCode, Search, X } from 'lucide-react';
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
          <h1 className="text-2xl font-bold text-slate-900">Product Registry</h1>
          <p className="text-sm text-slate-500">
            Cryptographically signed product batches backed by Ed25519 manufacturer keys.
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
              className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>
          {user?.role === 'MANUFACTURER' && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Register Product
            </button>
          )}
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Product ID</th>
                <th className="px-4 py-3 font-semibold">Product Name</th>
                <th className="px-4 py-3 font-semibold">Batch</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Manufacturer</th>
                <th className="px-4 py-3 font-semibold">Current Custodian</th>
                <th className="px-4 py-3 font-semibold">Key ID</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Signed QR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-slate-500">
                    Loading products...
                  </td>
                </tr>
              ) : (
                products.map((p) => (
                  <tr key={p.product_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{p.product_id}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{p.name}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{p.batch_number}</td>
                    <td className="px-4 py-3 text-slate-600">{p.category}</td>
                    <td className="px-4 py-3 text-slate-600">{p.manufacturer_name}</td>
                    <td className="px-4 py-3 text-slate-700">
                      <span className="font-medium">{p.current_custodian_name}</span>
                      <span className="ml-1.5 text-[10px] text-slate-400">({p.current_custodian_role})</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-cyan-700">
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
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-cyan-50 hover:bg-cyan-100 text-cyan-700 font-semibold border border-cyan-200 transition-colors"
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
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Register &amp; Sign New Product</h2>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && (
              <div className="mb-3 p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Product ID (optional, auto-generated)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. MED-1001"
                    value={form.product_id}
                    onChange={(e) => setForm({ ...form, product_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BT-2026-1001"
                    value={form.batch_number}
                    onChange={(e) => setForm({ ...form, batch_number: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. NeuroCare 100mg Vial"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
                  <input
                    type="text"
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mfg Date *</label>
                  <input
                    type="date"
                    required
                    value={form.manufacturing_date}
                    onChange={(e) => setForm({ ...form, manufacturing_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm rounded-lg bg-navy-900 text-white font-semibold hover:bg-navy-800"
                >
                  Sign &amp; Register Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModal && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Signed Product QR Identity</h2>
                <p className="text-xs font-mono text-cyan-700">
                  {qrModal.product_id} • {qrModal.public_key_id}
                </p>
              </div>
              <button onClick={() => setQrModal(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex justify-center p-4 bg-slate-50 rounded-xl border border-slate-200 mb-4">
              <img src={qrModal.qr_image_base64} alt={qrModal.product_id} className="w-52 h-52" />
            </div>
            <div className="mb-4">
              <div className="text-[11px] font-semibold text-slate-500 uppercase mb-1">
                Signed QR JSON Payload (Ed25519)
              </div>
              <pre className="p-2.5 rounded-lg bg-slate-900 text-cyan-300 text-[10px] overflow-x-auto max-h-28">
                {qrModal.qr_payload_json}
              </pre>
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={copyPayload}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied ? 'Copied!' : 'Copy JSON Payload'}
              </button>
              <a
                href={qrModal.qr_image_base64}
                download={`${qrModal.product_id}-qr.png`}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800"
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
