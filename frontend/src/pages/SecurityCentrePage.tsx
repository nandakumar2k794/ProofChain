import React, { useEffect, useState } from 'react';
import { Eye, Filter, Radio, ShieldAlert, X } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { AuditLog, CustodyTransfer, SecurityAlert } from '../types';

export const SecurityCentrePage: React.FC = () => {
  const { user } = useAuth();
  const [tab, setTab] = useState<'alerts' | 'blocked' | 'audit'>('alerts');
  const [livePolling, setLivePolling] = useState(true);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [blockedTransfers, setBlockedTransfers] = useState<CustodyTransfer[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<SecurityAlert | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [filters, setFilters] = useState({
    severity: '',
    threat_category: '',
    product_id: '',
    alert_status: '',
  });

  const loadData = async (f = filters) => {
    const [al, tr, au] = await Promise.all([
      api.getAlerts(f),
      api.getTransfers(),
      api.getAuditLogs(60),
    ]);
    setAlerts(al);
    setBlockedTransfers(tr.filter((t) => t.status === 'BLOCKED' || t.status === 'REJECTED'));
    setAuditLogs(au);
  };

  useEffect(() => {
    loadData(filters);
  }, []);

  useEffect(() => {
    if (!livePolling) return;
    const id = setInterval(() => loadData(filters), 5000);
    return () => clearInterval(id);
  }, [livePolling, filters]);

  const handleStatusChange = async (
    alertId: string,
    status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED',
    note?: string
  ) => {
    const updated = await api.resolveAlert(alertId, status, note);
    if (selectedAlert?.alert_id === alertId) {
      setSelectedAlert(updated);
    }
    setResolutionNote('');
    await loadData(filters);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-red-400" />
            Security Operations Centre (SOC)
          </h1>
          <p className="text-sm text-slate-400">
            Live threat feed, blocked transactions, alert investigation, and administrative audit trail.
          </p>
        </div>

        <button
          onClick={() => setLivePolling((v) => !v)}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${
            livePolling
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              : 'bg-slate-800 text-slate-400 border-slate-700'
          }`}
        >
          <Radio className={`w-3.5 h-3.5 ${livePolling ? 'animate-pulse' : ''}`} />
          Live Feed: {livePolling ? 'ON (5s)' : 'PAUSED'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        {[
          { key: 'alerts', label: `Threat Alerts (${alerts.length})` },
          { key: 'blocked', label: `Blocked & Rejected Transfers (${blockedTransfers.length})` },
          { key: 'audit', label: `Security Audit Log (${auditLogs.length})` },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as typeof tab)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === t.key
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'alerts' && (
        <>
          <div className="bg-slate-900/75 rounded-xl border border-slate-800 p-4 flex flex-wrap items-center gap-3">
            <Filter className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Filter Product ID..."
              value={filters.product_id}
              onChange={(e) => setFilters({ ...filters, product_id: e.target.value })}
              className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg font-mono text-white"
            />
            <select
              value={filters.severity}
              onChange={(e) => setFilters({ ...filters, severity: e.target.value })}
              className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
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
              className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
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
              className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
            >
              <option value="">All Statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="INVESTIGATING">INVESTIGATING</option>
              <option value="RESOLVED">RESOLVED</option>
            </select>
            <button
              onClick={() => loadData(filters)}
              className="px-4 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold hover:bg-cyan-400"
            >
              Apply
            </button>
          </div>

          <div className="bg-slate-900/75 rounded-xl border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Alert ID</th>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 font-semibold">Threat Category</th>
                    <th className="px-4 py-3 font-semibold">Severity</th>
                    <th className="px-4 py-3 font-semibold">Reason</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {alerts.map((a) => (
                    <tr key={a.alert_id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-slate-400">{a.alert_id}</td>
                      <td className="px-4 py-3 font-mono font-bold text-cyan-300">{a.product_id}</td>
                      <td className="px-4 py-3 font-semibold text-white">{a.threat_category}</td>
                      <td className="px-4 py-3">
                        <StatusBadge value={a.severity} />
                      </td>
                      <td className="px-4 py-3 max-w-md text-slate-300">{a.reason}</td>
                      <td className="px-4 py-3">
                        <StatusBadge value={a.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setSelectedAlert(a);
                            setResolutionNote(a.resolution_note || '');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold hover:bg-cyan-500/25"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Investigate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'blocked' && (
        <div className="bg-slate-900/75 rounded-xl border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Transfer ID</th>
                  <th className="px-4 py-3 font-semibold">Product</th>
                  <th className="px-4 py-3 font-semibold">Attempted Sender</th>
                  <th className="px-4 py-3 font-semibold">Target Recipient</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Security Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {blockedTransfers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      No blocked or rejected transfers recorded.
                    </td>
                  </tr>
                ) : (
                  blockedTransfers.map((t) => (
                    <tr key={t.transfer_id}>
                      <td className="px-4 py-3 font-mono text-slate-300">{t.transfer_id}</td>
                      <td className="px-4 py-3 font-mono font-bold text-cyan-300">{t.product_id}</td>
                      <td className="px-4 py-3 text-slate-200">{t.sender_org_name}</td>
                      <td className="px-4 py-3 text-slate-300">{t.recipient_org_name}</td>
                      <td className="px-4 py-3">
                        <StatusBadge value={t.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-400">{t.notes}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-slate-900/75 rounded-xl border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                  <th className="px-4 py-3 font-semibold">Actor</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                  <th className="px-4 py-3 font-semibold">Resource</th>
                  <th className="px-4 py-3 font-semibold">Outcome</th>
                  <th className="px-4 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {auditLogs.map((l) => (
                  <tr key={l.audit_id}>
                    <td className="px-4 py-3 text-slate-400">{new Date(l.timestamp).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {l.actor_email} <span className="text-slate-500">({l.actor_role})</span>
                    </td>
                    <td className="px-4 py-3 font-bold text-cyan-300">{l.action}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {l.resource_type}:{l.resource_id}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={l.outcome} />
                    </td>
                    <td className="px-4 py-3 text-slate-400">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Alert Investigation Panel Modal */}
      {selectedAlert && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">{selectedAlert.alert_id}</span>
                  <StatusBadge value={selectedAlert.severity} />
                  <StatusBadge value={selectedAlert.status} />
                </div>
                <h2 className="text-lg font-bold text-white mt-1">{selectedAlert.threat_category}</h2>
              </div>
              <button onClick={() => setSelectedAlert(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-slate-500 font-semibold uppercase mb-1">Detection Reason</div>
                <div className="text-slate-200">{selectedAlert.reason}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-slate-500 font-semibold uppercase mb-1">Recommended Action</div>
                <div className="text-cyan-300">{selectedAlert.recommended_action}</div>
              </div>
              {selectedAlert.metadata_json && (
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-slate-500 font-semibold uppercase mb-1">Forensic Evidence</div>
                  <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto">
                    {selectedAlert.metadata_json}
                  </pre>
                </div>
              )}
              {selectedAlert.resolution_note && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                  <div className="text-emerald-300 font-semibold uppercase mb-1">Resolution Explanation</div>
                  <div className="text-emerald-200">{selectedAlert.resolution_note}</div>
                </div>
              )}
            </div>

            {user?.role === 'ADMIN' ? (
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <textarea
                  rows={2}
                  placeholder="Enter investigation notes or resolution explanation..."
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => handleStatusChange(selectedAlert.alert_id, 'INVESTIGATING', resolutionNote)}
                    className="px-3 py-2 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-semibold hover:bg-amber-500/30"
                  >
                    Mark Investigating
                  </button>
                  <button
                    onClick={() => handleStatusChange(selectedAlert.alert_id, 'RESOLVED', resolutionNote)}
                    className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400"
                  >
                    Resolve with Explanation
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-400 pt-2 border-t border-slate-800">
                Sign in as ADMIN to update alert status or add a resolution explanation.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
