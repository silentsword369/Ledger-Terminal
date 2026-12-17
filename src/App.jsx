import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LineChart, Line, BarChart, Bar, ScatterChart, Scatter, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Legend
} from 'recharts';
import {
  TrendingUp, TrendingDown, Plus, BookOpen, BarChart3, Settings as SettingsIcon,
  Activity, Flame, Snowflake, Download, Trash2, AlertTriangle, Target,
  DollarSign, Percent, Zap, Brain, X, Edit2, Search, ChevronRight,
  Award, Upload, Loader2, Sparkles, Image as ImageIcon, CheckCircle2
} from 'lucide-react';

import { STORAGE_KEY, SETTINGS_KEY, SEED_KEY, STRATEGIES, MARKETS, MISTAKES, EMOTIONS } from './lib/constants.js';
import { storage } from './lib/storage.js';
import { calcTrade, calcNotional, calcMargin, fmt, fmtPct, fmt$, dateKey } from './lib/calculations.js';
import { extractTradeFromImage, fileToBase64, compressImage, extractionEnabled } from './lib/extraction.js';
import { SEED_TRADES } from './lib/seedTrades.js';
import { SEED_TRADES_AUG } from './lib/seedTradesAug.js';

// ============ MAIN APP ============
export default function App() {
  const [trades, setTrades] = useState([]);
  const [settings, setSettings] = useState({
    startingCapital: 885.30,
    dailyLossLimit: 3,
    leverage: 500,
    name: 'Trader'
  });
  const [view, setView] = useState('dashboard');
  const [dashTab, setDashTab] = useState('daily');
  const [showForm, setShowForm] = useState(false);
  const [editTrade, setEditTrade] = useState(null);
  const [filterMarket, setFilterMarket] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Load from storage
  useEffect(() => {
    (async () => {
      const seedApplied = await storage.get(SEED_KEY, false);
      let t = await storage.get(STORAGE_KEY, []);
      let s = await storage.get(SETTINGS_KEY, { startingCapital: 885.30, dailyLossLimit: 3, leverage: 500, name: 'Trader' });

      // Seed MT5 trades + matching capital on very first run only
      if (!seedApplied && t.length === 0) {
        t = SEED_TRADES;
        s = { ...s, startingCapital: 885.30, leverage: 500 };
        await storage.set(STORAGE_KEY, t);
        await storage.set(SETTINGS_KEY, s);
        await storage.set(SEED_KEY, true);
      }

      // v3: merge Aug-Sep MT5 trades once; capital = 885.30 (Apr-May net) + 4319.30 (Aug-Sep net deposits)
      const v3 = await storage.get('seed_v3_applied', false);
      if (!v3) {
        const have = new Set(t.map(x => x.id));
        t = [...t, ...SEED_TRADES_AUG.filter(x => !have.has(x.id))];
        s = { ...s, startingCapital: 5204.60 };
        await storage.set(STORAGE_KEY, t);
        await storage.set(SETTINGS_KEY, s);
        await storage.set('seed_v3_applied', true);
      }

      // v4: keep ONLY the Aug-Sep 2026 MT5 trades. Capital = net deposits (4639.30 - 320.00)
      const v4 = await storage.get('seed_v4_applied', false);
      if (!v4) {
        t = SEED_TRADES_AUG;
        s = { ...s, startingCapital: 4319.30 };
        await storage.set(STORAGE_KEY, t);
        await storage.set(SETTINGS_KEY, s);
        await storage.set('seed_v4_applied', true);
      }

      setTrades(t);
      setSettings(s);
      setLoaded(true);
    })();
  }, []);

  // Persist
  useEffect(() => { if (loaded) storage.set(STORAGE_KEY, trades); }, [trades, loaded]);
  useEffect(() => { if (loaded) storage.set(SETTINGS_KEY, settings); }, [settings, loaded]);

  const enriched = useMemo(() => trades.map(t => ({ ...t, ...calcTrade(t) })), [trades]);
  const sorted = useMemo(() => [...enriched].sort((a,b) => new Date(b.exitTime || b.entryTime) - new Date(a.exitTime || a.entryTime)), [enriched]);

  const balance = useMemo(() =>
    settings.startingCapital + enriched.reduce((s,t) => s + t.pnl, 0),
    [enriched, settings.startingCapital]);

  const saveTrade = (trade) => {
    if (trade.id) {
      setTrades(prev => prev.map(t => t.id === trade.id ? trade : t));
    } else {
      setTrades(prev => [...prev, { ...trade, id: Date.now().toString() }]);
    }
    setShowForm(false);
    setEditTrade(null);
  };

  const deleteTrade = (id) => {
    if (confirm('Delete this trade?')) {
      setTrades(prev => prev.filter(t => t.id !== id));
    }
  };

  const exportCSV = () => {
    if (!trades.length) return;
    const headers = ['Date','Asset','Market','Direction','Entry','Exit','Size','Risked','Stop','TP','Fees','Strategy','PnL','PnL%','R','Win','Emotion','Confidence','Tags','Mistakes','Notes'];
    const rows = enriched.map(t => [
      t.entryTime, t.asset, t.market, t.direction, t.entryPrice, t.exitPrice,
      t.positionSize, t.capitalRisked, t.stopLoss, t.takeProfit, t.fees, t.strategy,
      t.pnl, t.pnlPct, t.rMultiple, t.isWin ? 'W' : 'L',
      t.emotion, t.confidence, (t.tags||[]).join('|'), (t.mistakes||[]).join('|'),
      (t.notes||'').replace(/[\n,]/g,' ')
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${c ?? ''}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `trading-journal-${dateKey(new Date())}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  if (!loaded) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-cyan-400 font-mono text-sm tracking-widest animate-pulse">LOADING TERMINAL...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-zinc-100" style={{fontFamily: "'JetBrains Mono', ui-monospace, monospace"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap');
        * { font-family: 'Space Grotesk', system-ui, sans-serif; }
        .mono, .mono * { font-family: 'JetBrains Mono', ui-monospace, monospace !important; }
        .num { font-family: 'JetBrains Mono', ui-monospace, monospace; font-variant-numeric: tabular-nums; }
        .grid-bg {
          background-image:
            linear-gradient(rgba(34, 211, 238, 0.03) 1px, transparent 1px),
            linear-gradient(90deg, rgba(34, 211, 238, 0.03) 1px, transparent 1px);
          background-size: 40px 40px;
        }
        .glow-green { box-shadow: 0 0 20px rgba(16, 185, 129, 0.15), inset 0 1px 0 rgba(16, 185, 129, 0.1); }
        .glow-red { box-shadow: 0 0 20px rgba(239, 68, 68, 0.15), inset 0 1px 0 rgba(239, 68, 68, 0.1); }
        .glow-cyan { box-shadow: 0 0 20px rgba(34, 211, 238, 0.1), inset 0 1px 0 rgba(34, 211, 238, 0.1); }
        .scanline::before {
          content: ''; position: absolute; inset: 0; pointer-events: none;
          background: linear-gradient(transparent 50%, rgba(34, 211, 238, 0.02) 50%);
          background-size: 100% 4px;
        }
        @keyframes pulse-dot { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
        .pulse-dot { animation: pulse-dot 1.5s ease-in-out infinite; }
        @keyframes ticker-fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        .fade-in { animation: ticker-fade 0.3s ease-out; }
        .scrollbar-thin::-webkit-scrollbar { width: 6px; height: 6px; }
        .scrollbar-thin::-webkit-scrollbar-track { background: transparent; }
        .scrollbar-thin::-webkit-scrollbar-thumb { background: #27272a; border-radius: 3px; }
        .scrollbar-thin::-webkit-scrollbar-thumb:hover { background: #3f3f46; }
        input, select, textarea {
          background: #0f0f10; border: 1px solid #27272a; color: #fafafa;
          padding: 8px 12px; border-radius: 6px; font-size: 13px; width: 100%;
          transition: all 0.15s;
        }
        input:focus, select:focus, textarea:focus {
          outline: none; border-color: #22d3ee; box-shadow: 0 0 0 3px rgba(34, 211, 238, 0.1);
        }
        label { font-size: 10px; color: #71717a; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 500; }
      `}</style>

      <TopBar balance={balance} settings={settings} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

      <div className="flex">
        <Sidebar view={view} setView={setView} setShowForm={setShowForm} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

        <main className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">
          {view === 'dashboard' && (
            <Dashboard
              trades={enriched}
              settings={settings}
              balance={balance}
              tab={dashTab}
              setTab={setDashTab}
            />
          )}
          {view === 'journal' && (
            <Journal
              trades={sorted}
              settings={settings}
              onEdit={(t) => { setEditTrade(t); setShowForm(true); }}
              onDelete={deleteTrade}
              filterMarket={filterMarket}
              setFilterMarket={setFilterMarket}
              searchQ={searchQ}
              setSearchQ={setSearchQ}
              onAdd={() => setShowForm(true)}
              onExport={exportCSV}
            />
          )}
          {view === 'analytics' && <Analytics trades={enriched} settings={settings} />}
          {view === 'settings' && <SettingsPanel settings={settings} setSettings={setSettings} trades={trades} setTrades={setTrades} />}
        </main>
      </div>

      {showForm && (
        <TradeForm
          trade={editTrade}
          onSave={saveTrade}
          onCancel={() => { setShowForm(false); setEditTrade(null); }}
        />
      )}
    </div>
  );
}

// ============ TOP BAR ============
function TopBar({ balance, settings, sidebarOpen, setSidebarOpen }) {
  const change = balance - settings.startingCapital;
  const pct = settings.startingCapital > 0 ? (change / settings.startingCapital) * 100 : 0;
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const i = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(i);
  }, []);

  return (
    <header className="sticky top-0 z-30 bg-[#0a0a0b]/95 backdrop-blur border-b border-zinc-800/80">
      <div className="flex items-center justify-between px-4 md:px-6 h-14">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="md:hidden text-zinc-400 hover:text-zinc-100 -ml-1 p-1"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
          </button>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-400 pulse-dot shadow-[0_0_8px_rgba(16,185,129,0.8)]"></div>
            <span className="text-xs tracking-[0.2em] text-zinc-400 font-medium">LEDGER<span className="text-cyan-400">.TERM</span></span>
          </div>
        </div>

        <div className="flex items-center gap-4 md:gap-6">
          <div className="hidden sm:flex items-center gap-2 text-xs">
            <span className="text-zinc-500">EQUITY</span>
            <span className="num font-semibold text-zinc-100">${fmt(balance)}</span>
            <span className={`num text-[11px] px-1.5 py-0.5 rounded ${change >= 0 ? 'text-emerald-400 bg-emerald-500/10' : 'text-red-400 bg-red-500/10'}`}>
              {change >= 0 ? '▲' : '▼'} {fmtPct(pct)}
            </span>
          </div>
          <div className="text-[11px] text-zinc-500 num hidden md:block">
            {time.toLocaleTimeString('en-US', { hour12: false })} UTC{(-time.getTimezoneOffset()/60 >= 0 ? '+' : '')}{-time.getTimezoneOffset()/60}
          </div>
        </div>
      </div>
    </header>
  );
}

// ============ SIDEBAR ============
function Sidebar({ view, setView, setShowForm, sidebarOpen, setSidebarOpen }) {
  const items = [
    { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    { id: 'journal', label: 'Journal', icon: BookOpen },
    { id: 'analytics', label: 'Analytics', icon: Activity },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  return (
    <>
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/60 z-40 md:hidden" onClick={() => setSidebarOpen(false)}></div>
      )}
      <aside className={`
        fixed md:sticky top-14 left-0 z-50 md:z-10
        w-60 md:w-56 h-[calc(100vh-3.5rem)]
        bg-[#0a0a0b] border-r border-zinc-800/80
        transform transition-transform duration-200
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        flex flex-col
      `}>
        <div className="p-3">
          <button
            onClick={() => { setShowForm(true); setSidebarOpen(false); }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-xs font-medium tracking-wider transition-all hover:shadow-[0_0_20px_rgba(34,211,238,0.2)]"
          >
            <Plus size={14} /> NEW TRADE
          </button>
        </div>

        <nav className="flex-1 px-2">
          {items.map(it => {
            const Icon = it.icon;
            const active = view === it.id;
            return (
              <button
                key={it.id}
                onClick={() => { setView(it.id); setSidebarOpen(false); }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-all mb-0.5 ${
                  active
                    ? 'bg-zinc-900 text-zinc-100 border-l-2 border-cyan-400'
                    : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900/50'
                }`}
              >
                <Icon size={15} />
                <span className="text-[13px] font-medium tracking-wide">{it.label}</span>
                {active && <ChevronRight size={12} className="ml-auto text-cyan-400" />}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-zinc-800/80">
          <div className="text-[10px] text-zinc-600 tracking-widest mono">v1.0.0 · LIVE</div>
        </div>
      </aside>
    </>
  );
}

// ============ DASHBOARD ============
function Dashboard({ trades, settings, balance, tab, setTab }) {
  const today = dateKey(new Date());
  const now = new Date();

  const todayTrades = trades.filter(t => dateKey(t.exitTime || t.entryTime) === today);
  const weekTrades = trades.filter(t => {
    const d = new Date(t.exitTime || t.entryTime);
    const diff = (now - d) / (1000 * 60 * 60 * 24);
    return diff <= 7 && diff >= 0;
  });
  const monthTrades = trades.filter(t => {
    const d = new Date(t.exitTime || t.entryTime);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
        <div>
          <div className="text-[10px] tracking-[0.3em] text-zinc-500 mb-1">PERFORMANCE</div>
          <h1 className="text-2xl md:text-3xl font-light tracking-tight">Dashboard</h1>
        </div>
        <div className="flex bg-zinc-900/60 border border-zinc-800 rounded-md p-0.5">
          {['daily', 'weekly', 'monthly'].map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-1.5 text-[11px] tracking-wider uppercase rounded transition-all ${
                tab === t ? 'bg-cyan-500/20 text-cyan-300' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >{t}</button>
          ))}
        </div>
      </div>

      {tab === 'daily' && <DailyView trades={todayTrades} balance={balance} settings={settings} />}
      {tab === 'weekly' && <WeeklyView trades={weekTrades} allTrades={trades} />}
      {tab === 'monthly' && <MonthlyView allTrades={trades} balance={balance} settings={settings} />}
    </div>
  );
}

// ============ STAT CARD ============
function StatCard({ label, value, sub, color = 'cyan', icon: Icon, accent }) {
  const colors = {
    green: { text: 'text-emerald-400', bg: 'bg-emerald-500/5', border: 'border-emerald-500/20' },
    red: { text: 'text-red-400', bg: 'bg-red-500/5', border: 'border-red-500/20' },
    cyan: { text: 'text-cyan-400', bg: 'bg-cyan-500/5', border: 'border-cyan-500/20' },
    purple: { text: 'text-purple-400', bg: 'bg-purple-500/5', border: 'border-purple-500/20' },
    amber: { text: 'text-amber-400', bg: 'bg-amber-500/5', border: 'border-amber-500/20' },
    zinc: { text: 'text-zinc-300', bg: 'bg-zinc-800/30', border: 'border-zinc-800' },
  };
  const c = colors[color] || colors.cyan;

  return (
    <div className={`relative rounded-lg border ${c.border} ${c.bg} p-4 fade-in overflow-hidden group hover:border-opacity-50 transition-all`}>
      {accent && <div className={`absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent ${c.text.replace('text-','via-')} to-transparent opacity-50`}></div>}
      <div className="flex items-start justify-between mb-3">
        <div className="text-[10px] tracking-[0.2em] uppercase text-zinc-500 font-medium">{label}</div>
        {Icon && <Icon size={14} className={c.text + ' opacity-60'} />}
      </div>
      <div className={`num text-2xl font-semibold ${c.text} leading-none mb-1`}>{value}</div>
      {sub && <div className="text-[11px] text-zinc-500 mt-2 num">{sub}</div>}
    </div>
  );
}

// ============ DAILY VIEW ============
function DailyView({ trades, balance, settings }) {
  const pnl = trades.reduce((s, t) => s + t.pnl, 0);
  const wins = trades.filter(t => t.isWin).length;
  const winRate = trades.length ? (wins / trades.length) * 100 : 0;
  const best = trades.reduce((m, t) => !m || t.pnl > m.pnl ? t : m, null);
  const worst = trades.reduce((m, t) => !m || t.pnl < m.pnl ? t : m, null);
  const roi = settings.startingCapital > 0 ? (pnl / settings.startingCapital) * 100 : 0;
  const totalMargin = trades.reduce((s, t) => s + calcMargin(t, settings.leverage || 500), 0);
  const marginPctOfAccount = settings.startingCapital > 0 ? (totalMargin / settings.startingCapital) * 100 : 0;

  // Equity curve for the day
  const sorted = [...trades].sort((a,b) => new Date(a.exitTime || a.entryTime) - new Date(b.exitTime || b.entryTime));
  let running = balance - pnl;
  const curve = [{ time: 'Open', equity: running }];
  sorted.forEach((t, i) => {
    running += t.pnl;
    curve.push({ time: `T${i+1}`, equity: running, pnl: t.pnl });
  });

  // Risk alert
  const dailyLoss = pnl < 0 ? Math.abs(pnl) : 0;
  const lossPct = (dailyLoss / settings.startingCapital) * 100;
  const breachedLimit = lossPct >= settings.dailyLossLimit;

  return (
    <div className="space-y-6">
      {breachedLimit && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg border border-red-500/30 bg-red-500/5 glow-red">
          <AlertTriangle size={18} className="text-red-400 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-red-300">Daily loss limit breached</div>
            <div className="text-[11px] text-red-400/80 mt-0.5">You've lost {fmtPct(-lossPct)} today (limit: {settings.dailyLossLimit}%). Consider stopping for the day.</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Today's PnL" value={fmt$(pnl)} sub={fmtPct(roi)} color={pnl >= 0 ? 'green' : 'red'} icon={DollarSign} accent />
        <StatCard label="Trades" value={trades.length} sub={`${wins}W · ${trades.length - wins}L`} color="cyan" icon={Activity} />
        <StatCard label="Win Rate" value={`${fmt(winRate, 0)}%`} sub={`${wins} of ${trades.length}`} color="purple" icon={Target} />
        <StatCard label={`Margin Used 1:${settings.leverage || 500}`} value={fmt$(totalMargin)} sub={`${fmt(marginPctOfAccount, 0)}% of capital`} color={marginPctOfAccount > 50 ? 'amber' : 'cyan'} icon={Zap} />
        <StatCard label="Best Trade" value={best ? fmt$(best.pnl) : '—'} sub={best?.asset || ''} color="green" icon={TrendingUp} />
        <StatCard label="Worst Trade" value={worst ? fmt$(worst.pnl) : '—'} sub={worst?.asset || ''} color="red" icon={TrendingDown} />
      </div>

      <Card title="Equity Curve · Today" subtitle="Real-time PnL progression">
        {curve.length > 1 ? (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={curve} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={pnl >= 0 ? '#10b981' : '#ef4444'} stopOpacity={0.3}/>
                  <stop offset="100%" stopColor={pnl >= 0 ? '#10b981' : '#ef4444'} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" />
              <XAxis dataKey="time" stroke="#52525b" fontSize={11} />
              <YAxis stroke="#52525b" fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(1)}k`} domain={['auto','auto']} />
              <Tooltip content={<DarkTooltip />} />
              <ReferenceLine y={balance - pnl} stroke="#52525b" strokeDasharray="3 3" />
              <Line type="monotone" dataKey="equity" stroke={pnl >= 0 ? '#10b981' : '#ef4444'} strokeWidth={2} dot={{ r: 3, fill: pnl >= 0 ? '#10b981' : '#ef4444' }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : <EmptyChart label="No trades today" />}
      </Card>
    </div>
  );
}

// ============ WEEKLY VIEW ============
function WeeklyView({ trades, allTrades }) {
  const pnl = trades.reduce((s,t) => s + t.pnl, 0);
  const wins = trades.filter(t => t.isWin).length;
  const winRate = trades.length ? (wins/trades.length)*100 : 0;
  const avgR = trades.length ? trades.reduce((s,t) => s + t.rMultiple, 0) / trades.length : 0;
  const roi = trades.reduce((s,t) => s + t.pnlPct, 0);

  // Daily breakdown
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = dateKey(d);
    const dayTrades = trades.filter(t => dateKey(t.exitTime || t.entryTime) === k);
    days.push({
      day: d.toLocaleDateString('en-US', { weekday: 'short' }),
      pnl: +dayTrades.reduce((s,t) => s + t.pnl, 0).toFixed(2),
      trades: dayTrades.length
    });
  }

  // Most traded
  const assetCounts = trades.reduce((acc, t) => {
    acc[t.asset] = (acc[t.asset] || 0) + 1;
    return acc;
  }, {});
  const topAssets = Object.entries(assetCounts).sort((a,b) => b[1]-a[1]).slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="7D PnL" value={fmt$(pnl)} sub={`${trades.length} trades`} color={pnl >= 0 ? 'green' : 'red'} icon={DollarSign} accent />
        <StatCard label="Weekly ROI" value={fmtPct(roi)} sub="Sum of trade %" color="cyan" icon={Percent} />
        <StatCard label="Win Rate" value={`${fmt(winRate, 0)}%`} sub={`${wins}W · ${trades.length-wins}L`} color="purple" icon={Target} />
        <StatCard label="Avg R" value={fmt(avgR)} sub="Reward:Risk" color={avgR >= 0 ? 'green' : 'red'} icon={Zap} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card title="Daily Breakdown" subtitle="Last 7 days" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={days} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" />
              <XAxis dataKey="day" stroke="#52525b" fontSize={11} />
              <YAxis stroke="#52525b" fontSize={11} tickFormatter={(v) => `$${v}`} />
              <Tooltip content={<DarkTooltip />} />
              <ReferenceLine y={0} stroke="#52525b" />
              <Bar dataKey="pnl" radius={[3,3,0,0]}>
                {days.map((d,i) => <Cell key={i} fill={d.pnl >= 0 ? '#10b981' : '#ef4444'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Most Traded" subtitle="Top assets this week">
          <div className="space-y-2">
            {topAssets.length ? topAssets.map(([asset, count], i) => {
              const max = topAssets[0][1];
              return (
                <div key={asset} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300 mono">{asset}</span>
                    <span className="text-zinc-500 num">{count}</span>
                  </div>
                  <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-cyan-500 to-purple-500" style={{ width: `${(count/max)*100}%` }}></div>
                  </div>
                </div>
              );
            }) : <div className="text-xs text-zinc-500 text-center py-8">No trades this week</div>}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ============ MONTHLY VIEW ============
function MonthlyView({ allTrades, balance, settings }) {
  const latest = allTrades.reduce((m, t) => { const d = dateKey(t.exitTime || t.entryTime); return d > m ? d : m; }, '');
  const [ym, setYm] = useState(() => latest ? { year: +latest.slice(0, 4), month: +latest.slice(5, 7) - 1 } : { year: new Date().getFullYear(), month: new Date().getMonth() });
  const [selDay, setSelDay] = useState(null);
  const pad = (n) => String(n).padStart(2, '0');
  const prefix = `${ym.year}-${pad(ym.month + 1)}-`;
  const tradeDay = (t) => dateKey(t.exitTime || t.entryTime);
  const trades = allTrades.filter(t => tradeDay(t).startsWith(prefix));
  const priorPnl = allTrades.filter(t => tradeDay(t) < `${prefix}01`).reduce((s, t) => s + t.pnl, 0);
  const shiftMonth = (delta) => { const d = new Date(ym.year, ym.month + delta, 1); setYm({ year: d.getFullYear(), month: d.getMonth() }); setSelDay(null); };
  const pnl = trades.reduce((s,t) => s + t.pnl, 0);
  const roi = settings.startingCapital > 0 ? (pnl / settings.startingCapital) * 100 : 0;
  const wins = trades.filter(t => t.isWin).length;

  // Calendar heatmap
  const now = new Date();
  const year = ym.year;
  const month = ym.month;
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month+1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const k = `${prefix}${pad(d)}`;
    const dayTrades = trades.filter(t => tradeDay(t) === k);
    const dayPnl = dayTrades.reduce((s,t) => s + t.pnl, 0);
    cells.push({ day: d, key: k, pnl: dayPnl, count: dayTrades.length, isToday: k === todayKey });
  }

  const maxAbsPnl = Math.max(...cells.filter(c => c).map(c => Math.abs(c.pnl)), 1);

  // Strategy performance
  const stratStats = STRATEGIES.map(s => {
    const ts = trades.filter(t => t.strategy === s);
    return { strategy: s, count: ts.length, pnl: +ts.reduce((sum,t) => sum + t.pnl, 0).toFixed(2) };
  }).filter(s => s.count > 0);

  // Emotion vs PnL scatter
  const scatterData = trades.filter(t => t.emotion).map(t => ({
    emotion: +t.emotion,
    pnl: t.pnl,
    asset: t.asset
  }));

  // Equity curve for month
  const sorted = [...trades].sort((a,b) => new Date(a.exitTime || a.entryTime) - new Date(b.exitTime || b.entryTime));
  let run = settings.startingCapital + priorPnl;
  const equity = [{ idx: 0, equity: run, label: 'Start' }];
  sorted.forEach((t, i) => {
    run += t.pnl;
    equity.push({ idx: i+1, equity: +run.toFixed(2), label: t.asset });
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Monthly PnL" value={fmt$(pnl)} sub={`${trades.length} trades`} color={pnl >= 0 ? 'green' : 'red'} icon={DollarSign} accent />
        <StatCard label="ROI" value={fmtPct(roi)} sub="vs starting capital" color="cyan" icon={Percent} />
        <StatCard label="Win Rate" value={`${trades.length ? fmt((wins/trades.length)*100, 0) : 0}%`} sub={`${wins} winners`} color="purple" icon={Target} />
        <StatCard label="Best Day" value={cells.filter(c=>c && c.count).length ? fmt$(Math.max(...cells.filter(c=>c && c.count).map(c=>c.pnl))) : '—'} color="green" icon={Award} />
      </div>

      <Card title="Calendar Heatmap" subtitle={`${new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} · ${trades.length} trades · tap a day for details`}>
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => shiftMonth(-1)} className="px-3 py-1.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 hover:bg-zinc-800">← Prev</button>
          <span className="text-xs text-zinc-400 tracking-widest uppercase">{new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
          <button onClick={() => shiftMonth(1)} className="px-3 py-1.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 hover:bg-zinc-800">Next →</button>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {['S','M','T','W','T','F','S'].map((d,i) => (
            <div key={i} className="text-[10px] text-zinc-600 text-center pb-2 tracking-widest">{d}</div>
          ))}
          {cells.map((c, i) => {
            if (!c) return <div key={i}></div>;
            const intensity = c.count ? Math.min(Math.abs(c.pnl) / maxAbsPnl, 1) : 0;
            const bg = c.count === 0 ? 'bg-zinc-900/50' :
              c.pnl > 0 ? `rgba(16, 185, 129, ${0.15 + intensity * 0.5})` :
              c.pnl < 0 ? `rgba(239, 68, 68, ${0.15 + intensity * 0.5})` :
              'bg-zinc-800';
            return (
              <div
                key={i}
                className={`aspect-square rounded flex flex-col items-center justify-center text-[10px] border ${
                  c.isToday ? 'border-cyan-400/60 ring-1 ring-cyan-400/30' : 'border-zinc-800/50'
                } ${selDay === c.key ? 'ring-2 ring-cyan-400' : ''} transition-all hover:border-zinc-600 cursor-pointer`}
                onClick={() => setSelDay(selDay === c.key ? null : c.key)}
                style={{ background: typeof bg === 'string' && bg.startsWith('rgba') ? bg : undefined }}
                title={c.count ? `Day ${c.day}: ${fmt$(c.pnl)} (${c.count} trades)` : `Day ${c.day}`}
              >
                <span className={`num font-medium ${c.count ? 'text-zinc-100' : 'text-zinc-600'}`}>{c.day}</span>
                {c.count > 0 && (
                  <span className={`num text-[8px] ${c.pnl >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {c.pnl >= 0 ? '+' : ''}{Math.round(c.pnl)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {selDay && (
          <div className="mt-4 pt-4 border-t border-zinc-800/60">
            <div className="text-xs text-zinc-400 mb-2">{selDay} · {trades.filter(t => tradeDay(t) === selDay).length} trade(s)</div>
            <div className="space-y-1.5">
              {trades.filter(t => tradeDay(t) === selDay).sort((a, b) => new Date(a.exitTime || a.entryTime) - new Date(b.exitTime || b.entryTime)).map(t => (
                <div key={t.id} className="flex items-center justify-between text-[11px] num px-2 py-1.5 rounded bg-zinc-900/60">
                  <span className="text-zinc-400">{(t.exitTime || t.entryTime).slice(11, 16)}</span>
                  <span className={t.direction === 'Long' ? 'text-emerald-400' : 'text-red-400'}>{t.direction === 'Long' ? 'BUY' : 'SELL'} {t.asset}</span>
                  <span className="text-zinc-500">{t.entryPrice} → {t.exitPrice}</span>
                  <span className={t.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>{fmt$(t.pnl)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Strategy Performance" subtitle="PnL by setup">
          {stratStats.length ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stratStats} layout="vertical" margin={{ top: 5, right: 20, left: 60, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" horizontal={false} />
                <XAxis type="number" stroke="#52525b" fontSize={11} tickFormatter={(v) => `$${v}`} />
                <YAxis type="category" dataKey="strategy" stroke="#52525b" fontSize={11} width={80} />
                <Tooltip content={<DarkTooltip />} />
                <ReferenceLine x={0} stroke="#52525b" />
                <Bar dataKey="pnl" radius={[0,3,3,0]}>
                  {stratStats.map((s,i) => <Cell key={i} fill={s.pnl >= 0 ? '#10b981' : '#ef4444'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <EmptyChart label="No strategy data" />}
        </Card>

        <Card title="Emotion vs PnL" subtitle="Mood correlation">
          {scatterData.length ? (
            <ResponsiveContainer width="100%" height={240}>
              <ScatterChart margin={{ top: 10, right: 20, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" />
                <XAxis type="number" dataKey="emotion" name="Emotion" domain={[0.5, 5.5]} ticks={[1,2,3,4,5]} stroke="#52525b" fontSize={11}
                  tickFormatter={(v) => EMOTIONS[v-1]?.label.slice(0,4) || ''}
                />
                <YAxis type="number" dataKey="pnl" name="PnL" stroke="#52525b" fontSize={11} tickFormatter={(v) => `$${v}`} />
                <Tooltip content={<DarkTooltip />} cursor={{ strokeDasharray: '3 3', stroke: '#52525b' }} />
                <ReferenceLine y={0} stroke="#52525b" />
                <Scatter data={scatterData}>
                  {scatterData.map((d,i) => <Cell key={i} fill={d.pnl >= 0 ? '#10b981' : '#ef4444'} />)}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          ) : <EmptyChart label="No emotion data" />}
        </Card>
      </div>

      <Card title="Equity Curve · Month-to-Date" subtitle="Cumulative balance">
        {equity.length > 1 ? (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={equity} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" />
              <XAxis dataKey="idx" stroke="#52525b" fontSize={11} />
              <YAxis stroke="#52525b" fontSize={11} tickFormatter={(v) => `$${(v/1000).toFixed(1)}k`} domain={['auto','auto']} />
              <Tooltip content={<DarkTooltip />} />
              <Line type="monotone" dataKey="equity" stroke="#22d3ee" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : <EmptyChart label="No trades this month" />}
      </Card>
    </div>
  );
}

// ============ ANALYTICS ============
function Analytics({ trades, settings }) {
  const wins = trades.filter(t => t.isWin);
  const losses = trades.filter(t => !t.isWin);
  const totalWin = wins.reduce((s,t) => s + t.pnl, 0);
  const totalLoss = Math.abs(losses.reduce((s,t) => s + t.pnl, 0));
  const profitFactor = totalLoss > 0 ? totalWin / totalLoss : (totalWin > 0 ? Infinity : 0);
  const avgWin = wins.length ? totalWin / wins.length : 0;
  const avgLoss = losses.length ? totalLoss / losses.length : 0;
  const winLossRatio = avgLoss > 0 ? avgWin / avgLoss : 0;
  const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;

  // Sharpe-like ratio (using % returns)
  const returns = trades.map(t => t.pnlPct);
  const meanRet = returns.length ? returns.reduce((a,b) => a+b, 0) / returns.length : 0;
  const variance = returns.length ? returns.reduce((s,r) => s + Math.pow(r - meanRet, 2), 0) / returns.length : 0;
  const stdDev = Math.sqrt(variance);
  const sharpe = stdDev > 0 ? meanRet / stdDev : 0;

  // Streak
  const sorted = [...trades].sort((a,b) => new Date(b.exitTime || b.entryTime) - new Date(a.exitTime || a.entryTime));
  let currStreak = 0;
  let streakType = null;
  for (const t of sorted) {
    if (streakType === null) { streakType = t.isWin; currStreak = 1; }
    else if (t.isWin === streakType) currStreak++;
    else break;
  }

  // Discipline score
  const planFollowed = trades.filter(t => (t.tags||[]).some(tag => tag.toLowerCase().includes('plan-followed') || tag.toLowerCase().includes('disciplined'))).length;
  const stopRespected = trades.filter(t => t.stopLoss && +t.stopLoss > 0).length;
  const noRevenge = trades.filter(t => !(t.tags||[]).some(tag => tag.toLowerCase().includes('revenge')) && !(t.mistakes||[]).includes('Revenge Trade')).length;
  const disciplineScore = trades.length ? Math.round(((planFollowed + stopRespected + noRevenge) / (trades.length * 3)) * 100) : 0;

  // Mistakes breakdown
  const mistakeCounts = {};
  losses.forEach(t => {
    (t.mistakes || []).forEach(m => {
      mistakeCounts[m] = (mistakeCounts[m] || 0) + 1;
    });
  });
  const mistakeData = Object.entries(mistakeCounts).map(([name, value]) => ({ name, value }));

  // Strategy pie
  const stratCounts = {};
  trades.forEach(t => {
    if (t.strategy) stratCounts[t.strategy] = (stratCounts[t.strategy] || 0) + 1;
  });
  const stratPieData = Object.entries(stratCounts).map(([name, value]) => ({ name, value }));
  const PIE_COLORS = ['#22d3ee', '#a855f7', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#84cc16', '#06b6d4'];

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      <div>
        <div className="text-[10px] tracking-[0.3em] text-zinc-500 mb-1">DEEP STATS</div>
        <h1 className="text-2xl md:text-3xl font-light tracking-tight">Analytics</h1>
      </div>

      {/* Quick stats row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Profit Factor" value={profitFactor === Infinity ? '∞' : fmt(profitFactor)} sub={profitFactor >= 1.5 ? 'Strong' : profitFactor >= 1 ? 'Profitable' : 'Negative'} color={profitFactor >= 1 ? 'green' : 'red'} icon={Zap} accent />
        <StatCard label="Win Rate" value={`${fmt(winRate, 0)}%`} sub={`${wins.length}/${trades.length}`} color="cyan" icon={Target} />
        <StatCard label="Avg Win" value={fmt$(avgWin)} sub={`${wins.length} wins`} color="green" icon={TrendingUp} />
        <StatCard label="Avg Loss" value={fmt$(-avgLoss)} sub={`${losses.length} losses`} color="red" icon={TrendingDown} />
        <StatCard label="W/L Ratio" value={fmt(winLossRatio)} sub="avg win÷loss" color="purple" icon={Activity} />
        <StatCard label="Sharpe (~)" value={fmt(sharpe)} sub="Per-trade basis" color={sharpe >= 0 ? 'green' : 'red'} icon={Brain} />
      </div>

      {/* Streak + Discipline */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Current Streak" subtitle={streakType === true ? 'Hot hand' : streakType === false ? 'Cold spell' : 'No data'}>
          <div className="flex items-center justify-center py-6 gap-6">
            <div className={`relative ${streakType === true ? 'text-orange-400' : 'text-cyan-400'}`}>
              {streakType === true ? <Flame size={64} className="drop-shadow-[0_0_20px_rgba(251,146,60,0.6)]" /> : streakType === false ? <Snowflake size={64} className="drop-shadow-[0_0_20px_rgba(34,211,238,0.6)]" /> : <Activity size={64} />}
            </div>
            <div>
              <div className={`num text-5xl font-light ${streakType === true ? 'text-emerald-400' : streakType === false ? 'text-red-400' : 'text-zinc-400'}`}>
                {currStreak}
              </div>
              <div className="text-xs text-zinc-500 tracking-widest uppercase mt-1">
                {streakType === true ? 'Win Streak' : streakType === false ? 'Loss Streak' : 'No Trades'}
              </div>
            </div>
          </div>
        </Card>

        <Card title="Discipline Score" subtitle="Plan adherence rating">
          <div className="py-4">
            <div className="flex items-baseline gap-2 mb-3">
              <div className={`num text-5xl font-light ${disciplineScore >= 80 ? 'text-emerald-400' : disciplineScore >= 60 ? 'text-amber-400' : 'text-red-400'}`}>
                {disciplineScore}
              </div>
              <div className="text-xl text-zinc-500">/100</div>
            </div>
            <div className="h-2 bg-zinc-900 rounded-full overflow-hidden mb-4">
              <div
                className={`h-full transition-all duration-1000 ${disciplineScore >= 80 ? 'bg-gradient-to-r from-emerald-500 to-cyan-400' : disciplineScore >= 60 ? 'bg-gradient-to-r from-amber-500 to-orange-400' : 'bg-gradient-to-r from-red-500 to-pink-400'}`}
                style={{ width: `${disciplineScore}%` }}
              ></div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <div><div className="text-zinc-500">Stops Set</div><div className="num text-zinc-200">{stopRespected}/{trades.length}</div></div>
              <div><div className="text-zinc-500">Plan Followed</div><div className="num text-zinc-200">{planFollowed}/{trades.length}</div></div>
              <div><div className="text-zinc-500">No Revenge</div><div className="num text-zinc-200">{noRevenge}/{trades.length}</div></div>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Strategy Distribution" subtitle="Trade count by setup">
          {stratPieData.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={stratPieData} cx="50%" cy="50%" outerRadius={90} innerRadius={50} dataKey="value" stroke="#0a0a0b" strokeWidth={2}>
                  {stratPieData.map((_,i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip content={<DarkTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
              </PieChart>
            </ResponsiveContainer>
          ) : <EmptyChart label="No strategy data" />}
        </Card>

        <Card title="Mistake Tracker" subtitle="Categorized losses">
          {mistakeData.length ? (
            <div className="space-y-3 py-2">
              {mistakeData.sort((a,b) => b.value - a.value).map(m => {
                const max = Math.max(...mistakeData.map(d => d.value));
                return (
                  <div key={m.name}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-300">{m.name}</span>
                      <span className="num text-zinc-500">{m.value} {m.value === 1 ? 'trade' : 'trades'}</span>
                    </div>
                    <div className="h-2 bg-zinc-900 rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-red-500/80 to-red-500/40" style={{ width: `${(m.value/max)*100}%` }}></div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <EmptyChart label="No mistakes logged on losses" />}
        </Card>
      </div>
    </div>
  );
}

// ============ JOURNAL ============
function Journal({ trades, settings, onEdit, onDelete, filterMarket, setFilterMarket, searchQ, setSearchQ, onAdd, onExport }) {
  const filtered = trades.filter(t => {
    if (filterMarket !== 'all' && t.market !== filterMarket) return false;
    if (searchQ) {
      const q = searchQ.toLowerCase();
      return (t.asset || '').toLowerCase().includes(q) ||
             (t.notes || '').toLowerCase().includes(q) ||
             (t.tags || []).some(tag => tag.toLowerCase().includes(q));
    }
    return true;
  });

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
        <div>
          <div className="text-[10px] tracking-[0.3em] text-zinc-500 mb-1">RECORDS</div>
          <h1 className="text-2xl md:text-3xl font-light tracking-tight">Journal</h1>
          <div className="text-xs text-zinc-500 mt-1 num">{filtered.length} of {trades.length} entries</div>
        </div>
        <div className="flex gap-2">
          <button onClick={onExport} disabled={!trades.length} className="flex items-center gap-2 px-3 py-2 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs hover:bg-zinc-800 transition disabled:opacity-50">
            <Download size={13} /> CSV
          </button>
          <button onClick={onAdd} className="flex items-center gap-2 px-3 py-2 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs hover:bg-cyan-500/20 transition">
            <Plus size={13} /> NEW
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            placeholder="Search asset, notes, tags..."
            value={searchQ}
            onChange={e => setSearchQ(e.target.value)}
            style={{ paddingLeft: '36px' }}
          />
        </div>
        <select value={filterMarket} onChange={e => setFilterMarket(e.target.value)} className="sm:w-40">
          <option value="all">All Markets</option>
          {MARKETS.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-20 border border-dashed border-zinc-800 rounded-lg">
          <BookOpen size={32} className="mx-auto text-zinc-700 mb-3" />
          <div className="text-sm text-zinc-400 mb-1">No trades found</div>
          <div className="text-xs text-zinc-600">Add your first trade to start journaling</div>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(t => <TradeRow key={t.id} t={t} leverage={settings?.leverage || 500} onEdit={onEdit} onDelete={onDelete} />)}
        </div>
      )}
    </div>
  );
}

function TradeRow({ t, leverage, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const emo = EMOTIONS.find(e => +e.value === +t.emotion);

  return (
    <div className={`rounded-lg border ${t.isWin ? 'border-emerald-500/20 bg-emerald-500/[0.02]' : 'border-red-500/20 bg-red-500/[0.02]'} overflow-hidden transition-all hover:border-opacity-50`}>
      <div className="p-3 md:p-4 cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-center gap-3 md:gap-4">
          <div className={`flex flex-col items-center justify-center w-12 h-12 rounded-md ${t.direction === 'Long' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
            {t.direction === 'Long' ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
            <span className="text-[9px] tracking-widest mt-0.5">{t.direction === 'Long' ? 'LONG' : 'SHORT'}</span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-zinc-100 mono text-sm">{t.asset}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 tracking-wider">{t.market}</span>
              {t.strategy && <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 tracking-wider">{t.strategy}</span>}
            </div>
            <div className="text-[11px] text-zinc-500 mt-1 num">
              {new Date(t.entryTime || t.exitTime).toLocaleDateString()} · Size {t.positionSize} · R {fmt(t.rMultiple)}
            </div>
          </div>

          <div className="text-right flex-shrink-0">
            <div className={`num font-semibold text-sm md:text-base ${t.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {t.pnl >= 0 ? '+' : ''}{fmt$(t.pnl)}
            </div>
            <div className={`num text-[11px] ${t.pnl >= 0 ? 'text-emerald-500/70' : 'text-red-500/70'}`}>
              {fmtPct(t.pnlPct)}
            </div>
          </div>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-zinc-800/50 bg-zinc-950/50 p-3 md:p-4 fade-in">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3 text-xs">
            <Field label="Entry" value={`$${fmt(+t.entryPrice)}`} />
            <Field label="Exit" value={`$${fmt(+t.exitPrice)}`} />
            <Field label="Stop" value={t.stopLoss ? `$${fmt(+t.stopLoss)}` : '—'} />
            <Field label="Target" value={t.takeProfit ? `$${fmt(+t.takeProfit)}` : '—'} />
            <Field label="Risked" value={fmt$(+t.capitalRisked || 0)} />
            <Field label="Fees" value={fmt$(+t.fees || 0)} />
            <Field label="Notional" value={fmt$(calcNotional(t))} />
            <Field label={`Margin (1:${leverage})`} value={fmt$(calcMargin(t, leverage))} />
            <Field label="Duration" value={t.duration} />
            <Field label="Confidence" value={t.confidence ? `${t.confidence}/10` : '—'} />
          </div>

          {(emo || (t.tags && t.tags.length) || (t.mistakes && t.mistakes.length)) && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {emo && <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ background: emo.color + '20', color: emo.color }}>● {emo.label}</span>}
              {(t.tags || []).map(tag => <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300">#{tag}</span>)}
              {(t.mistakes || []).map(m => <span key={m} className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-300">⚠ {m}</span>)}
            </div>
          )}

          {t.notes && (
            <div className="text-[12px] text-zinc-400 italic border-l-2 border-zinc-700 pl-3 mb-3 leading-relaxed">{t.notes}</div>
          )}

          {t.screenshotData && (
            <a href={t.screenshotData} target="_blank" rel="noopener noreferrer" className="block mb-2">
              <img src={t.screenshotData} alt="Trade screenshot" className="max-h-48 rounded border border-zinc-800 hover:border-zinc-600 transition" />
            </a>
          )}

          {t.screenshot && (
            <a href={t.screenshot} target="_blank" rel="noopener noreferrer" className="text-[11px] text-cyan-400 hover:underline">↗ View chart screenshot</a>
          )}

          <div className="flex justify-end gap-2 mt-3 pt-3 border-t border-zinc-800/50">
            <button onClick={() => onEdit(t)} className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] bg-zinc-800/50 hover:bg-zinc-800 text-zinc-300">
              <Edit2 size={11} /> Edit
            </button>
            <button onClick={() => onDelete(t.id)} className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] bg-red-500/10 hover:bg-red-500/20 text-red-400">
              <Trash2 size={11} /> Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-0.5">{label}</div>
      <div className="num text-zinc-200">{value}</div>
    </div>
  );
}

// ============ TRADE FORM ============
function TradeForm({ trade, onSave, onCancel }) {
  const isEdit = !!trade;
  const now = new Date();
  const localISO = (d) => {
    const off = d.getTimezoneOffset();
    const local = new Date(d.getTime() - off * 60000);
    return local.toISOString().slice(0,16);
  };

  const [form, setForm] = useState({
    id: trade?.id,
    entryTime: trade?.entryTime || localISO(now),
    exitTime: trade?.exitTime || localISO(now),
    asset: trade?.asset || '',
    market: trade?.market || 'Forex',
    direction: trade?.direction || 'Long',
    entryPrice: trade?.entryPrice || '',
    exitPrice: trade?.exitPrice || '',
    positionSize: trade?.positionSize || '',
    capitalRisked: trade?.capitalRisked || '',
    stopLoss: trade?.stopLoss || '',
    takeProfit: trade?.takeProfit || '',
    fees: trade?.fees || '',
    strategy: trade?.strategy || 'Breakout',
    customStrategy: '',
    emotion: trade?.emotion || 3,
    confidence: trade?.confidence || 5,
    notes: trade?.notes || '',
    screenshot: trade?.screenshot || '',
    tags: trade?.tags || [],
    mistakes: trade?.mistakes || [],
  });

  const [tagInput, setTagInput] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState(null);
  const [extractResult, setExtractResult] = useState(null);
  const [screenshotData, setScreenshotData] = useState(trade?.screenshotData || null);

  const handleScreenshotUpload = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setExtractError('Please upload an image file (PNG, JPG, WEBP)');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setExtractError('Image too large (max 5MB). Try compressing it.');
      return;
    }

    setExtracting(true);
    setExtractError(null);
    setExtractResult(null);

    try {
      const { base64, mediaType, dataUrl } = await fileToBase64(file);
      // Compress for storage/display while sending full-res to API
      const compressed = await compressImage(dataUrl, 900, 0.75);
      setScreenshotData(compressed);

      if (!extractionEnabled) {
        // No AI configured — just attach the image
        setExtractResult(null);
        return;
      }

      const result = await extractTradeFromImage(base64, mediaType);
      setExtractResult(result);

      // Apply extracted fields to form (only non-null values)
      setForm(prev => {
        const next = { ...prev };
        if (result.asset) next.asset = result.asset.toUpperCase();
        if (result.market && MARKETS.includes(result.market)) next.market = result.market;
        if (result.direction === 'Long' || result.direction === 'Short') next.direction = result.direction;
        if (result.entryPrice != null) next.entryPrice = String(result.entryPrice);
        if (result.exitPrice != null) next.exitPrice = String(result.exitPrice);
        if (result.positionSize != null) next.positionSize = String(result.positionSize);
        if (result.stopLoss != null) next.stopLoss = String(result.stopLoss);
        if (result.takeProfit != null) next.takeProfit = String(result.takeProfit);
        if (result.fees != null) next.fees = String(result.fees);
        if (result.entryTime) {
          try {
            const d = new Date(result.entryTime);
            if (!isNaN(d.getTime())) next.entryTime = localISO(d);
          } catch {}
        }
        if (result.exitTime) {
          try {
            const d = new Date(result.exitTime);
            if (!isNaN(d.getTime())) next.exitTime = localISO(d);
          } catch {}
        }
        if (result.notes) next.notes = (next.notes ? next.notes + '\n' : '') + result.notes;
        return next;
      });
    } catch (err) {
      setExtractError(err.message || 'Failed to extract trade data');
      setScreenshotData(null);
    } finally {
      setExtracting(false);
    }
  };

  const removeScreenshot = () => {
    setScreenshotData(null);
    setExtractResult(null);
    setExtractError(null);
  };

  const update = (k, v) => setForm(prev => ({ ...prev, [k]: v }));
  const preview = useMemo(() => calcTrade(form), [form]);

  const submit = (e) => {
    e.preventDefault();
    if (!form.asset || !form.entryPrice || !form.exitPrice || !form.positionSize) return;
    const finalStrategy = form.strategy === 'Other' && form.customStrategy ? form.customStrategy : form.strategy;
    onSave({ ...form, strategy: finalStrategy, screenshotData });
  };

  const addTag = () => {
    const t = tagInput.trim().replace(/^#/, '');
    if (t && !form.tags.includes(t)) {
      update('tags', [...form.tags, t]);
      setTagInput('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur flex items-start md:items-center justify-center p-2 md:p-4 overflow-y-auto">
      <div className="bg-[#0a0a0b] border border-zinc-800 rounded-xl w-full max-w-3xl my-4 md:my-8 relative scanline overflow-hidden">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-[#0a0a0b]">
          <div>
            <div className="text-[10px] tracking-[0.3em] text-zinc-500">{isEdit ? 'EDIT' : 'NEW'}</div>
            <h2 className="text-lg font-light">{isEdit ? 'Edit Trade' : 'Log Trade'}</h2>
          </div>
          <button onClick={onCancel} className="text-zinc-500 hover:text-zinc-100 p-1"><X size={18}/></button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4">
          {/* Screenshot upload / auto-extract */}
          <ScreenshotUploader
            screenshotData={screenshotData}
            extracting={extracting}
            extractError={extractError}
            extractResult={extractResult}
            onUpload={handleScreenshotUpload}
            onRemove={removeScreenshot}
          />

          {/* Live preview */}
          <div className={`rounded-lg border ${preview.pnl >= 0 ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-red-500/30 bg-red-500/5'} px-4 py-3 flex items-center justify-between`}>
            <div className="text-[10px] tracking-widest text-zinc-500">LIVE PREVIEW</div>
            <div className="flex gap-4 text-xs">
              <div><span className="text-zinc-500">PnL </span><span className={`num font-semibold ${preview.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{fmt$(preview.pnl)}</span></div>
              <div><span className="text-zinc-500">% </span><span className={`num ${preview.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{fmtPct(preview.pnlPct)}</span></div>
              <div><span className="text-zinc-500">R </span><span className="num text-zinc-200">{fmt(preview.rMultiple)}</span></div>
            </div>
          </div>

          {/* Time */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label>Entry Time</label><input type="datetime-local" value={form.entryTime} onChange={e => update('entryTime', e.target.value)} /></div>
            <div><label>Exit Time</label><input type="datetime-local" value={form.exitTime} onChange={e => update('exitTime', e.target.value)} /></div>
          </div>

          {/* Asset & market */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1"><label>Asset/Ticker *</label><input placeholder="BTC/USD" value={form.asset} onChange={e => update('asset', e.target.value.toUpperCase())} required /></div>
            <div><label>Market</label><select value={form.market} onChange={e => update('market', e.target.value)}>{MARKETS.map(m => <option key={m}>{m}</option>)}</select></div>
            <div>
              <label>Direction</label>
              <div className="flex gap-1 bg-zinc-900 border border-zinc-800 rounded p-0.5">
                {['Long', 'Short'].map(d => (
                  <button type="button" key={d} onClick={() => update('direction', d)} className={`flex-1 py-1.5 text-xs rounded transition ${
                    form.direction === d
                      ? d === 'Long' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}>{d.toUpperCase()}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Prices */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><label>Entry Price *</label><input type="number" step="any" value={form.entryPrice} onChange={e => update('entryPrice', e.target.value)} required /></div>
            <div><label>Exit Price *</label><input type="number" step="any" value={form.exitPrice} onChange={e => update('exitPrice', e.target.value)} required /></div>
            <div>
              <label>Position Size *{form.market === 'Forex' && <span className="text-zinc-600 normal-case tracking-normal ml-1">(units · 0.1 lots = 10,000)</span>}</label>
              <input type="number" step="any" value={form.positionSize} onChange={e => update('positionSize', e.target.value)} required />
            </div>
            <div><label>Capital Risked $</label><input type="number" step="any" value={form.capitalRisked} onChange={e => update('capitalRisked', e.target.value)} /></div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div><label>Stop Loss</label><input type="number" step="any" value={form.stopLoss} onChange={e => update('stopLoss', e.target.value)} /></div>
            <div><label>Take Profit</label><input type="number" step="any" value={form.takeProfit} onChange={e => update('takeProfit', e.target.value)} /></div>
            <div><label>Fees</label><input type="number" step="any" value={form.fees} onChange={e => update('fees', e.target.value)} /></div>
          </div>

          {/* Strategy */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label>Strategy</label>
              <select value={form.strategy} onChange={e => update('strategy', e.target.value)}>
                {STRATEGIES.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            {form.strategy === 'Other' && (
              <div><label>Custom Strategy</label><input value={form.customStrategy} onChange={e => update('customStrategy', e.target.value)} placeholder="Custom name" /></div>
            )}
          </div>

          {/* Emotion + Confidence */}
          <div>
            <label>Emotional State</label>
            <div className="flex gap-1.5 mt-1.5">
              {EMOTIONS.map(em => (
                <button type="button" key={em.value} onClick={() => update('emotion', em.value)} className={`flex-1 py-2 px-2 rounded text-[11px] border transition ${
                  +form.emotion === +em.value
                    ? 'border-current'
                    : 'border-zinc-800 text-zinc-500 hover:border-zinc-700'
                }`} style={+form.emotion === +em.value ? { color: em.color, background: em.color + '15' } : {}}>
                  {em.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label>Confidence (Pre-Entry): <span className="text-cyan-400 num">{form.confidence}/10</span></label>
            <input type="range" min="1" max="10" value={form.confidence} onChange={e => update('confidence', +e.target.value)} className="w-full mt-2" style={{ accentColor: '#22d3ee' }} />
          </div>

          {/* Mistakes (if loss) */}
          {preview.pnl < 0 && (
            <div>
              <label>Mistakes (for losing trades)</label>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {MISTAKES.map(m => {
                  const active = form.mistakes.includes(m);
                  return (
                    <button type="button" key={m} onClick={() => update('mistakes', active ? form.mistakes.filter(x => x !== m) : [...form.mistakes, m])} className={`px-2.5 py-1 rounded text-[11px] border transition ${
                      active ? 'bg-red-500/20 border-red-500/40 text-red-300' : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:border-zinc-700'
                    }`}>{m}</button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tags */}
          <div>
            <label>Tags</label>
            <div className="flex gap-2 mt-1.5">
              <input
                placeholder="plan-followed, breakout..."
                value={tagInput}
                onChange={e => setTagInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }}
              />
              <button type="button" onClick={addTag} className="px-3 rounded bg-zinc-800 hover:bg-zinc-700 text-xs flex-shrink-0">Add</button>
            </div>
            {form.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {form.tags.map(tag => (
                  <span key={tag} className="text-[11px] px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 flex items-center gap-1">
                    #{tag}
                    <button type="button" onClick={() => update('tags', form.tags.filter(t => t !== tag))}><X size={10}/></button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Notes */}
          <div><label>Notes / Lessons Learned</label><textarea rows={3} value={form.notes} onChange={e => update('notes', e.target.value)} placeholder="What went right? What went wrong? Key takeaways..." /></div>

          <div><label>Or Paste Screenshot URL</label><input value={form.screenshot} onChange={e => update('screenshot', e.target.value)} placeholder="https://... (alternative to upload)" /></div>

          <div className="flex gap-2 pt-3 sticky bottom-0 bg-[#0a0a0b]">
            <button type="button" onClick={onCancel} className="flex-1 py-2.5 rounded-md border border-zinc-800 text-zinc-300 text-sm hover:bg-zinc-900">Cancel</button>
            <button type="submit" className="flex-1 py-2.5 rounded-md bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-sm hover:bg-cyan-500/30 font-medium">{isEdit ? 'Save Changes' : 'Log Trade'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============ SCREENSHOT UPLOADER ============
function ScreenshotUploader({ screenshotData, extracting, extractError, extractResult, onUpload, onRemove }) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUpload(file);
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          onUpload(file);
          return;
        }
      }
    }
  };

  // Empty state — drop zone
  if (!screenshotData && !extracting) {
    return (
      <div
        onDrop={handleDrop}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onPaste={handlePaste}
        onClick={() => inputRef.current?.click()}
        tabIndex={0}
        className={`relative rounded-lg border-2 border-dashed cursor-pointer transition-all p-5 ${
          dragOver
            ? 'border-cyan-400 bg-cyan-500/10'
            : 'border-zinc-700 bg-gradient-to-br from-cyan-500/[0.03] to-purple-500/[0.03] hover:border-zinc-600 hover:bg-cyan-500/5'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onUpload(e.target.files?.[0])}
        />
        <div className="flex items-center gap-4">
          <div className="flex-shrink-0 w-12 h-12 rounded-lg bg-gradient-to-br from-cyan-500/20 to-purple-500/20 border border-cyan-500/30 flex items-center justify-center">
            <Sparkles size={20} className="text-cyan-400" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-medium text-zinc-100">{extractionEnabled ? 'Auto-fill from screenshot' : 'Attach screenshot'}</span>
              {extractionEnabled && <span className="text-[9px] tracking-widest px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">AI</span>}
            </div>
            <div className="text-[11px] text-zinc-500 mt-1">
              {extractionEnabled
                ? "Drop · paste · or click. We'll read your screenshot and pre-fill the form."
                : "Drop · paste · or click. Image attaches to the trade. Enable AI extraction in .env to auto-fill."}
            </div>
          </div>
          <Upload size={16} className="text-zinc-500 flex-shrink-0 hidden sm:block" />
        </div>

        {extractError && (
          <div className="mt-3 pt-3 border-t border-zinc-800 flex items-start gap-2 text-[11px] text-red-400">
            <AlertTriangle size={12} className="flex-shrink-0 mt-0.5" />
            <span>{extractError}</span>
          </div>
        )}
      </div>
    );
  }

  // Extracting state
  if (extracting) {
    return (
      <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-4 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-cyan-500/10 to-transparent animate-[shimmer_1.5s_infinite]" style={{
          backgroundSize: '200% 100%',
          animation: 'shimmer 1.5s linear infinite'
        }}></div>
        <style>{`@keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }`}</style>
        <div className="relative flex items-center gap-3">
          {screenshotData && (
            <img src={screenshotData} alt="" className="w-16 h-16 rounded object-cover border border-zinc-800 opacity-60" />
          )}
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <Loader2 size={14} className="text-cyan-400 animate-spin" />
              <span className="text-sm text-cyan-300">Reading screenshot...</span>
            </div>
            <div className="text-[11px] text-zinc-500 mt-1">Extracting asset, prices, size, and more</div>
          </div>
        </div>
      </div>
    );
  }

  // Result state
  const conf = extractResult?.confidence;
  const confColor = conf === 'high' ? 'emerald' : conf === 'medium' ? 'amber' : 'red';
  const confColors = {
    emerald: { text: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30' },
    amber: { text: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/30' },
    red: { text: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/30' },
  };
  const cc = confColors[confColor];

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 overflow-hidden">
      <div className="flex gap-3 p-3">
        <img src={screenshotData} alt="Trade screenshot" className="w-20 h-20 rounded object-cover border border-zinc-800 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            {extractResult ? (
              <>
                <CheckCircle2 size={13} className="text-emerald-400" />
                <span className="text-xs font-medium text-zinc-200">Form pre-filled</span>
                {conf && (
                  <span className={`text-[9px] tracking-widest px-1.5 py-0.5 rounded uppercase ${cc.bg} ${cc.text} ${cc.border} border`}>
                    {conf} confidence
                  </span>
                )}
              </>
            ) : (
              <>
                <ImageIcon size={13} className="text-zinc-400" />
                <span className="text-xs text-zinc-300">Screenshot attached</span>
              </>
            )}
          </div>
          <div className="text-[11px] text-zinc-500 leading-relaxed">
            {extractResult?.warnings?.length > 0 ? (
              <span className="text-amber-400/80">⚠ {extractResult.warnings.join(' · ')}</span>
            ) : extractResult ? (
              'Review the fields below and adjust if needed before saving.'
            ) : (
              'Image attached to this trade.'
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="flex-shrink-0 w-7 h-7 rounded flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
          title="Remove screenshot"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

// ============ SETTINGS ============
function SettingsPanel({ settings, setSettings, trades, setTrades }) {
  const [local, setLocal] = useState(settings);
  const update = (k,v) => setLocal(prev => ({ ...prev, [k]: v }));

  const save = () => {
    setSettings({
      ...local,
      startingCapital: +local.startingCapital || 0,
      dailyLossLimit: +local.dailyLossLimit || 3,
      leverage: +local.leverage || 1
    });
    alert('Settings saved');
  };

  const clearAll = () => {
    if (confirm('This will permanently delete ALL trades. Continue?')) {
      if (confirm('Are you absolutely sure? This cannot be undone.')) {
        setTrades([]);
      }
    }
  };

  const fileInputRef = useRef(null);
  const [importMsg, setImportMsg] = useState(null);

  const handleImport = async (file) => {
    if (!file) return;
    setImportMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('Expected an array of trades');
      // Validate minimum shape
      const valid = parsed.filter(t => t && t.asset && t.entryPrice && t.exitPrice && t.positionSize);
      if (!valid.length) throw new Error('No valid trades in file');
      // Merge with existing, deduplicate by id
      const existingIds = new Set(trades.map(t => t.id));
      const fresh = valid.filter(t => !existingIds.has(t.id)).map(t => ({
        ...t,
        id: t.id || `${Date.now()}-${Math.random().toString(36).slice(2,8)}`
      }));
      setTrades(prev => [...prev, ...fresh]);
      setImportMsg({ type: 'success', text: `Imported ${fresh.length} trade${fresh.length === 1 ? '' : 's'} (${valid.length - fresh.length} duplicates skipped)` });
    } catch (err) {
      setImportMsg({ type: 'error', text: err.message || 'Failed to import file' });
    }
  };

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(trades, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trades-backup-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <div className="text-[10px] tracking-[0.3em] text-zinc-500 mb-1">CONFIG</div>
        <h1 className="text-2xl md:text-3xl font-light tracking-tight">Settings</h1>
      </div>

      <Card title="Account" subtitle="Capital and risk parameters">
        <div className="space-y-4">
          <div>
            <label>Starting Capital ($)</label>
            <input type="number" value={local.startingCapital} onChange={e => update('startingCapital', e.target.value)} />
            <div className="text-[11px] text-zinc-500 mt-1">Your initial account balance. Equity = Starting + Cumulative PnL.</div>
          </div>
          <div>
            <label>Daily Loss Limit (%)</label>
            <input type="number" value={local.dailyLossLimit} onChange={e => update('dailyLossLimit', e.target.value)} />
            <div className="text-[11px] text-zinc-500 mt-1">Triggers an alert on the daily dashboard when breached.</div>
          </div>
          <div>
            <label>Leverage (1:X)</label>
            <input type="number" value={local.leverage ?? 500} onChange={e => update('leverage', e.target.value)} />
            <div className="text-[11px] text-zinc-500 mt-1">Account leverage from your broker. Used to calculate margin per trade. Typical retail forex: 1:30 to 1:500.</div>
          </div>
          <div>
            <label>Trader Name</label>
            <input value={local.name} onChange={e => update('name', e.target.value)} />
          </div>
          <button onClick={save} className="w-full py-2.5 rounded-md bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-sm hover:bg-cyan-500/30 font-medium">Save Settings</button>
        </div>
      </Card>

      <Card title="Data Management" subtitle="Import, export, and manage trade history">
        <div className="space-y-3">
          <div className="text-xs text-zinc-400">Total trades stored: <span className="num text-zinc-200">{trades.length}</span></div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => { handleImport(e.target.files?.[0]); e.target.value = ''; }}
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="py-2.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs hover:bg-cyan-500/20 flex items-center justify-center gap-2"
            >
              <Upload size={13} /> Import JSON
            </button>
            <button
              onClick={exportJSON}
              disabled={!trades.length}
              className="py-2.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs hover:bg-zinc-800 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Download size={13} /> Export JSON
            </button>
          </div>

          {importMsg && (
            <div className={`text-[11px] px-3 py-2 rounded border ${
              importMsg.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}>
              {importMsg.type === 'success' ? '✓ ' : '⚠ '}{importMsg.text}
            </div>
          )}

          <div className="text-[11px] text-zinc-500 pt-1">
            Import accepts a JSON array of trade objects. Duplicates (matching id) are skipped. Use Export to back up your journal regularly.
          </div>

          <button onClick={clearAll} className="w-full py-2.5 rounded-md bg-red-500/10 border border-red-500/30 text-red-400 text-sm hover:bg-red-500/20 mt-2">
            Clear All Data
          </button>
        </div>
      </Card>

      <Card title="About" subtitle="System info">
        <div className="space-y-2 text-xs text-zinc-400">
          <div className="flex justify-between"><span>Version</span><span className="num text-zinc-300">1.0.0</span></div>
          <div className="flex justify-between"><span>Storage</span><span className="text-zinc-300">Persistent (cross-session)</span></div>
          <div className="flex justify-between"><span>Build</span><span className="num text-zinc-300">LEDGER.TERM</span></div>
        </div>
      </Card>
    </div>
  );
}

// ============ SHARED ============
function Card({ title, subtitle, children, className = '' }) {
  return (
    <div className={`rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-4 md:p-5 ${className}`}>
      {(title || subtitle) && (
        <div className="flex items-baseline justify-between mb-4 pb-3 border-b border-zinc-800/50">
          <div>
            {title && <h3 className="text-sm font-medium text-zinc-200 tracking-wide">{title}</h3>}
            {subtitle && <div className="text-[11px] text-zinc-500 mt-0.5">{subtitle}</div>}
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

function DarkTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="bg-zinc-950 border border-zinc-700 rounded px-3 py-2 text-xs shadow-2xl">
      {label && <div className="text-zinc-500 mb-1 mono text-[10px] tracking-widest">{label}</div>}
      {payload.map((p,i) => (
        <div key={i} className="flex items-center gap-2 num" style={{ color: p.color || '#fafafa' }}>
          <span className="capitalize">{p.name}:</span>
          <span className="font-medium">{typeof p.value === 'number' ? (p.name?.toLowerCase().includes('pnl') || p.name?.toLowerCase().includes('equity') ? `$${fmt(p.value)}` : fmt(p.value)) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

function EmptyChart({ label }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-zinc-600">
      <BarChart3 size={28} className="mb-2 opacity-30" />
      <div className="text-xs tracking-wider">{label}</div>
    </div>
  );
}