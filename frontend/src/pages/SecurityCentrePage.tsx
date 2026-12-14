import React, { useEffect, useState } from 'react';
import { Filter, ShieldAlert } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { SecurityAlert } from '../types';

export const SecurityCentrePage: React.FC = () => {
  const { user } = useAuth();
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [filters, setFilters] = useState({
    severity: '',
    threat_category: '',
    product_id: '',
    alert_status: '',
  });

  const loadAlerts = async (f = filters) => {
    const data = await api.getAlerts(f);
    setAlerts(data);
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleStatusChange = async (alertId: string, status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED') => {
    await api.resolveAlert(alertId, status);
    await loadAlerts();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-red-600" />
          Security Operations Centre
        </h1>
        <p className="text-sm text-slate-500">
          Monitor signature tampering, replay attacks, unauthorised transfers, and suspicious scan anomalies.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <Filter className="w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Filter Product ID..."
          value={filters.product_id}
          onChange={(e) => setFilters({ ...filters, product_id: e.target.value })}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
        />
        <select
          value={filters.severity}
          onChange={(e) => setFilters({ ...filters, severity: e.target.value })}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Severities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
        <select
          value={filters.threat_category}
          onChange={(e) => setFilters({ ...filters, threat_category: e.target.value })}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Threat Categories</option>
          <option value="SIGNATURE_TAMPERING">SIGNATURE_TAMPERING</option>
          <option value="UNAUTHORISED_TRANSFER">UNAUTHORISED_TRANSFER</option>
          <option value="REPLAY_ATTACK">REPLAY_ATTACK</option>
          <option value="DUPLICATE_SCAN">DUPLICATE_SCAN</option>
          <option value="GEOGRAPHICAL_INCONSISTENCY">GEOGRAPHICAL_INCONSISTENCY</option>
          <option value="UNKNOWN_PRODUCT">UNKNOWN_PRODUCT</option>
        </select>
        <select
          value={filters.alert_status}
          onChange={(e) => setFilters({ ...filters, alert_status: e.target.value })}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="INVESTIGATING">INVESTIGATING</option>
          <option value="RESOLVED">RESOLVED</option>
        </select>
        <button
          onClick={() => loadAlerts(filters)}
          className="px-4 py-1.5 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800"
        >
          Apply Filters
        </button>
      </div>

      {/* Alerts Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Alert ID</th>
                <th className="px-4 py-3 font-semibold">Product</th>
                <th className="px-4 py-3 font-semibold">Threat Category</th>
                <th className="px-4 py-3 font-semibold">Severity</th>
                <th className="px-4 py-3 font-semibold">Reason &amp; Recommended Action</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Admin Triage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {alerts.map((a) => (
                <tr key={a.alert_id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-slate-600">{a.alert_id}</td>
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">{a.product_id}</td>
                  <td className="px-4 py-3 font-semibold text-slate-700">{a.threat_category}</td>
                  <td className="px-4 py-3">
                    <StatusBadge value={a.severity} />
                  </td>
                  <td className="px-4 py-3 max-w-md">
                    <div className="text-slate-800">{a.reason}</div>
                    <div className="text-[11px] text-cyan-700 mt-0.5">Action: {a.recommended_action}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={a.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {user?.role === 'ADMIN' ? (
                      <div className="inline-flex gap-1.5">
                        {a.status !== 'INVESTIGATING' && a.status !== 'RESOLVED' && (
                          <button
                            onClick={() => handleStatusChange(a.alert_id, 'INVESTIGATING')}
                            className="px-2 py-1 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold hover:bg-amber-100"
                          >
                            Investigate
                          </button>
                        )}
                        {a.status !== 'RESOLVED' && (
                          <button
                            onClick={() => handleStatusChange(a.alert_id, 'RESOLVED')}
                            className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold hover:bg-emerald-100"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">Admin only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
