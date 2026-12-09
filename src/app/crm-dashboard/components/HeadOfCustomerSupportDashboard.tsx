'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { fetchTickets, subscribeToTickets, TicketRow, normalizeTicketStatus, formatHoursFromMinutes, computeTicketTimeMetrics, MetricPeriod } from '@/lib/supabase/crmService';
import { createClient } from '@/lib/supabase/client';

interface MetricCardProps {
  label: string;
  value: string | number;
  icon: string;
  iconBg: string;
  iconColor: string;
  trend?: string;
  trendUp?: boolean;
  trendNeutral?: boolean;
  sub?: string;
}

function MetricCard({ label, value, icon, iconBg, iconColor, trend, trendUp, trendNeutral, sub }: MetricCardProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 flex flex-col gap-3 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</span>
        <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${iconBg}`}>
          <Icon name={icon} className={`w-5 h-5 ${iconColor}`} />
        </span>
      </div>
      <div className="flex items-end gap-2">
        <span className="text-3xl font-bold text-gray-900 leading-none tabular-nums whitespace-nowrap min-w-[3ch]">{value}</span>
        {trend && (
          <span className={`text-xs font-medium mb-0.5 ${trendNeutral ? 'text-gray-500' : trendUp ? 'text-green-600' : 'text-red-500'}`}>
            {trend}
          </span>
        )}
      </div>
      {sub && <p className="text-xs text-gray-400">{sub}</p>}
    </div>
  );
}

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
}

function SectionHeader({ title, subtitle }: SectionHeaderProps) {
  return (
    <div className="mb-4">
      <h2 className="text-base font-bold text-gray-800">{title}</h2>
      {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
    </div>
  );
}

const statusColors: Record<string, string> = {
  Open: 'bg-blue-100 text-blue-700',
  New: 'bg-indigo-100 text-indigo-700',
  Pending: 'bg-amber-100 text-amber-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Resolved: 'bg-green-100 text-green-700',
  Closed: 'bg-gray-100 text-gray-600',
  Escalated: 'bg-red-100 text-red-700',
  Overdue: 'bg-rose-100 text-rose-700',
};

const priorityColors: Record<string, string> = {
  Low: 'bg-gray-100 text-gray-600',
  Medium: 'bg-blue-100 text-blue-700',
  High: 'bg-amber-100 text-amber-700',
  Urgent: 'bg-red-100 text-red-700',
};

export default function HeadOfCustomerSupportDashboard() {
  const [dateStr, setDateStr] = useState('');
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeAgents, setActiveAgents] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [queuePage, setQueuePage] = useState(1);
  const [metricPeriod, setMetricPeriod] = useState<MetricPeriod>('7d');
  const [brandView, setBrandView] = useState<'All' | '1Tech Academy' | 'Qwikkie'>('All');
  const fetchSeqRef = useRef(0);
  const refetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const d = new Date();
    setDateStr(d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    const unsub = crmStore.subscribe(() => setCurrentUser({ ...crmStore.currentUser }));
    return unsub;
  }, []);

  const loadTickets = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    const data = await fetchTickets(brandView === 'All' ? undefined : { brand: brandView });
    // Ignore stale responses so older data never overwrites newer data
    if (seq !== fetchSeqRef.current) return;
    setTickets(data);
    setLoading(false);
  }, [brandView]);

  useEffect(() => { loadTickets(); }, [loadTickets]);

  useEffect(() => {
    // Debounce bursts of realtime events into a single refetch
    const unsub = subscribeToTickets(() => {
      if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
      refetchTimerRef.current = setTimeout(() => { loadTickets(); }, 1500);
    });
    return () => {
      if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
      unsub();
    };
  }, [loadTickets]);

  // Fetch active support agents count — scoped to the selected brand
  useEffect(() => {
    async function fetchAgents() {
      try {
        const supabase = createClient();
        let query = supabase
          .from('user_profiles')
          .select('id')
          .in('role', ['Customer Support', 'Head of Customer Support', 'Customer Support 1Tech Academy', 'Customer Support Qwikkie'])
          .eq('is_active', true);
        if (brandView !== 'All') query = query.eq('brand', brandView);
        const { data, error } = await query;
        if (!error && data) setActiveAgents(data.length);
      } catch {
        setActiveAgents(0);
      }
    }
    fetchAgents();
  }, [brandView]);

  // ─── Computed Metrics ────────────────────────────────────────────────────────
  const now = new Date();

  // Single source of truth: the same predicate drives each tab count AND the list filter
  const isClosedStatus = (t: TicketRow) => normalizeTicketStatus(t.status) === 'Closed';
  const queuePredicates: Record<string, (t: TicketRow) => boolean> = {
    'All': () => true,
    'Open': t => normalizeTicketStatus(t.status) === 'Open',
    'New': t => (now.getTime() - new Date(t.created_at).getTime()) / (1000 * 60 * 60) <= 24,
    'In Progress': t => normalizeTicketStatus(t.status) === 'In Progress',
    'Escalated': t => normalizeTicketStatus(t.status) === 'Escalated',
    'Overdue': t => !!t.sla_deadline && new Date(t.sla_deadline) < now && !isClosedStatus(t),
    'SLA At Risk': t => {
      if (!t.sla_deadline || isClosedStatus(t)) return false;
      const diffMins = (new Date(t.sla_deadline).getTime() - now.getTime()) / (1000 * 60);
      return diffMins >= 0 && diffMins <= 60;
    },
    'Resolved': t => isClosedStatus(t),
  };
  const countFor = (label: string) => tickets.filter(queuePredicates[label]).length;

  const openTickets = countFor('Open');
  const newTickets = countFor('New');
  const pendingTickets = countFor('In Progress');
  const resolvedTickets = countFor('Resolved');
  const escalatedTickets = countFor('Escalated');
  const overdueTickets = countFor('Overdue');
  const slaAtRisk = countFor('SLA At Risk');

  const slaBreached = tickets.filter(t => {
    if (!t.sla_deadline) return false;
    const deadline = new Date(t.sla_deadline);
    return deadline < now && !isClosedStatus(t);
  }).length;

  // Avg Response / Resolution: measured from ticket creation, WAT (UTC+1) windows,
  // first human response and resolved_at only; unresolved/invalid records excluded.
  // Memoized on tickets + period only so the figures stay steady between unrelated re-renders.
  const timeMetrics = useMemo(
    () => computeTicketTimeMetrics(tickets as any[], metricPeriod),
    [tickets, metricPeriod],
  );
  const avgResponseMins = timeMetrics.avgResponseMins;
  const avgResolutionMins = timeMetrics.avgResolutionMins;

  const formatDuration = (mins: number | null) => formatHoursFromMinutes(mins);
  const periodTabs: { key: MetricPeriod; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: '7d', label: '7 Days' },
    { key: '14d', label: '14 Days' },
    { key: '30d', label: '30 Days' },
  ];
  const resolvedWithTime = tickets.filter(t => isClosedStatus(t));

  // CSAT: % of resolved tickets (proxy — real CSAT would come from survey table)
  const totalClosed = resolvedTickets;
  const totalNonEscalated = tickets.filter(t => isClosedStatus(t) && t.status !== 'Escalated').length;
  const csat = totalClosed > 0 ? Math.round((totalNonEscalated / totalClosed) * 100) : 0;

  // FCR: tickets resolved without escalation / total resolved
  const fcrCount = tickets.filter(t => isClosedStatus(t) && !t.transferred_by).length;
  const fcr = totalClosed > 0 ? Math.round((fcrCount / totalClosed) * 100) : 0;

  // Table data
  const displayTickets = tickets.filter(queuePredicates[statusFilter] || queuePredicates['All']);

  const QUEUE_PAGE_SIZE = 10;
  const filteredCount = displayTickets.length;
  const totalQueuePages = Math.min(10, Math.max(1, Math.ceil(filteredCount / QUEUE_PAGE_SIZE)));
  const safeQueuePage = Math.min(queuePage, totalQueuePages);
  const visibleTickets = displayTickets.slice((safeQueuePage - 1) * QUEUE_PAGE_SIZE, safeQueuePage * QUEUE_PAGE_SIZE);
  const cappedTotal = Math.min(filteredCount, 10 * QUEUE_PAGE_SIZE);

  const filterTabs = [
    { label: 'All', count: tickets.length },
    { label: 'Open', count: openTickets },
    { label: 'New', count: newTickets },
    { label: 'In Progress', count: pendingTickets },
    { label: 'Escalated', count: escalatedTickets },
    { label: 'Overdue', count: overdueTickets },
    { label: 'SLA At Risk', count: slaAtRisk },
    { label: 'Resolved', count: resolvedTickets },
  ];

  return (
    <div className="space-y-6 fade-in">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Head of Customer Support</h1>
          <p className="text-sm text-gray-500 mt-0.5">{dateStr}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Brand toggle — filters every metric, chart and table on this dashboard */}
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
            {(['All', '1Tech Academy', 'Qwikkie'] as const).map(b => (
              <button
                key={b}
                onClick={() => { setBrandView(b); setQueuePage(1); setStatusFilter('All'); }}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${brandView === b ? 'bg-slate-800 text-white shadow' : 'text-gray-600 hover:text-gray-900'}`}
              >
                {b === 'All' ? 'All Brands' : b}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-4 py-2.5 shadow-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
            <span className="text-sm font-semibold text-gray-700">{currentUser.name}</span>
            <span className="text-xs text-gray-400 ml-1">— Head of Support</span>
          </div>
        </div>
      </div>

      {/* ── Primary Ticket Metrics ── */}
      <div>
        <SectionHeader title="Ticket Overview" subtitle={brandView === 'All' ? 'Live ticket counts across all statuses (consolidated, no double counting)' : `Live ticket counts — ${brandView} only`} />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <MetricCard label="Open" value={loading ? '—' : openTickets} icon="TicketIcon" iconBg="bg-blue-50" iconColor="text-blue-600" sub="Awaiting action" />
          <MetricCard label="New (24h)" value={loading ? '—' : newTickets} icon="SparklesIcon" iconBg="bg-indigo-50" iconColor="text-indigo-600" sub="Created today" />
          <MetricCard label="In Progress" value={loading ? '—' : pendingTickets} icon="ClockIcon" iconBg="bg-amber-50" iconColor="text-amber-600" sub="Being worked on" />
          <MetricCard label="Resolved" value={loading ? '—' : resolvedTickets} icon="CheckCircleIcon" iconBg="bg-green-50" iconColor="text-green-600" sub="Closed tickets" />
          <MetricCard label="Escalated" value={loading ? '—' : escalatedTickets} icon="ArrowUpCircleIcon" iconBg="bg-red-50" iconColor="text-red-600" sub="Needs attention" />
          <MetricCard label="Overdue" value={loading ? '—' : overdueTickets} icon="ExclamationTriangleIcon" iconBg="bg-rose-50" iconColor="text-rose-600" sub="Past SLA deadline" />
        </div>
      </div>

      {/* ── SLA + Performance Metrics ── */}
      <div>
        <SectionHeader title="SLA & Performance" subtitle="Service level and quality indicators" />
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide mr-1">Response / Resolution period (WAT)</span>
          {periodTabs.map(p => (
            <button
              key={p.key}
              type="button"
              onClick={() => setMetricPeriod(p.key)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${metricPeriod === p.key ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <MetricCard
            label="SLA At Risk"
            value={loading ? '—' : slaAtRisk}
            icon="ShieldExclamationIcon"
            iconBg="bg-orange-50"
            iconColor="text-orange-500"
            sub="≤60 min to breach"
          />
          <MetricCard
            label="SLA Breached"
            value={loading ? '—' : slaBreached}
            icon="XCircleIcon"
            iconBg="bg-red-50"
            iconColor="text-red-600"
            sub="Deadline passed"
          />
          <MetricCard
            label="Avg Response"
            value={loading ? '—' : formatDuration(avgResponseMins)}
            icon="BoltIcon"
            iconBg="bg-sky-50"
            iconColor="text-sky-600"
            sub={`First human response · ${timeMetrics.responseCount} ticket${timeMetrics.responseCount === 1 ? '' : 's'}`}
          />
          <MetricCard
            label="Avg Resolution"
            value={loading ? '—' : formatDuration(avgResolutionMins)}
            icon="ArrowPathIcon"
            iconBg="bg-teal-50"
            iconColor="text-teal-600"
            sub={`Creation to resolved · ${timeMetrics.resolutionCount} ticket${timeMetrics.resolutionCount === 1 ? '' : 's'}`}
          />
          <MetricCard
            label="CSAT"
            value={loading ? '—' : `${csat}%`}
            icon="FaceSmileIcon"
            iconBg="bg-emerald-50"
            iconColor="text-emerald-600"
            trend={csat >= 80 ? '▲ Good' : csat >= 60 ? '~ Fair' : '▼ Low'}
            trendUp={csat >= 80}
            trendNeutral={csat >= 60 && csat < 80}
            sub="Customer satisfaction"
          />
          <MetricCard
            label="FCR"
            value={loading ? '—' : `${fcr}%`}
            icon="CheckBadgeIcon"
            iconBg="bg-violet-50"
            iconColor="text-violet-600"
            trend={fcr >= 70 ? '▲ Good' : '▼ Low'}
            trendUp={fcr >= 70}
            sub="First contact resolution"
          />
        </div>
      </div>

      {/* ── Active Agents + Summary Row ── */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Active Agents card — wider */}
        <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-xl p-5 flex flex-col justify-between shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Active Support Agents</span>
            <span className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center">
              <Icon name="UsersIcon" className="w-5 h-5 text-white" />
            </span>
          </div>
          <div className="mt-4">
            <span className="text-4xl font-bold text-white">{activeAgents}</span>
            <p className="text-xs text-slate-400 mt-1">Currently active in system</p>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            <span className="text-xs text-slate-300">Live count from user profiles</span>
          </div>
        </div>

        {/* Quick summary cards */}
        <div className="lg:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Ticket Health</p>
            <div className="space-y-2">
              {[
                { label: 'Total Tickets', val: tickets.length, color: 'text-gray-800' },
                { label: 'Open Rate', val: tickets.length > 0 ? `${Math.round((openTickets / tickets.length) * 100)}%` : '0%', color: 'text-blue-600' },
                { label: 'Resolution Rate', val: tickets.length > 0 ? `${Math.round((resolvedTickets / tickets.length) * 100)}%` : '0%', color: 'text-green-600' },
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">{item.label}</span>
                  <span className={`text-sm font-bold ${item.color}`}>{item.val}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">SLA Status</p>
            <div className="space-y-2">
              {[
                { label: 'At Risk', val: slaAtRisk, color: 'text-orange-500' },
                { label: 'Breached', val: slaBreached, color: 'text-red-600' },
                { label: 'Overdue', val: overdueTickets, color: 'text-rose-600' },
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">{item.label}</span>
                  <span className={`text-sm font-bold ${item.color}`}>{item.val}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Quality Scores</p>
            <div className="space-y-2">
              {[
                { label: 'CSAT Score', val: `${csat}%`, color: csat >= 80 ? 'text-green-600' : csat >= 60 ? 'text-amber-600' : 'text-red-500' },
                { label: 'FCR Rate', val: `${fcr}%`, color: fcr >= 70 ? 'text-green-600' : 'text-amber-600' },
                { label: 'Escalation Rate', val: tickets.length > 0 ? `${Math.round((escalatedTickets / tickets.length) * 100)}%` : '0%', color: 'text-red-500' },
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">{item.label}</span>
                  <span className={`text-sm font-bold ${item.color}`}>{item.val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Ticket Table ── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 pt-5 pb-3 border-b border-gray-100">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-gray-800">Live Ticket Queue</h3>
              <p className="text-xs text-gray-400 mt-0.5">{brandView === 'All' ? 'Real-time view of all support tickets' : `Real-time view — ${brandView} tickets`}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {filterTabs.map(tab => (
                <button
                  key={tab.label}
                  onClick={() => { setStatusFilter(tab.label); setQueuePage(1); }}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                    statusFilter === tab.label
                      ? 'bg-slate-800 text-white shadow'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {tab.label} <span className="opacity-70">({tab.count})</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-2 border-slate-800 border-t-transparent rounded-full animate-spin" />
            <span className="ml-3 text-sm text-gray-500">Loading tickets…</span>
          </div>
        ) : displayTickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400">
            <Icon name="TicketIcon" className="w-10 h-10 mb-3 opacity-30" />
            <p className="text-sm">No tickets found for this filter</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  <th className="px-4 py-3 text-left font-semibold">Ticket #</th>
                  <th className="px-4 py-3 text-left font-semibold">Subject</th>
                  <th className="px-4 py-3 text-left font-semibold">Customer</th>
                  <th className="px-4 py-3 text-left font-semibold">Priority</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-left font-semibold">Assigned To</th>
                  <th className="px-4 py-3 text-left font-semibold">SLA</th>
                  <th className="px-4 py-3 text-left font-semibold">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {visibleTickets.map(ticket => {
                  const slaDeadline = ticket.sla_deadline ? new Date(ticket.sla_deadline) : null;
                  const isOverdue = slaDeadline && slaDeadline < now && ticket.status !== 'Resolved' && ticket.status !== 'Closed';
                  const minsLeft = slaDeadline ? (slaDeadline.getTime() - now.getTime()) / (1000 * 60) : null;
                  const isAtRisk = minsLeft !== null && minsLeft >= 0 && minsLeft <= 60;

                  return (
                    <tr key={ticket.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-gray-600 font-semibold">{ticket.ticket_number}</td>
                      <td className="px-4 py-3 max-w-[180px]">
                        <span className="text-gray-800 font-medium truncate block">{ticket.subject}</span>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{ticket.contact_name}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${priorityColors[ticket.priority] || 'bg-gray-100 text-gray-600'}`}>
                          {ticket.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColors[ticket.status] || 'bg-gray-100 text-gray-600'}`}>
                          {ticket.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-500 text-xs">
                        {ticket.assigned_to_profile?.full_name || <span className="text-gray-300 italic">Unassigned</span>}
                      </td>
                      <td className="px-4 py-3">
                        {isOverdue ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">Overdue</span>
                        ) : isAtRisk ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-600">At Risk</span>
                        ) : slaDeadline ? (
                          <span className="text-xs text-gray-400">{formatDuration(Math.max(0, minsLeft ?? 0))} left</span>
                        ) : (
                          <span className="text-xs text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-400">
                        {new Date(ticket.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredCount > 0 && (
              <div className="px-5 py-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 bg-gray-50">
                <span className="text-xs text-gray-500">
                  Showing {(safeQueuePage - 1) * QUEUE_PAGE_SIZE + 1}–{Math.min(safeQueuePage * QUEUE_PAGE_SIZE, cappedTotal)} of {filteredCount} tickets
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setQueuePage(Math.max(1, safeQueuePage - 1))}
                    disabled={safeQueuePage === 1}
                    className="px-2.5 py-1 rounded-md text-xs font-semibold border border-gray-200 text-gray-600 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map(p => (
                    <button
                      key={p}
                      onClick={() => setQueuePage(p)}
                      disabled={p > totalQueuePages}
                      className={`w-7 h-7 rounded-md text-xs font-semibold border transition-colors ${
                        p === safeQueuePage
                          ? 'bg-slate-800 text-white border-slate-800' :'border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                  <button
                    onClick={() => setQueuePage(Math.min(totalQueuePages, safeQueuePage + 1))}
                    disabled={safeQueuePage === totalQueuePages}
                    className="px-2.5 py-1 rounded-md text-xs font-semibold border border-gray-200 text-gray-600 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
