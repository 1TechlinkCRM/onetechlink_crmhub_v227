'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import Icon from '@/components/ui/AppIcon';
import {
  fetchTickets, fetchUserProfiles, subscribeToTickets, fetchAgentActivity,
  subscribeToAgentActivity, exportToCSV, TicketRow, AgentActivityRow,
  formatHoursFromMinutes, ticketFirstResponseMins, ticketResolutionMins, averageMins,
  normalizeTicketStatus, computeTicketStats,
} from '@/lib/supabase/crmService';

type ExtTicket = TicketRow & {
  first_response_at?: string | null;
  resolved_at?: string | null;
  csat_score?: number | null;
};

interface AgentProfile { id: string; full_name: string }

type Period = 'daily' | 'weekly' | 'monthly';

const DAY = 24 * 60 * 60 * 1000;
const CLOSED = ['Resolved', 'Closed'];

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
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function relativeTime(iso: string | null, now: Date): string {
  if (!iso) return 'No activity recorded';
  const diff = now.getTime() - new Date(iso).getTime();
  if (diff < 60000) return 'Just now';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

interface Metrics {
  assigned: number;
  resolved: number;
  open: number;
  pending: number;
  overdue: number;
  escalated: number;
  slaCompliance: number | null;
  avgFirstResponse: number | null;
  avgResolution: number | null;
  csat: number | null;
  csatCount: number;
}

function computeMetrics(list: ExtTicket[], now: Date): Metrics {
  const stats = computeTicketStats(list);
  const resolved = list.filter(isClosed);
  const notClosed = list.filter(t => !isClosed(t));
  const overdue = notClosed.filter(t => !!t.sla_deadline && new Date(t.sla_deadline) < now);
  const escalated = list.filter(t => normalizeTicketStatus(t.status) === 'Escalated');

  const withSla = list.filter(t => !!t.sla_deadline);
  const met = withSla.filter(t => {
    const deadline = new Date(t.sla_deadline as string).getTime();
    if (isClosed(t)) {
      return new Date(t.resolved_at || t.updated_at).getTime() <= deadline;
    }
    return deadline >= now.getTime();
  });

  const frt = list.map(t => ticketFirstResponseMins(t));

  const res = list.map(t => ticketResolutionMins(t));

  const scores = list.map(t => t.csat_score).filter((v): v is number => typeof v === 'number' && v > 0);

  return {
    assigned: stats.total,
    resolved: stats.closed,
    open: stats.open,
    pending: stats.inProgress,
    overdue: overdue.length,
    escalated: escalated.length,
    slaCompliance: withSla.length ? (met.length / withSla.length) * 100 : null,
    avgFirstResponse: averageMins(frt),
    avgResolution: averageMins(res),
    csat: avg(scores),
    csatCount: scores.length,
  };
}

function periodBounds(period: Period, now: Date) {
  if (period === 'daily') {
    const s = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return { cur: [s, s + DAY], prev: [s - DAY, s], label: 'Today', prevLabel: 'Yesterday' };
  }
  if (period === 'weekly') {
    const s = startOfWeek(now).getTime();
    return { cur: [s, s + 7 * DAY], prev: [s - 7 * DAY, s], label: 'This week', prevLabel: 'Last week' };
  }
  const s = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const e = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const p = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  return { cur: [s, e], prev: [p, s], label: 'This month', prevLabel: 'Last month' };
}

interface AgentRow extends Metrics {
  id: string;
  name: string;
  reopened: number;
  lastActivity: string | null;
  prevAssigned: number;
  prevResolved: number;
  curAssigned: number;
  curResolved: number;
}

export default function SupportAgentPerformance() {
  const [tickets, setTickets] = useState<ExtTicket[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [activity, setActivity] = useState<AgentActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date(0));
  const [period, setPeriod] = useState<Period>('weekly');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [agentFilter, setAgentFilter] = useState('All');

  const load = useCallback(async () => {
    const [t, a, act] = await Promise.all([
      fetchTickets({}),
      fetchUserProfiles('Customer Support'),
      fetchAgentActivity(2000),
    ]);
    setTickets((t || []) as ExtTicket[]);
    setAgents(((a || []) as AgentProfile[]).map(x => ({ id: x.id, full_name: x.full_name })));
    setActivity(act || []);
    setNow(new Date());
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const flash = () => {
      setLive(true);
      setTimeout(() => setLive(false), 2000);
      load();
    };
    const unsubT = subscribeToTickets(flash);
    const unsubA = subscribeToAgentActivity(flash);
    return () => { unsubT(); unsubA(); };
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
      return true;
    });
  }, [tickets, dateFrom, dateTo]);

  const bounds = useMemo(() => periodBounds(period, now), [period, now]);

  const rows: AgentRow[] = useMemo(() => {
    const ids = new Set<string>();
    agents.forEach(a => ids.add(a.id));
    filtered.forEach(t => { if (t.assigned_to) ids.add(t.assigned_to); });

    const inRange = (iso: string, r: number[]) => {
      const v = new Date(iso).getTime();
      return v >= r[0] && v < r[1];
    };

    return Array.from(ids)
      .filter(id => agentFilter === 'All' || agentFilter === id)
      .map(id => {
        const mine = filtered.filter(t => t.assigned_to === id);
        const name = agents.find(a => a.id === id)?.full_name
          || mine[0]?.assigned_to_profile?.full_name || 'Unknown agent';
        const m = computeMetrics(mine, now);

        const myActivity = activity.filter(r => r.actor_id === id);
        const reopened = myActivity.filter(r =>
          r.from_status && CLOSED.includes(r.from_status) && r.to_status && !CLOSED.includes(r.to_status),
        ).length;
        const lastActivity = myActivity.length ? myActivity[0].created_at : null;

        const allMine = tickets.filter(t => t.assigned_to === id);
        const curAssigned = allMine.filter(t => inRange(t.assigned_at || t.created_at, bounds.cur)).length;
        const prevAssigned = allMine.filter(t => inRange(t.assigned_at || t.created_at, bounds.prev)).length;
        const curResolved = allMine.filter(t => isClosed(t) && inRange(t.resolved_at || t.updated_at, bounds.cur)).length;
        const prevResolved = allMine.filter(t => isClosed(t) && inRange(t.resolved_at || t.updated_at, bounds.prev)).length;

        return { id, name, ...m, reopened, lastActivity, curAssigned, prevAssigned, curResolved, prevResolved };
      })
      .sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name));
  }, [filtered, tickets, agents, activity, agentFilter, now, bounds]);

  const team = useMemo(() => {
    const scoped = agentFilter === 'All' ? filtered.filter(t => !!t.assigned_to) : filtered.filter(t => t.assigned_to === agentFilter);
    return computeMetrics(scoped, now);
  }, [filtered, agentFilter, now]);

  const teamReopened = rows.reduce((s, r) => s + r.reopened, 0);

  const comparison = rows.map(r => ({
    name: r.name.split(' ')[0],
    [bounds.prevLabel]: r.prevResolved,
    [bounds.label]: r.curResolved,
  }));

  const assignedComparison = rows.map(r => ({
    name: r.name.split(' ')[0],
    [bounds.prevLabel]: r.prevAssigned,
    [bounds.label]: r.curAssigned,
  }));

  function handleExport() {
    exportToCSV(
      rows.map(r => ({
        Agent: r.name,
        Assigned: r.assigned,
        Resolved: r.resolved,
        Open: r.open,
        Pending: r.pending,
        Overdue: r.overdue,
        'Avg First Response': formatDuration(r.avgFirstResponse),
        'Avg Resolution Time': formatDuration(r.avgResolution),
        'SLA Compliance %': r.slaCompliance === null ? '' : r.slaCompliance.toFixed(1),
        CSAT: r.csat === null ? '' : r.csat.toFixed(2),
        Escalated: r.escalated,
        Reopened: r.reopened,
        'Last Activity': r.lastActivity ? new Date(r.lastActivity).toISOString() : '',
      })),
      'agent_performance',
    );
  }

  const kpis = [
    { label: 'Tickets Assigned', value: String(team.assigned), icon: 'InboxIcon', tone: 'bg-indigo-50 text-indigo-600' },
    { label: 'Resolved', value: String(team.resolved), icon: 'CheckCircleIcon', tone: 'bg-green-50 text-green-600' },
    { label: 'Overdue', value: String(team.overdue), icon: 'ExclamationTriangleIcon', tone: 'bg-rose-50 text-rose-600' },
    { label: 'SLA Compliance', value: team.slaCompliance === null ? '—' : `${team.slaCompliance.toFixed(1)}%`, icon: 'ShieldCheckIcon', tone: 'bg-emerald-50 text-emerald-600' },
    { label: 'Avg First Response', value: formatDuration(team.avgFirstResponse), icon: 'BoltIcon', tone: 'bg-amber-50 text-amber-600' },
    { label: 'Avg Resolution', value: formatDuration(team.avgResolution), icon: 'ClockIcon', tone: 'bg-purple-50 text-purple-600' },
    { label: 'CSAT', value: team.csat === null ? '—' : `${team.csat.toFixed(2)} / 5`, icon: 'StarIcon', tone: 'bg-yellow-50 text-yellow-600', sub: team.csatCount ? `${team.csatCount} ratings` : 'No ratings yet' },
    { label: 'Escalated / Reopened', value: `${team.escalated} / ${teamReopened}`, icon: 'ArrowUpCircleIcon', tone: 'bg-orange-50 text-orange-600' },
  ];

  const hasFilters = !!dateFrom || !!dateTo || agentFilter !== 'All';

  return (
    <div className="space-y-6 fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Agent Performance</h1>
            {live && (
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                Live
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Live metrics for every support agent, calculated from CRM ticket records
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

      <div className="card border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-semibold text-foreground">Period comparison</h3>
            <p className="text-xs text-muted-foreground">{bounds.label} vs {bounds.prevLabel}, per agent</p>
          </div>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {(['daily', 'weekly', 'monthly'] as Period[]).map(p => (
              <button key={p} onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${period === p ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>
                {p}
              </button>
            ))}
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-10 text-center">No support agents found.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Tickets assigned</p>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={assignedComparison} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey={bounds.prevLabel} fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey={bounds.label} fill="#6366f1" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Tickets resolved</p>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={comparison} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey={bounds.prevLabel} fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey={bounds.label} fill="#22c55e" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      <div className="card border border-border overflow-hidden">
        <div className="p-4 border-b border-border">
          <h3 className="font-semibold text-foreground">Individual agent performance</h3>
          <p className="text-xs text-muted-foreground">
            {dateFrom || dateTo ? `Tickets created ${dateFrom || '…'} to ${dateTo || '…'}` : 'All tickets assigned to each agent'}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {['Agent', 'Assigned', 'Resolved', 'Open', 'Pending', 'Overdue', 'Avg First Response', 'Avg Resolution', 'SLA Compliance', 'CSAT', 'Escalated', 'Reopened', 'Last Activity'].map(h => (
                  <th key={h} className={`px-3 py-2.5 font-semibold whitespace-nowrap ${h === 'Agent' || h === 'Last Activity' ? 'text-left' : 'text-right'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && (
                <tr><td colSpan={13} className="px-3 py-10 text-center text-muted-foreground">Loading agent records…</td></tr>
              )}
              {!loading && rows.length === 0 && (
                <tr><td colSpan={13} className="px-3 py-10 text-center text-muted-foreground">No support agents found.</td></tr>
              )}
              {!loading && rows.map(r => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2.5 font-medium text-foreground whitespace-nowrap">{r.name}</td>
                  <td className="px-3 py-2.5 text-right">{r.assigned}</td>
                  <td className="px-3 py-2.5 text-right text-green-700 font-medium">{r.resolved}</td>
                  <td className="px-3 py-2.5 text-right">{r.open}</td>
                  <td className="px-3 py-2.5 text-right">{r.pending}</td>
                  <td className={`px-3 py-2.5 text-right ${r.overdue > 0 ? 'text-rose-600 font-semibold' : ''}`}>{r.overdue}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">{formatDuration(r.avgFirstResponse)}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">{formatDuration(r.avgResolution)}</td>
                  <td className="px-3 py-2.5 text-right">{r.slaCompliance === null ? '—' : `${r.slaCompliance.toFixed(1)}%`}</td>
                  <td className="px-3 py-2.5 text-right">{r.csat === null ? '—' : r.csat.toFixed(2)}</td>
                  <td className={`px-3 py-2.5 text-right ${r.escalated > 0 ? 'text-orange-600 font-semibold' : ''}`}>{r.escalated}</td>
                  <td className={`px-3 py-2.5 text-right ${r.reopened > 0 ? 'text-orange-600 font-semibold' : ''}`}>{r.reopened}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground" title={r.lastActivity ? new Date(r.lastActivity).toLocaleString('en-GB') : undefined}>
                    {relativeTime(r.lastActivity, now)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
