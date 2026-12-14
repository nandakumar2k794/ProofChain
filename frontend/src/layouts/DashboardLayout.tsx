import React, { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  Building2,
  History,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  PlayCircle,
  QrCode,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Swords,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/products', label: 'Product Registry', icon: PackageCheck },
  { to: '/verify', label: 'QR Verification', icon: QrCode },
  { to: '/transfers', label: 'Custody Transfers', icon: ArrowLeftRight },
  { to: '/history', label: 'Supply Chain History', icon: History },
  { to: '/security', label: 'Security Centre', icon: ShieldAlert },
  { to: '/simulator', label: 'Attack Simulator', icon: Swords },
  { to: '/demo', label: 'Judge Demo Mode', icon: PlayCircle },
  { to: '/organisations', label: 'Organisation & Keys', icon: Building2 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const [health, setHealth] = useState<'ONLINE' | 'OFFLINE' | 'CHECKING'>('CHECKING');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  useEffect(() => {
    const checkHealth = async () => {
      const start = performance.now();
      try {
        await api.getHealth();
        setLatencyMs(Math.round(performance.now() - start));
        setHealth('ONLINE');
      } catch {
        setHealth('OFFLINE');
      }
    };
    checkHealth();
    const timer = setInterval(checkHealth, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen flex bg-[#060A13] text-slate-100">
      {/* Dark Navy Command Sidebar */}
      <aside className="w-64 bg-[#0B1120] text-slate-100 flex flex-col shrink-0 border-r border-slate-800/90">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800/90">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-wider text-white">PROOFCHAIN</div>
            <div className="text-[10px] uppercase tracking-widest text-cyan-400 font-semibold">
              Command Centre
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm'
                    : to === '/demo'
                      ? 'text-teal-300 hover:bg-teal-500/10 border border-teal-500/20'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800/90 bg-[#070B14]">
          {user && (
            <div className="mb-3">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-white truncate">{user.full_name}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  {user.role}
                </span>
              </div>
              <div className="text-xs text-slate-400 truncate">{user.organisation_name}</div>
            </div>
          )}
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800/80 hover:bg-red-500/20 hover:text-red-300 text-slate-300 border border-slate-700 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-[#0B1120]/90 backdrop-blur-md border-b border-slate-800/90 px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold border ${
                health === 'ONLINE'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : health === 'OFFLINE'
                    ? 'bg-red-500/10 text-red-300 border-red-500/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  health === 'ONLINE'
                    ? 'bg-emerald-400 animate-pulse'
                    : health === 'OFFLINE'
                      ? 'bg-red-400'
                      : 'bg-slate-400'
                }`}
              />
              API {health}
              {latencyMs !== null && health === 'ONLINE' ? ` (${latencyMs}ms)` : ''}
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 text-slate-400">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              Ed25519 Signatures • SHA-256 Hash-Linked Custody • Rate-Limited
            </span>
          </div>
          {user && (
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-xs font-semibold text-slate-100">{user.organisation_name}</div>
                <div className="text-[11px] text-slate-400">{user.organisation_location}</div>
              </div>
              <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {user.role}
              </span>
            </div>
          )}
        </header>

        <main className="flex-1 p-6 overflow-y-auto bg-gradient-to-b from-[#060A13] to-[#0A101E]">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
