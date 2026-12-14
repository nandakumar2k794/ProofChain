import React, { useEffect, useState } from 'react';
import { Ban, Building2, KeyRound, Plus, RefreshCw, X } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { Organisation, SigningKey } from '../types';

export const OrganisationsPage: React.FC = () => {
  const { user } = useAuth();
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [keys, setKeys] = useState<SigningKey[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({
    org_code: '',
    name: '',
    role: 'DISTRIBUTOR',
    location: '',
  });

  const loadAll = async () => {
    const [o, k] = await Promise.all([api.getOrganisations(), api.getKeys()]);
    setOrgs(o);
    setKeys(k);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createOrganisation(form);
      setShowCreate(false);
      setForm({ org_code: '', name: '', role: 'DISTRIBUTOR', location: '' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organisation');
    }
  };

  const handleRotate = async (orgId: number, orgName: string) => {
    setError('');
    setMessage('');
    try {
      const k = await api.rotateOrgKey(orgId);
      setMessage(`Rotated signing key for ${orgName} → new active key ${k.key_id}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key rotation failed');
    }
  };

  const handleRevoke = async (keyId: string) => {
    setError('');
    setMessage('');
    try {
      await api.revokeKey(keyId, 'Revoked by Security Administrator');
      setMessage(`Key ${keyId} revoked. Signatures from this key will now be rejected.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key revocation failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Building2 className="w-6 h-6 text-cyan-400" />
            Organisations &amp; Public-Key Registry
          </h1>
          <p className="text-sm text-slate-400">
            Authorised supply-chain participants, Ed25519 public-key lifecycle, rotation, and revocation.
          </p>
        </div>

        {user?.role === 'ADMIN' && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold"
          >
            <Plus className="w-4 h-4" />
            Add Organisation
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-300">{error}</div>
      )}
      {message && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {orgs.map((o) => (
          <div key={o.id} className="bg-slate-900/75 rounded-xl border border-slate-800 p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-white">{o.name}</div>
                <div className="text-xs font-mono text-slate-400">{o.org_code}</div>
              </div>
              <StatusBadge value={o.is_authorised ? 'VERIFIED' : 'REVOKED'} />
            </div>
            <div className="text-xs text-slate-300 space-y-0.5">
              <div>
                <span className="text-slate-500">Role:</span> {o.role}
              </div>
              <div>
                <span className="text-slate-500">Location:</span> {o.location}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono">
              <div className="flex items-center gap-1 text-cyan-300 font-bold mb-1">
                <KeyRound className="w-3.5 h-3.5" />
                {o.key_id}
              </div>
              <div className="text-slate-500 truncate">PubKey: {o.public_key_b64}</div>
            </div>
            {user?.role === 'ADMIN' && (
              <button
                onClick={() => handleRotate(o.id, o.name)}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold border border-slate-700"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Rotate Ed25519 Key
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Public Key Registry Table */}
      <div className="bg-slate-900/75 rounded-xl border border-slate-800 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 font-bold text-sm text-white">
          Ed25519 Public-Key Registry
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Key ID</th>
                <th className="px-4 py-3 font-semibold">Organisation</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Public Key (Base64)</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {keys.map((k) => (
                <tr key={k.key_id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono font-bold text-cyan-300">{k.key_id}</td>
                  <td className="px-4 py-3 text-white">{k.organisation_name}</td>
                  <td className="px-4 py-3 text-slate-300">{k.organisation_role}</td>
                  <td className="px-4 py-3 font-mono text-slate-400 max-w-xs truncate">{k.public_key_b64}</td>
                  <td className="px-4 py-3">
                    <StatusBadge value={k.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {user?.role === 'ADMIN' && k.status === 'ACTIVE' ? (
                      <button
                        onClick={() => handleRevoke(k.key_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-500/15 text-red-300 border border-red-500/30 font-semibold hover:bg-red-500/25"
                      >
                        <Ban className="w-3 h-3" />
                        Revoke
                      </button>
                    ) : (
                      <span className="text-slate-500">{k.revocation_reason || '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white">Register Organisation</h2>
              <button onClick={() => setShowCreate(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Org Code (e.g. DST-EURO)"
                value={form.org_code}
                onChange={(e) => setForm({ ...form, org_code: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
              <input
                type="text"
                required
                placeholder="Organisation Name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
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
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-cyan-500 text-slate-950 text-sm font-bold hover:bg-cyan-400"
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
