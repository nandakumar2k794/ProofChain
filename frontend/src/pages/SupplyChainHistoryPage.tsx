import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Link2, Search } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { SupplyChainJourney } from '../components/SupplyChainJourney';
import { api } from '../services/api';
import { CustodyEvent, CustodyTransfer, Organisation, Product } from '../types';

export const SupplyChainHistoryPage: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [transfers, setTransfers] = useState<CustodyTransfer[]>([]);
  const [selectedId, setSelectedId] = useState('MED-0901');
  const [history, setHistory] = useState<CustodyEvent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([api.getProducts(), api.getOrganisations(), api.getTransfers()]).then(([p, o, t]) => {
      setProducts(p);
      setOrgs(o);
      setTransfers(t);
      if (p.length > 0 && !p.find((x) => x.product_id === 'MED-0901')) {
        setSelectedId(p[0].product_id);
      }
    });
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    setLoading(true);
    api
      .getProductHistory(selectedId)
      .then(setHistory)
      .catch(() => setHistory([]))
      .finally(() => setLoading(false));
  }, [selectedId]);

  const currentProduct = products.find((p) => p.product_id === selectedId);
  const productTransfers = transfers.filter((t) => t.product_id === selectedId);

  const chainIntact =
    history.length > 0 &&
    history.every((ev, idx) =>
      idx === 0 ? ev.previous_event_hash === 'GENESIS' : ev.previous_event_hash === history[idx - 1].event_hash
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Supply Chain Custody Journey</h1>
          <p className="text-sm text-slate-400">
            Interactive node progression and SHA-256 hash-linked custody event ledger.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400" />
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-700 rounded-lg bg-slate-900 text-white font-mono"
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.product_id} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <Link
            to={`/products/${selectedId}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Passport
          </Link>
        </div>
      </div>

      {/* Interactive Journey Graph */}
      <SupplyChainJourney
        history={history}
        transfers={productTransfers}
        organisations={orgs}
        currentCustodianRole={currentProduct?.current_custodian_role}
      />

      {/* Hash-Chain Integrity Banner */}
      <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link2 className={`w-5 h-5 ${chainIntact ? 'text-emerald-400' : 'text-amber-400'}`} />
          <div>
            <div className="text-sm font-bold text-white">
              Hash-Chain Integrity: {chainIntact ? 'VERIFIED (All SHA-256 links valid)' : 'UNVERIFIED'}
            </div>
            <div className="text-xs text-slate-400">
              Each custody event commits to the SHA-256 hash of the preceding event.
            </div>
          </div>
        </div>
        <StatusBadge value={chainIntact ? 'VERIFIED' : 'SUSPICIOUS'} />
      </div>

      {/* Timeline */}
      <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-6">
        {loading ? (
          <div className="text-sm text-slate-400">Loading custody events...</div>
        ) : history.length === 0 ? (
          <div className="text-sm text-slate-500">No custody events found for {selectedId}.</div>
        ) : (
          <div className="space-y-4">
            {history.map((ev, idx) => (
              <div key={ev.event_id} className="relative pl-8 pb-4 border-l-2 border-cyan-500/40 last:border-l-0">
                <div className="absolute -left-[11px] top-0 w-5 h-5 rounded-full bg-slate-900 border-2 border-cyan-400 flex items-center justify-center">
                  <CheckCircle2 className="w-3 h-3 text-cyan-400" />
                </div>
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                        STEP {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-white">{ev.event_type.replace(/_/g, ' ')}</span>
                    </div>
                    <span className="text-xs text-slate-400">{new Date(ev.timestamp).toLocaleString()}</span>
                  </div>
                  <div className="text-xs text-slate-300 mb-2">
                    <span className="font-semibold text-white">{ev.actor_org_name}</span> ({ev.actor_org_role}) •{' '}
                    <span className="text-slate-400">{ev.location}</span>
                  </div>
                  {ev.notes && <p className="text-xs text-slate-400 mb-2">{ev.notes}</p>}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px] font-mono bg-slate-900 p-2.5 rounded border border-slate-800">
                    <div className="truncate text-slate-400">
                      <span className="font-bold text-slate-300">Prev Hash: </span>
                      {ev.previous_event_hash}
                    </div>
                    <div className="truncate text-cyan-300">
                      <span className="font-bold text-slate-300">Event Hash: </span>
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
