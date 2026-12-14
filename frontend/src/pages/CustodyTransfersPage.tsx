import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Send, X } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { CustodyTransfer, Organisation, Product } from '../types';

export const CustodyTransfersPage: React.FC = () => {
  const { user } = useAuth();
  const [transfers, setTransfers] = useState<CustodyTransfer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [recipientOrgId, setRecipientOrgId] = useState<number | ''>('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadAll = async () => {
    const [t, p, o] = await Promise.all([api.getTransfers(), api.getProducts(), api.getOrganisations()]);
    setTransfers(t);
    setProducts(p);
    setOrgs(o);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const myProducts = products.filter((p) => p.current_custodian_id === user?.organisation_id);
  const incomingPending = transfers.filter(
    (t) => t.status === 'PENDING' && t.recipient_org_id === user?.organisation_id
  );

  const handleInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!selectedProduct || !recipientOrgId) return;
    try {
      const created = await api.createTransfer({
        product_id: selectedProduct,
        recipient_org_id: Number(recipientOrgId),
        notes,
      });
      setSuccess(`Transfer ${created.transfer_id} initiated and signed.`);
      setSelectedProduct('');
      setRecipientOrgId('');
      setNotes('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed');
      await loadAll();
    }
  };

  const handleAction = async (transferId: string, action: 'accept' | 'reject') => {
    setError('');
    setSuccess('');
    try {
      if (action === 'accept') {
        await api.acceptTransfer(transferId);
        setSuccess(`Transfer ${transferId} accepted. Custody updated & hash-linked.`);
      } else {
        await api.rejectTransfer(transferId);
        setSuccess(`Transfer ${transferId} rejected.`);
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const canInitiate = user && ['MANUFACTURER', 'DISTRIBUTOR', 'TRANSPORTER'].includes(user.role);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Custody Transfer Engine</h1>
        <p className="text-sm text-slate-500">
          State-controlled chain: MANUFACTURER → DISTRIBUTOR → TRANSPORTER → RETAILER
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
          {success}
        </div>
      )}

      {/* Incoming Pending Transfers */}
      {incomingPending.length > 0 && (
        <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-5">
          <h2 className="text-sm font-bold text-amber-900 mb-3">
            Incoming Pending Transfers Awaiting Your Acceptance ({incomingPending.length})
          </h2>
          <div className="space-y-2.5">
            {incomingPending.map((t) => (
              <div
                key={t.transfer_id}
                className="bg-white p-4 rounded-lg border border-amber-200 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="text-xs">
                  <div className="font-bold text-slate-900">
                    <span className="font-mono text-cyan-700">{t.product_id}</span> — {t.product_name}
                  </div>
                  <div className="text-slate-600 mt-0.5 flex items-center gap-1.5">
                    <span>{t.sender_org_name}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-semibold">{t.recipient_org_name}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleAction(t.transfer_id, 'accept')}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept Custody
                  </button>
                  <button
                    onClick={() => handleAction(t.transfer_id, 'reject')}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Initiate Transfer Form */}
      {canInitiate && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-800 mb-3">Initiate Custody Transfer</h2>
          <form onSubmit={handleInitiate} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Product in Your Custody ({myProducts.length})
              </label>
              <select
                required
                value={selectedProduct}
                onChange={(e) => setSelectedProduct(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select product...</option>
                {myProducts.map((p) => (
                  <option key={p.product_id} value={p.product_id}>
                    {p.product_id} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Recipient Organisation</label>
              <select
                required
                value={recipientOrgId}
                onChange={(e) => setRecipientOrgId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select recipient...</option>
                {orgs
                  .filter((o) => o.id !== user?.organisation_id && o.role !== 'ADMIN')
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.role})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                placeholder="Shipment manifest / seal #"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold"
            >
              <Send className="w-4 h-4" />
              Initiate Transfer
            </button>
          </form>
        </div>
      )}

      {/* All Transfers Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm text-slate-800">
          Custody Transfer Ledger
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Transfer ID</th>
                <th className="px-4 py-3 font-semibold">Product</th>
                <th className="px-4 py-3 font-semibold">From</th>
                <th className="px-4 py-3 font-semibold">To</th>
                <th className="px-4 py-3 font-semibold">Event ID</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transfers.map((t) => (
                <tr key={t.transfer_id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">{t.transfer_id}</td>
                  <td className="px-4 py-3 font-mono font-bold text-cyan-700">{t.product_id}</td>
                  <td className="px-4 py-3 text-slate-700">{t.sender_org_name}</td>
                  <td className="px-4 py-3 text-slate-700">{t.recipient_org_name}</td>
                  <td className="px-4 py-3 font-mono text-slate-500">{t.event_id}</td>
                  <td className="px-4 py-3">
                    <StatusBadge value={t.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-500">{new Date(t.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
