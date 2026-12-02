'use client';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import Icon from '@/components/ui/AppIcon';
import {
  fetchAgentActivity,
  subscribeToAgentActivity,
  exportToCSV,
  AgentActivityRow,
  fetchTickets,
  subscribeToTickets,
  computeTicketStats,
  TicketStats,
} from '@/lib/supabase/crmService';

const TYPE_LABELS: Record<string, string> = {
  ticket_created: 'Ticket Created',
  status_change: 'Status Change',
  customer_reply: 'Customer Reply',
  note: 'Internal Note',
  assignment: 'Assignment',
  escalation: 'Escalation',
  transfer: 'Transfer',
  resolution: 'Resolution',
  closure: 'Closure',
};

const TYPE_BADGE: Record<string, string> = {
  ticket_created: 'bg-blue-100 text-blue-700',
  status_change: 'bg-amber-100 text-amber-700',
  customer_reply: 'bg-indigo-100 text-indigo-700',
  note: 'bg-slate-100 text-slate-700',
  assignment: 'bg-cyan-100 text-cyan-700',
  escalation: 'bg-red-100 text-red-700',
  transfer: 'bg-orange-100 text-orange-700',
  resolution: 'bg-emerald-100 text-emerald-700',
  closure: 'bg-zinc-200 text-zinc-700',
};

const SESSION_EVENT_TYPES = ['login', 'logout'];
const PAGE_SIZE = 10;

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function toDateInput(iso: string) {
  const d = new Date(iso);
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function SupportAgentActivityLog() {
  const [rows, setRows] = useState<AgentActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [agent, setAgent] = useState('All');
  const [type, setType] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [ticketStats, setTicketStats] = useState<TicketStats | null>(null);

  const load = useCallback(async () => {
    const data = await fetchAgentActivity(2000, { excludeSessionEvents: true });
    setRows(data.filter(r => !SESSION_EVENT_TYPES.includes(r.activity_type)));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const unsub = subscribeToAgentActivity(() => { load(); });
    return unsub;
  }, [load]);

  const loadTicketStats = useCallback(async () => {
    const t = await fetchTickets({});
    setTicketStats(computeTicketStats(t || []));
  }, []);

  useEffect(() => {
    loadTicketStats();
    const unsub = subscribeToTickets(() => { loadTicketStats(); });
    return unsub;
  }, [loadTicketStats]);

  const agents = useMemo(() => {
    const set = new Set<string>();
    rows.forEach(r => { if (r.actor_name) set.add(r.actor_name); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(r => {
      if (agent !== 'All' && r.actor_name !== agent) return false;
      if (type !== 'All' && r.activity_type !== type) return false;
      const day = toDateInput(r.created_at);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (q) {
        const hay = `${r.actor_name} ${r.description} ${r.ticket_number || ''} ${r.customer_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, agent, type, dateFrom, dateTo, search]);

  useEffect(() => { setPage(1); }, [agent, type, dateFrom, dateTo, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const typeCounts = useMemo(() => {
    return rows.reduce((acc, r) => {
      acc[r.activity_type] = (acc[r.activity_type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }, [rows]);

  const hasFilters = agent !== 'All' || type !== 'All' || !!dateFrom || !!dateTo || !!search;

  function handleExport() {
    exportToCSV(
      filtered.map(r => {
        const dt = formatDateTime(r.created_at);
        return {
          'Agent': r.actor_name,
          'Role': r.actor_role,
          'Date': dt.date,
          'Time': dt.time,
          'Activity Type': TYPE_LABELS[r.activity_type] || r.activity_type,
          'Action': r.description,
          'Ticket ID': r.ticket_number || '',
          'Customer': r.customer_name || '',
          'From Status': r.from_status || '',
          'To Status': r.to_status || '',
        };
      }),
      'support_activity_log'
    );
  }

  return (
    <div className="space-y-6 fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Activity Log</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Real-time record of support team actions, generated automatically from CRM activity
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
            <Icon name="ArrowDownTrayIcon" size={15} />
            Export Log
          </button>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200">
            <span className="w-2 h-2 rounded-full bg-green-500 sla-critical" />
            <span className="text-xs font-medium text-green-700">Live</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {ticketStats && (
          <>
            {[
              { label: 'Total Tickets', value: ticketStats.total },
              { label: 'Open', value: ticketStats.open },
              { label: 'In Progress', value: ticketStats.inProgress },
              { label: 'Escalated', value: ticketStats.escalated },
              { label: 'Closed', value: ticketStats.closed },
              { label: 'Unassigned', value: ticketStats.unassigned },
            ].map(s => (
              <div key={`ts-${s.label}`} className="card border border-indigo-200 bg-indigo-50/50 p-3 text-center">
                <p className="text-lg font-bold text-indigo-700">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="card border border-border overflow-hidden">
        <div className="p-4 border-b border-border space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">{filtered.length} activities</span>
            {hasFilters && (
              <button
                onClick={() => { setAgent('All'); setType('All'); setDateFrom(''); setDateTo(''); setSearch(''); }}
                className="text-xs text-primary font-medium hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Agent
              <select
                value={agent}
                onChange={e => setAgent(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary min-w-[160px]"
              >
                <option value="All">All Agents</option>
                {agents.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Activity Type
              <select
                value={type}
                onChange={e => setType(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary min-w-[160px]"
              >
                <option value="All">All Types</option>
                {Object.entries(TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              From
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              To
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </label>
            <div className="relative">
              <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search ticket ID, customer, action..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-64"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="ml-3 text-sm text-muted-foreground">Loading activity…</span>
          </div>
        ) : pageRows.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-muted-foreground">
            {rows.length === 0
              ? 'No activity recorded yet. Entries appear automatically as agents work on tickets.' :'No activities match the selected filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 text-xs text-muted-foreground uppercase tracking-wide">
                  <th className="px-4 py-3 text-left font-semibold">Agent</th>
                  <th className="px-4 py-3 text-left font-semibold">Date &amp; Time</th>
                  <th className="px-4 py-3 text-left font-semibold">Activity</th>
                  <th className="px-4 py-3 text-left font-semibold">Action Performed</th>
                  <th className="px-4 py-3 text-left font-semibold">Ticket / Customer</th>
                  <th className="px-4 py-3 text-left font-semibold">Status Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageRows.map(r => {
                  const dt = formatDateTime(r.created_at);
                  return (
                    <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{r.actor_name || '—'}</p>
                        <p className="text-xs text-muted-foreground">{r.actor_role}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-foreground">{dt.date}</p>
                        <p className="text-xs text-muted-foreground">{dt.time}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge ${TYPE_BADGE[r.activity_type] || 'bg-gray-100 text-gray-600'}`}>
                          {TYPE_LABELS[r.activity_type] || r.activity_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-foreground max-w-[320px]">
                        <p className="leading-snug">{r.description}</p>
                        {typeof r.details?.excerpt === 'string' && r.details.excerpt && (
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">“{r.details.excerpt}”</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {r.ticket_number ? (
                          <>
                            <p className="font-mono text-xs font-semibold text-foreground">{r.ticket_number}</p>
                            <p className="text-xs text-muted-foreground">{r.customer_name || ''}</p>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {r.from_status || r.to_status ? `${r.from_status || '—'} → ${r.to_status || '—'}` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-border flex flex-wrap items-center justify-between gap-2 bg-muted/20">
            <span className="text-xs text-muted-foreground">
              Page {currentPage} of {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1}
                className="px-2.5 py-1 text-xs rounded-md border border-border disabled:opacity-40"
              >
                Prev
              </button>
              {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map(p => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-7 h-7 text-xs rounded-md border ${p === currentPage ? 'bg-primary text-white border-primary' : 'border-border text-foreground hover:bg-muted'}`}
                >
                  {p}
                </button>
              ))}
              <button
                onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage === totalPages}
                className="px-2.5 py-1 text-xs rounded-md border border-border disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
