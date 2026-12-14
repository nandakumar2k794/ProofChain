import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  Clock,
  Package,
  PlayCircle,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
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
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-72 bg-slate-800 rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-slate-900/70 border border-slate-800 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-64 bg-slate-900/70 border border-slate-800 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const statCards = [
    { label: 'Total Products', value: stats.total_products, icon: Package, color: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30' },
    { label: 'Verified Products', value: stats.verified_products, icon: CheckCircle2, color: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' },
    { label: 'Pending Transfers', value: stats.pending_transfers, icon: Clock, color: 'text-amber-300 bg-amber-500/15 border-amber-500/30' },
    { label: 'Completed Transfers', value: stats.completed_transfers, icon: ArrowLeftRight, color: 'text-teal-300 bg-teal-500/15 border-teal-500/30' },
    { label: 'Open Alerts', value: stats.open_alerts, icon: ShieldAlert, color: 'text-red-300 bg-red-500/15 border-red-500/30' },
    { label: 'Rejected / Blocked', value: stats.rejected_transactions, icon: Ban, color: 'text-rose-300 bg-rose-500/15 border-rose-500/30' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Security Command Centre</h1>
          <p className="text-sm text-slate-400">
            Real-time cryptographic identity verification, custody ledger telemetry, and threat monitoring.
          </p>
        </div>
        <Link
          to="/demo"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold transition-colors"
        >
          <PlayCircle className="w-4 h-4" />
          Start Judge Demo
        </Link>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map(({ label, value, icon: Icon, color }) => (
          <div
            key={label}
            className="bg-slate-900/75 backdrop-blur-md rounded-xl border border-slate-800 p-4 hover:border-slate-700 transition-colors"
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`p-2 rounded-lg border ${color}`}>
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-2xl font-bold text-white">{value}</span>
            </div>
            <div className="text-xs font-medium text-slate-400">{label}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-slate-900/75 backdrop-blur-md rounded-xl border border-slate-800 p-5">
          <h3 className="text-sm font-bold text-white mb-4">Product Registrations Over Time</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.registrations_over_time}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC' }} />
                <Area type="monotone" dataKey="count" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.2} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-slate-900/75 backdrop-blur-md rounded-xl border border-slate-800 p-5">
          <h3 className="text-sm font-bold text-white mb-4">Custody Transfers by Organisation</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.transfers_by_org} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis
                  dataKey="organisation"
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  interval={0}
                  tickFormatter={(val: string) => val.split(' ').slice(0, 2).join(' ')}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC' }} />
                <Bar dataKey="transfers" fill="#14B8A6" radius={[4, 4, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-slate-900/75 backdrop-blur-md rounded-xl border border-slate-800 p-5">
          <h3 className="text-sm font-bold text-white mb-4">Threat Distribution</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.alerts_by_category}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="45%"
                  innerRadius={38}
                  outerRadius={66}
                  paddingAngle={3}
                >
                  {stats.alerts_by_category.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC' }} />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#94A3B8' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/75 backdrop-blur-md rounded-xl border border-slate-800 p-5">
          <h3 className="text-sm font-bold text-white mb-4">Supply-Chain Activity Timeline</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-semibold">Product ID</th>
                  <th className="pb-2 font-semibold">Event</th>
                  <th className="pb-2 font-semibold">Organisation</th>
                  <th className="pb-2 font-semibold">Timestamp</th>
                  <th className="pb-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {activity.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 font-mono font-bold">
                      <Link to={`/products/${item.product_id}`} className="text-cyan-400 hover:underline">
                        {item.product_id}
                      </Link>
                    </td>
                    <td className="py-2.5 text-slate-200">{item.event}</td>
                    <td className="py-2.5 text-slate-400">{item.organisation}</td>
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

        <div className="bg-slate-900/75 backdrop-blur-md rounded-xl border border-slate-800 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              Recent Security Activity
            </h3>
            <Link to="/security" className="text-xs text-cyan-400 hover:underline">
              Open SOC →
            </Link>
          </div>
          <div className="space-y-2.5">
            {alerts.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">No security alerts recorded.</div>
            ) : (
              alerts.map((a) => (
                <div key={a.alert_id} className="p-3 rounded-lg border border-slate-800 bg-slate-950/60">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-300">{a.product_id}</span>
                      <span className="text-xs font-semibold text-slate-300">{a.threat_category}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={a.severity} />
                      <StatusBadge value={a.status} />
                    </div>
                  </div>
                  <p className="text-xs text-slate-400">{a.reason}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
