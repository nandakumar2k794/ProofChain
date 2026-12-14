import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
        <h1 className="text-2xl font-bold text-white">Custody Transfer Engine</h1>
        <p className="text-sm text-slate-400">
          State-controlled chain: MANUFACTURER → DISTRIBUTOR → TRANSPORTER → RETAILER
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs font-medium text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-medium text-emerald-300">
          {success}
        </div>
      )}

      {incomingPending.length > 0 && (
        <div className="bg-amber-500/10 rounded-xl border border-amber-500/30 p-5">
          <h2 className="text-sm font-bold text-amber-300 mb-3">
            Incoming Pending Transfers Awaiting Your Acceptance ({incomingPending.length})
          </h2>
          <div className="space-y-2.5">
            {incomingPending.map((t) => (
              <div
                key={t.transfer_id}
                className="bg-slate-900/90 p-4 rounded-lg border border-amber-500/30 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="text-xs">
                  <div className="font-bold text-white">
                    <span className="font-mono text-cyan-300">{t.product_id}</span> — {t.product_name}
                  </div>
                  <div className="text-slate-300 mt-0.5 flex items-center gap-1.5">
                    <span>{t.sender_org_name}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                    <span className="font-semibold text-white">{t.recipient_org_name}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleAction(t.transfer_id, 'accept')}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept Custody
                  </button>
                  <button
                    onClick={() => handleAction(t.transfer_id, 'reject')}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 text-xs font-semibold"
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

      {canInitiate && (
        <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-5">
          <h2 className="text-sm font-bold text-white mb-3">Initiate Custody Transfer</h2>
          <form onSubmit={handleInitiate} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Product in Your Custody ({myProducts.length})
              </label>
              <select
                required
                value={selectedProduct}
                onChange={(e) => setSelectedProduct(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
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
              <label className="block text-xs font-semibold text-slate-300 mb-1">Recipient Organisation</label>
              <select
                required
                value={recipientOrgId}
                onChange={(e) => setRecipientOrgId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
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
              <label className="block text-xs font-semibold text-slate-300 mb-1">Notes</label>
              <input
                type="text"
                placeholder="Shipment manifest / seal #"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <button
              type="submit"
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold"
            >
              <Send className="w-4 h-4" />
              Initiate Transfer
            </button>
          </form>
        </div>
      )}

      <div className="bg-slate-900/75 rounded-xl border border-slate-800 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 font-bold text-sm text-white">
          Custody Transfer Ledger
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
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
            <tbody className="divide-y divide-slate-800/70">
              {transfers.map((t) => (
                <tr key={t.transfer_id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-300">{t.transfer_id}</td>
                  <td className="px-4 py-3 font-mono font-bold">
                    <Link to={`/products/${t.product_id}`} className="text-cyan-400 hover:underline">
                      {t.product_id}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-200">{t.sender_org_name}</td>
                  <td className="px-4 py-3 text-slate-200">{t.recipient_org_name}</td>
                  <td className="px-4 py-3 font-mono text-slate-400">{t.event_id}</td>
                  <td className="px-4 py-3">
                    <StatusBadge value={t.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-400">{new Date(t.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
