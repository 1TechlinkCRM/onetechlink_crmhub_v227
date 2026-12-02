'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, PieChart, Pie, Cell, Legend,
} from 'recharts';
import Icon from '@/components/ui/AppIcon';
import {
  fetchTickets, fetchUserProfiles, subscribeToTickets, exportToCSV, TicketRow, formatHoursFromMinutes,
  ticketFirstResponseMins, ticketResolutionMins, averageMins, normalizeTicketStatus, computeTicketStats,
} from '@/lib/supabase/crmService';

type ExtTicket = TicketRow & {
  first_response_at?: string | null;
  resolved_at?: string | null;
  csat_score?: number | null;
  category?: string | null;
};

interface AgentProfile { id: string; full_name: string }

const DAY = 24 * 60 * 60 * 1000;

function isClosed(t: ExtTicket) {
  return normalizeTicketStatus(t.status) === 'Closed';
}

function formatDuration(mins: number | null): string {
  return formatHoursFromMinutes(mins);
}

function avg(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function toInputDate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfWeek(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - diff);
  return x;
}

interface Metrics {
  total: number;
  open: number;
  resolved: number;
  overdue: number;
  slaCompliance: number | null;
  avgFirstResponse: number | null;
  avgResolution: number | null;
  csat: number | null;
  csatCount: number;
}

function computeMetrics(list: ExtTicket[], now: Date): Metrics {
  const stats = computeTicketStats(list);
  const resolved = list.filter(isClosed);
  const open = list.filter(t => !isClosed(t));
  const overdue = open.filter(t => !!t.sla_deadline && new Date(t.sla_deadline) < now);

  const withSla = list.filter(t => !!t.sla_deadline);
  const met = withSla.filter(t => {
    const deadline = new Date(t.sla_deadline as string).getTime();
    if (isClosed(t)) {
      const end = new Date(t.resolved_at || t.updated_at).getTime();
      return end <= deadline;
    }
    return deadline >= now.getTime();
  });

  const frt = list.map(t => ticketFirstResponseMins(t));

  const res = list.map(t => ticketResolutionMins(t));

  const scores = list.map(t => t.csat_score).filter((v): v is number => typeof v === 'number' && v > 0);

  return {
    total: stats.total,
    open: stats.active,
    resolved: stats.closed,
    overdue: overdue.length,
    slaCompliance: withSla.length ? (met.length / withSla.length) * 100 : null,
    avgFirstResponse: averageMins(frt),
    avgResolution: averageMins(res),
    csat: avg(scores),
    csatCount: scores.length,
  };
}

const PIE_COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899', '#14b8a6'];

export default function SupportAnalyticsDashboard() {
  const [tickets, setTickets] = useState<ExtTicket[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date(0));
  const [report, setReport] = useState<'weekly' | 'monthly'>('weekly');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [agentFilter, setAgentFilter] = useState('All');

  const load = useCallback(async () => {
    const [t, a] = await Promise.all([fetchTickets({}), fetchUserProfiles('Customer Support')]);
    setTickets((t || []) as ExtTicket[]);
    setAgents(((a || []) as AgentProfile[]).map(x => ({ id: x.id, full_name: x.full_name })));
    setNow(new Date());
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const unsub = subscribeToTickets(() => {
      setLive(true);
      setTimeout(() => setLive(false), 2000);
      load();
    });
    return unsub;
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : null;
    return tickets.filter(t => {
      const created = new Date(t.created_at).getTime();
      if (from !== null && created < from) return false;
      if (to !== null && created > to) return false;
      if (agentFilter === 'Unassigned' && t.assigned_to) return false;
      if (agentFilter !== 'All' && agentFilter !== 'Unassigned' && t.assigned_to !== agentFilter) return false;
      return true;
    });
  }, [tickets, dateFrom, dateTo, agentFilter]);

  const metrics = useMemo(() => computeMetrics(filtered, now), [filtered, now]);

  const agentRows = useMemo(() => {
    const ids = new Set<string>();
    filtered.forEach(t => { if (t.assigned_to) ids.add(t.assigned_to); });
    agents.forEach(a => { if (agentFilter === 'All' || agentFilter === a.id) ids.add(a.id); });
    return Array.from(ids).map(id => {
      const mine = filtered.filter(t => t.assigned_to === id);
      const name = agents.find(a => a.id === id)?.full_name
        || mine[0]?.assigned_to_profile?.full_name || 'Unknown agent';
      const m = computeMetrics(mine, now);
      return {
        id, name, assigned: mine.length, resolved: m.resolved, pending: m.open,
        overdue: m.overdue, sla: m.slaCompliance, frt: m.avgFirstResponse, csat: m.csat,
      };
    }).sort((a, b) => b.assigned - a.assigned);
  }, [filtered, agents, agentFilter, now]);

  const periodRows = useMemo(() => {
    const rows: { label: string; start: number; end: number }[] = [];
    if (report === 'weekly') {
      const base = startOfWeek(now);
      for (let i = 7; i >= 0; i--) {
        const s = new Date(base.getTime() - i * 7 * DAY);
        const e = new Date(s.getTime() + 7 * DAY);
        rows.push({ label: `${s.getDate()}/${s.getMonth() + 1}`, start: s.getTime(), end: e.getTime() });
      }
    } else {
      for (let i = 5; i >= 0; i--) {
        const s = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const e = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        rows.push({
          label: s.toLocaleString('en-GB', { month: 'short', year: '2-digit' }),
          start: s.getTime(), end: e.getTime(),
        });
      }
    }
    return rows.map(r => {
      const inPeriod = filtered.filter(t => {
        const c = new Date(t.created_at).getTime();
        return c >= r.start && c < r.end;
      });
      const m = computeMetrics(inPeriod, now);
      const resolvedInPeriod = filtered.filter(t => {
        if (!isClosed(t)) return false;
        const c = new Date(t.resolved_at || t.updated_at).getTime();
        return c >= r.start && c < r.end;
      }).length;
      return {
        period: r.label, created: m.total, resolved: resolvedInPeriod,
        overdue: m.overdue, sla: m.slaCompliance, frt: m.avgFirstResponse,
        resolution: m.avgResolution, csat: m.csat,
      };
    });
  }, [filtered, report, now]);

  const statusData = useMemo(() => {
    const counts: Record<string, number> = {};
    filtered.forEach(t => { const s = normalizeTicketStatus(t.status); counts[s] = (counts[s] || 0) + 1; });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  const agentChart = agentRows.map(r => ({
    name: r.name.split(' ')[0], Assigned: r.assigned, Resolved: r.resolved, Pending: r.pending,
  }));

  function handleExport() {
    exportToCSV(
      agentRows.map(r => ({
        Agent: r.name, Assigned: r.assigned, Resolved: r.resolved, Pending: r.pending, Overdue: r.overdue,
        'SLA Compliance %': r.sla === null ? '' : r.sla.toFixed(1),
        'Avg First Response': formatDuration(r.frt),
        CSAT: r.csat === null ? '' : r.csat.toFixed(2),
      })),
      'support_agent_performance',
    );
    exportToCSV(
      periodRows.map(r => ({
        Period: r.period, Created: r.created, Resolved: r.resolved, Overdue: r.overdue,
        'SLA Compliance %': r.sla === null ? '' : r.sla.toFixed(1),
        'Avg First Response': formatDuration(r.frt),
        'Avg Resolution': formatDuration(r.resolution),
        CSAT: r.csat === null ? '' : r.csat.toFixed(2),
      })),
      `support_${report}_report`,
    );
  }

  const kpis = [
    { label: 'Total Tickets', value: String(metrics.total), icon: 'TicketIcon', tone: 'bg-indigo-50 text-indigo-600' },
    { label: 'Open Tickets', value: String(metrics.open), icon: 'InboxIcon', tone: 'bg-blue-50 text-blue-600' },
    { label: 'Resolved Tickets', value: String(metrics.resolved), icon: 'CheckCircleIcon', tone: 'bg-green-50 text-green-600' },
    { label: 'Overdue Tickets', value: String(metrics.overdue), icon: 'ExclamationTriangleIcon', tone: 'bg-rose-50 text-rose-600' },
    { label: 'SLA Compliance', value: metrics.slaCompliance === null ? '—' : `${metrics.slaCompliance.toFixed(1)}%`, icon: 'ShieldCheckIcon', tone: 'bg-emerald-50 text-emerald-600' },
    { label: 'Avg First Response', value: formatDuration(metrics.avgFirstResponse), icon: 'BoltIcon', tone: 'bg-amber-50 text-amber-600' },
    { label: 'Avg Resolution Time', value: formatDuration(metrics.avgResolution), icon: 'ClockIcon', tone: 'bg-purple-50 text-purple-600' },
    { label: 'CSAT', value: metrics.csat === null ? '—' : `${metrics.csat.toFixed(2)} / 5`, icon: 'StarIcon', tone: 'bg-yellow-50 text-yellow-600', sub: metrics.csatCount ? `${metrics.csatCount} ratings` : 'No ratings yet' },
  ];

  const hasFilters = !!dateFrom || !!dateTo || agentFilter !== 'All';

  return (
    <div className="space-y-6 fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Support Analytics</h1>
            {live && (
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                Live
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Real-time performance of the customer support team
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-muted-foreground">From</label>
            <input type="date" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)}
              className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary" />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-muted-foreground">To</label>
            <input type="date" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)}
              className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary" />
          </div>
          <select value={agentFilter} onChange={e => setAgentFilter(e.target.value)}
            className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
            <option value="All">All Agents</option>
            <option value="Unassigned">Unassigned</option>
            {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
          </select>
          {hasFilters && (
            <button onClick={() => { setDateFrom(''); setDateTo(''); setAgentFilter('All'); }} className="btn-ghost text-xs">
              Clear
            </button>
          )}
          <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
            <Icon name="ArrowDownTrayIcon" size={14} />
            Export
          </button>
        </div>
      </div>

      <div className="flex gap-2 text-xs">
        <button onClick={() => { const t = new Date(); setDateFrom(toInputDate(startOfWeek(t))); setDateTo(toInputDate(t)); }}
          className="px-2.5 py-1 rounded-full border border-border hover:bg-muted">This week</button>
        <button onClick={() => { const t = new Date(); setDateFrom(toInputDate(new Date(t.getFullYear(), t.getMonth(), 1))); setDateTo(toInputDate(t)); }}
          className="px-2.5 py-1 rounded-full border border-border hover:bg-muted">This month</button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map(k => (
          <div key={k.label} className="card border border-border p-4">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-2 ${k.tone}`}>
              <Icon name={k.icon as Parameters<typeof Icon>[0]['name']} size={18} />
            </div>
            <p className="text-xs text-muted-foreground font-medium">{k.label}</p>
            <p className="text-2xl font-bold text-foreground mt-0.5">{loading ? '—' : k.value}</p>
            {k.sub && <p className="text-xs text-muted-foreground mt-0.5">{k.sub}</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card border border-border p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-foreground">
              {report === 'weekly' ? 'Weekly' : 'Monthly'} ticket volume vs resolved
            </h3>
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              {(['weekly', 'monthly'] as const).map(r => (
                <button key={r} onClick={() => setReport(r)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors capitalize ${report === r ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>
                  {r}
                </button>
              ))}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={periodRows}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="period" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Area type="monotone" dataKey="created" name="Created" stroke="#6366f1" fill="#6366f120" />
              <Area type="monotone" dataKey="resolved" name="Resolved" stroke="#22c55e" fill="#22c55e20" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card border border-border p-4">
          <h3 className="font-semibold text-foreground mb-4">Tickets by status</h3>
          {statusData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-16">No tickets in range</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={statusData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} dataKey="value">
                  {statusData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend iconSize={10} wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="card border border-border p-4">
        <h3 className="font-semibold text-foreground mb-4">Agent workload — assigned, resolved, pending</h3>
        {agentChart.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-10">No agent data for this selection</p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={agentChart}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="Assigned" fill="#6366f1" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Resolved" fill="#22c55e" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Pending" fill="#f59e0b" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card border border-border">
        <div className="p-4 border-b border-border">
          <h3 className="font-semibold text-foreground">Individual agent performance</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                {['Agent', 'Assigned', 'Resolved', 'Pending', 'Overdue', 'SLA', 'Avg First Response', 'CSAT'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {agentRows.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">No agents to show</td></tr>
              )}
              {agentRows.map(r => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium text-foreground">{r.name}</td>
                  <td className="px-4 py-3">{r.assigned}</td>
                  <td className="px-4 py-3 text-green-700">{r.resolved}</td>
                  <td className="px-4 py-3 text-amber-700">{r.pending}</td>
                  <td className={`px-4 py-3 ${r.overdue > 0 ? 'text-rose-600 font-semibold' : ''}`}>{r.overdue}</td>
                  <td className="px-4 py-3">{r.sla === null ? '—' : `${r.sla.toFixed(0)}%`}</td>
                  <td className="px-4 py-3">{formatDuration(r.frt)}</td>
                  <td className="px-4 py-3">{r.csat === null ? '—' : r.csat.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card border border-border">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <h3 className="font-semibold text-foreground capitalize">{report} performance report</h3>
          <span className="text-xs text-muted-foreground">
            {report === 'weekly' ? 'Last 8 weeks' : 'Last 6 months'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                {[report === 'weekly' ? 'Week of' : 'Month', 'Created', 'Resolved', 'Overdue', 'SLA', 'Avg First Response', 'Avg Resolution', 'CSAT'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...periodRows].reverse().map(r => (
                <tr key={r.period} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium text-foreground">{r.period}</td>
                  <td className="px-4 py-3">{r.created}</td>
                  <td className="px-4 py-3 text-green-700">{r.resolved}</td>
                  <td className={`px-4 py-3 ${r.overdue > 0 ? 'text-rose-600 font-semibold' : ''}`}>{r.overdue}</td>
                  <td className="px-4 py-3">{r.sla === null ? '—' : `${r.sla.toFixed(0)}%`}</td>
                  <td className="px-4 py-3">{formatDuration(r.frt)}</td>
                  <td className="px-4 py-3">{formatDuration(r.resolution)}</td>
                  <td className="px-4 py-3">{r.csat === null ? '—' : r.csat.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
