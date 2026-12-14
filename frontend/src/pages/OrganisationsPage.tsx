import React, { useEffect, useState } from 'react';
import { Building2, KeyRound, Plus, X } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { Organisation } from '../types';

export const OrganisationsPage: React.FC = () => {
  const { user } = useAuth();
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    org_code: '',
    name: '',
    role: 'DISTRIBUTOR',
    location: '',
  });

  const loadOrgs = async () => {
    const data = await api.getOrganisations();
    setOrgs(data);
  };

  useEffect(() => {
    loadOrgs();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createOrganisation(form);
      setShowCreate(false);
      setForm({ org_code: '', name: '', role: 'DISTRIBUTOR', location: '' });
      await loadOrgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organisation');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-cyan-600" />
            Organisation Management
          </h1>
          <p className="text-sm text-slate-500">
            Authorised supply-chain participants and their Ed25519 public key identities.
          </p>
        </div>

        {user?.role === 'ADMIN' && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Organisation
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {orgs.map((o) => (
          <div key={o.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900">{o.name}</div>
                <div className="text-xs font-mono text-slate-500">{o.org_code}</div>
              </div>
              <StatusBadge value={o.is_authorised ? 'VERIFIED' : 'BLOCKED'} />
            </div>
            <div className="text-xs text-slate-600">
              <div>
                <span className="font-semibold">Role:</span> {o.role}
              </div>
              <div>
                <span className="font-semibold">Location:</span> {o.location}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono">
              <div className="flex items-center gap-1 text-cyan-700 font-bold mb-1">
                <KeyRound className="w-3.5 h-3.5" />
                {o.key_id}
              </div>
              <div className="text-slate-500 truncate">PubKey: {o.public_key_b64}</div>
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Register Organisation</h2>
              <button onClick={() => setShowCreate(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            {error && <div className="mb-3 p-2 bg-red-50 text-red-700 text-xs rounded">{error}</div>}
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Org Code (e.g. DST-EURO)"
                value={form.org_code}
                onChange={(e) => setForm({ ...form, org_code: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Organisation Name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="MANUFACTURER">MANUFACTURER</option>
                <option value="DISTRIBUTOR">DISTRIBUTOR</option>
                <option value="TRANSPORTER">TRANSPORTER</option>
                <option value="RETAILER">RETAILER</option>
              </select>
              <input
                type="text"
                required
                placeholder="Location (e.g. Zurich, Switzerland)"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-navy-900 text-white text-sm font-semibold"
              >
                Create &amp; Generate Ed25519 Keys
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
