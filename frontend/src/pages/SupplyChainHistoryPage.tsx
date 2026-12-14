import React, { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Search } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { CustodyEvent, Product } from '../types';

export const SupplyChainHistoryPage: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState('MED-0901');
  const [history, setHistory] = useState<CustodyEvent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getProducts().then((p) => {
      setProducts(p);
      if (p.length > 0 && !p.find((x) => x.product_id === 'MED-0901')) {
        setSelectedId(p[0].product_id);
      }
    });
  }, []);

  const loadHistory = async (pid: string) => {
    if (!pid) return;
    setLoading(true);
    try {
      const evs = await api.getProductHistory(pid);
      setHistory(evs);
    } catch {
      setHistory([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory(selectedId);
  }, [selectedId]);

  const chainIntact =
    history.length > 0 &&
    history.every((ev, idx) => (idx === 0 ? ev.previous_event_hash === 'GENESIS' : ev.previous_event_hash === history[idx - 1].event_hash));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Supply Chain Custody History</h1>
          <p className="text-sm text-slate-500">
            SHA-256 hash-linked custody timeline from manufacturer registration to retail delivery.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400" />
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
          >
            {products.map((p) => (
              <option key={p.product_id} value={p.product_id}>
                {p.product_id} — {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Hash-Chain Integrity Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link2 className={`w-5 h-5 ${chainIntact ? 'text-emerald-600' : 'text-amber-600'}`} />
          <div>
            <div className="text-sm font-bold text-slate-800">
              Hash-Chain Integrity: {chainIntact ? 'VERIFIED (All SHA-256 links valid)' : 'UNVERIFIED'}
            </div>
            <div className="text-xs text-slate-500">
              Each custody event commits to the SHA-256 hash of the preceding event.
            </div>
          </div>
        </div>
        <StatusBadge value={chainIntact ? 'VERIFIED' : 'SUSPICIOUS'} />
      </div>

      {/* Timeline */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        {loading ? (
          <div className="text-sm text-slate-500">Loading custody events...</div>
        ) : history.length === 0 ? (
          <div className="text-sm text-slate-500">No custody events found for {selectedId}.</div>
        ) : (
          <div className="space-y-4">
            {history.map((ev, idx) => (
              <div key={ev.event_id} className="relative pl-8 pb-4 border-l-2 border-cyan-500/40 last:border-l-0">
                <div className="absolute -left-[11px] top-0 w-5 h-5 rounded-full bg-navy-900 border-2 border-cyan-400 flex items-center justify-center">
                  <CheckCircle2 className="w-3 h-3 text-cyan-400" />
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-navy-900 text-cyan-300">
                        STEP {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {ev.event_type.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500">{new Date(ev.timestamp).toLocaleString()}</span>
                  </div>
                  <div className="text-xs text-slate-700 mb-2">
                    <span className="font-semibold">{ev.actor_org_name}</span> ({ev.actor_org_role}) •{' '}
                    <span className="text-slate-500">{ev.location}</span>
                  </div>
                  {ev.notes && <p className="text-xs text-slate-600 mb-2">{ev.notes}</p>}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px] font-mono bg-white p-2.5 rounded border border-slate-200">
                    <div className="truncate text-slate-500">
                      <span className="font-bold text-slate-700">Prev Hash: </span>
                      {ev.previous_event_hash}
                    </div>
                    <div className="truncate text-cyan-700">
                      <span className="font-bold text-slate-700">Event Hash: </span>
                      {ev.event_hash}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
