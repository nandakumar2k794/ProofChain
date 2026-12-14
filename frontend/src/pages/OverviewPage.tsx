import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  Clock,
  Package,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { DashboardActivity, DashboardStats, SecurityAlert } from '../types';

const PIE_COLORS = ['#EF4444', '#F59E0B', '#06B6D4', '#8B5CF6', '#10B981'];

export const OverviewPage: React.FC = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activity, setActivity] = useState<DashboardActivity[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getDashboardStats(), api.getDashboardActivity(), api.getAlerts()])
      .then(([s, act, al]) => {
        setStats(s);
        setActivity(act);
        setAlerts(al.slice(0, 6));
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading || !stats) {
    return <div className="text-sm text-slate-500">Loading security telemetry...</div>;
  }

  const statCards = [
    { label: 'Total Registered Products', value: stats.total_products, icon: Package, color: 'text-cyan-600 bg-cyan-50' },
    { label: 'Verified Products', value: stats.verified_products, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Pending Transfers', value: stats.pending_transfers, icon: Clock, color: 'text-amber-600 bg-amber-50' },
    { label: 'Completed Transfers', value: stats.completed_transfers, icon: ArrowLeftRight, color: 'text-teal-600 bg-teal-50' },
    { label: 'Open Security Alerts', value: stats.open_alerts, icon: ShieldAlert, color: 'text-red-600 bg-red-50' },
    { label: 'Rejected Transactions', value: stats.rejected_transactions, icon: Ban, color: 'text-rose-600 bg-rose-50' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Security &amp; Supply Chain Overview</h1>
        <p className="text-sm text-slate-500">
          Real-time cryptographic verification, custody flow, and threat monitoring metrics.
        </p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className={`p-2 rounded-lg ${color}`}>
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-2xl font-bold text-slate-900">{value}</span>
            </div>
            <div className="text-xs font-medium text-slate-600">{label}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800 mb-4">Product Registrations Over Time</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.registrations_over_time}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="count" stroke="#0891B2" fill="#CFFAFE" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800 mb-4">Custody Transfers by Organisation</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.transfers_by_org}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="organisation" tick={{ fontSize: 10 }} interval={0} angle={-10} textAnchor="end" height={45} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="transfers" fill="#0F172A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800 mb-4">Security Alerts by Threat Category</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.alerts_by_category}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  outerRadius={72}
                  label={(entry) => entry.category}
                >
                  {stats.alerts_by_category.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800 mb-4">Recent Custody Activity</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 font-semibold">Product ID</th>
                  <th className="pb-2 font-semibold">Event</th>
                  <th className="pb-2 font-semibold">Organisation</th>
                  <th className="pb-2 font-semibold">Timestamp</th>
                  <th className="pb-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activity.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 font-mono font-semibold text-slate-800">{item.product_id}</td>
                    <td className="py-2.5 text-slate-700">{item.event}</td>
                    <td className="py-2.5 text-slate-600">{item.organisation}</td>
                    <td className="py-2.5 text-slate-500">{new Date(item.timestamp).toLocaleString()}</td>
                    <td className="py-2.5">
                      <StatusBadge value={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Recent Security Alerts
          </h3>
          <div className="space-y-3">
            {alerts.map((a) => (
              <div key={a.alert_id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-800">{a.product_id}</span>
                    <span className="text-xs font-semibold text-slate-600">{a.threat_category}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge value={a.severity} />
                    <StatusBadge value={a.status} />
                  </div>
                </div>
                <p className="text-xs text-slate-600">{a.reason}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
