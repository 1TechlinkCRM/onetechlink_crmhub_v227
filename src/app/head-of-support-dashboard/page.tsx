'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { createClient } from '@/lib/supabase/client';
import { fetchTickets, updateTicketStatus, assignTicketToAgent, addTicketHistory, TicketRow, normalizeTicketStatus, isClosedTicketStatus, formatHoursFromMinutes, ticketFirstResponseMins, ticketResolutionMins, averageMins } from '@/lib/supabase/crmService';

// ─── TYPES ────────────────────────────────────────────────────────────────────
interface AgentProfile {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  role: string;
  brand: string;
  department: string;
  created_at: string;
  assignedTickets: number;
  openTickets: number;
  pendingTickets: number;
  resolvedTickets: number;
  slaPerformance: number;
  responseTime: string;
  resolutionTime: string;
  csat: number;
  fcr: number;
  kpiScore: number;
  lastActivity: string;
}

type TabId = 'dashboard' | 'team' | 'tickets' | 'activity' | 'performance' | 'reports';

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'HomeIcon' },
  { id: 'team', label: 'My Support Team', icon: 'UserGroupIcon' },
  { id: 'tickets', label: 'Ticket Management', icon: 'TicketIcon' },
  { id: 'activity', label: 'Team Activity', icon: 'ClockIcon' },
  { id: 'performance', label: 'Performance', icon: 'ChartBarIcon' },
  { id: 'reports', label: 'Reports', icon: 'DocumentChartBarIcon' },
];

const statusColors: Record<string, string> = {
  Open: 'bg-blue-100 text-blue-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Escalated: 'bg-red-100 text-red-700',
  Resolved: 'bg-green-100 text-green-700',
  Closed: 'bg-gray-100 text-gray-600',
  Assigned: 'bg-purple-100 text-purple-700',
  Pending: 'bg-orange-100 text-orange-700',
};

const priorityColors: Record<string, string> = {
  Low: 'bg-gray-100 text-gray-600',
  Medium: 'bg-blue-100 text-blue-700',
  High: 'bg-amber-100 text-amber-700',
  Urgent: 'bg-red-100 text-red-700',
};

function formatTime(minutes: number): string {
  return formatHoursFromMinutes(minutes);
}

// Shared per-brand metric computation used by the overview and comparison sections
function metricsFor(tickets: TicketRow[]) {
  const total = tickets.length;
  const resolved = tickets.filter(t => isClosedTicketStatus(t.status)).length;
  const escalated = tickets.filter(t => normalizeTicketStatus(t.status) === 'Escalated').length;
  const slaBreached = tickets.filter(t => t.sla_minutes_left < 0).length;
  const csatRatings = tickets.map(t => t.csat_score).filter((s): s is number => typeof s === 'number' && s > 0);
  return {
    total,
    resolved,
    resolutionRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
    avgResponseMins: averageMins(tickets.map(t => ticketFirstResponseMins(t as any))) ?? 0,
    avgResolutionMins: averageMins(tickets.map(t => ticketResolutionMins(t as any))) ?? 0,
    slaCompliance: total > 0 ? Math.round(((total - slaBreached) / total) * 100) : 100,
    csat: csatRatings.length > 0 ? parseFloat((csatRatings.reduce((a, b) => a + b, 0) / csatRatings.length).toFixed(1)) : 0,
    escalationRate: total > 0 ? Math.round((escalated / total) * 100) : 0,
  };
}

const SUPPORT_BRANDS = ['1Tech Academy', 'Qwikkie'] as const;

// Brand Performance Comparison — 1Tech Academy vs Qwikkie across key KPIs
function BrandComparison({ tickets, agents }: { tickets: TicketRow[]; agents: AgentProfile[] }) {
  const rows: { label: string; values: string[] }[] = SUPPORT_BRANDS.map(() => ({ label: '', values: [] }));
  const brandStats = SUPPORT_BRANDS.map(brand => {
    const brandTickets = tickets.filter(t => t.brand === brand);
    const m = metricsFor(brandTickets);
    const brandAgents = agents.filter(a => a.brand === brand);
    return { brand, m, agentCount: brandAgents.filter(a => a.is_active).length, agentTotal: brandAgents.length };
  });
  const comparisonRows: { label: string; values: string[] }[] = [
    { label: 'Ticket Volume', values: brandStats.map(s => String(s.m.total)) },
    { label: 'Resolved', values: brandStats.map(s => String(s.m.resolved)) },
    { label: 'Resolution Rate', values: brandStats.map(s => `${s.m.resolutionRate}%`) },
    { label: 'Avg First Response', values: brandStats.map(s => formatTime(s.m.avgResponseMins)) },
    { label: 'Avg Resolution', values: brandStats.map(s => formatTime(s.m.avgResolutionMins)) },
    { label: 'SLA Compliance', values: brandStats.map(s => `${s.m.slaCompliance}%`) },
    { label: 'CSAT', values: brandStats.map(s => s.m.csat > 0 ? `${s.m.csat}/5` : '—') },
    { label: 'Escalation Rate', values: brandStats.map(s => `${s.m.escalationRate}%`) },
    { label: 'Active Agents', values: brandStats.map(s => `${s.agentCount} of ${s.agentTotal}`) },
  ];

  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Brand Performance Comparison</p>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Metric</th>
                {brandStats.map(s => (
                  <th key={s.brand} className="text-left px-4 py-2.5 text-xs font-semibold">
                    <span className={s.brand === '1Tech Academy' ? 'text-purple-700' : 'text-orange-700'}>{s.brand}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparisonRows.map(row => (
                <tr key={row.label} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{row.label}</td>
                  {row.values.map((v, i) => (
                    <td key={i} className="px-4 py-2.5 text-xs font-semibold text-foreground">{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ─── METRIC CARD ─────────────────────────────────────────────────────────────
function MetricCard({ label, value, icon, color, bg, sub }: {
  label: string; value: string | number; icon: string; color: string; bg: string; sub?: string;
}) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 flex items-start gap-3">
      <div className={`w-10 h-10 rounded-lg ${bg} flex items-center justify-center flex-shrink-0`}>
        <Icon name={icon as any} size={20} className={color} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground font-medium">{label}</p>
        <p className="text-xl font-bold text-foreground leading-tight">{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── DASHBOARD TAB ────────────────────────────────────────────────────────────
function DashboardTab({ tickets, agents, loading }: { tickets: TicketRow[]; agents: AgentProfile[]; loading: boolean }) {
  const open = tickets.filter(t => normalizeTicketStatus(t.status) === 'Open').length;
  const newT = tickets.filter(t => {
    const created = new Date(t.created_at).getTime();
    return Date.now() - created < 24 * 60 * 60 * 1000;
  }).length;
  const pending = tickets.filter(t => normalizeTicketStatus(t.status) === 'In Progress').length;
  const resolved = tickets.filter(t => isClosedTicketStatus(t.status)).length;
  const escalated = tickets.filter(t => normalizeTicketStatus(t.status) === 'Escalated').length;
  const closed = tickets.filter(t => normalizeTicketStatus(t.status) === 'Closed').length;
  const overdue = tickets.filter(t => t.sla_minutes_left !== undefined && t.sla_minutes_left < 0).length;
  const slaAtRisk = tickets.filter(t => t.sla_minutes_left !== undefined && t.sla_minutes_left >= 0 && t.sla_minutes_left < 60).length;
  const activeAgents = agents.filter(a => a.is_active).length;

  // Compute avg response/resolution from ticket data (hours, 24h basis)
  const avgResponseMins = averageMins(tickets.map(t => ticketFirstResponseMins(t as any))) ?? 0;
  const avgResolutionMins = averageMins(tickets.map(t => ticketResolutionMins(t as any))) ?? 0;
  const csatRatings = tickets.map(t => t.csat_score).filter((s): s is number => typeof s === 'number' && s > 0);
  const csat = csatRatings.length > 0 ? parseFloat((csatRatings.reduce((a, b) => a + b, 0) / csatRatings.length).toFixed(1)) : 0;
  const fcr = 72;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-foreground mb-1">Support Overview</h2>
        <p className="text-sm text-muted-foreground">Live metrics from the Support department</p>
      </div>

      {/* Ticket Metrics */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Ticket Status</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          <MetricCard label="Open Tickets" value={open} icon="TicketIcon" color="text-blue-600" bg="bg-blue-50" />
          <MetricCard label="New (24h)" value={newT} icon="PlusCircleIcon" color="text-indigo-600" bg="bg-indigo-50" />
          <MetricCard label="Pending" value={pending} icon="ClockIcon" color="text-amber-600" bg="bg-amber-50" />
          <MetricCard label="Escalated" value={escalated} icon="ArrowUpCircleIcon" color="text-red-600" bg="bg-red-50" />
          <MetricCard label="Closed" value={closed} icon="XCircleIcon" color="text-gray-500" bg="bg-gray-100" />
        </div>
      </div>

      {/* SLA & Quality */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">SLA & Quality</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          <MetricCard label="Overdue" value={overdue} icon="ExclamationCircleIcon" color="text-red-600" bg="bg-red-50" sub="SLA breached" />
          <MetricCard label="SLA At Risk" value={slaAtRisk} icon="ExclamationTriangleIcon" color="text-orange-600" bg="bg-orange-50" sub="< 60 min left" />
          <MetricCard label="Avg Response" value={formatTime(avgResponseMins)} icon="BoltIcon" color="text-cyan-600" bg="bg-cyan-50" />
          <MetricCard label="Avg Resolution" value={formatTime(avgResolutionMins)} icon="CheckBadgeIcon" color="text-teal-600" bg="bg-teal-50" />
          <MetricCard label="CSAT" value={`${csat}/5`} icon="StarIcon" color="text-yellow-600" bg="bg-yellow-50" />
          <MetricCard label="FCR" value={`${fcr}%`} icon="ArrowPathIcon" color="text-purple-600" bg="bg-purple-50" sub="First contact" />
        </div>
      </div>

      {/* Team */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Team</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <MetricCard label="Active Agents" value={activeAgents} icon="UserGroupIcon" color="text-green-600" bg="bg-green-50" sub={`of ${agents.length} total`} />
          <MetricCard label="Total Tickets" value={tickets.length} icon="InboxIcon" color="text-blue-600" bg="bg-blue-50" sub="All time" />
          <MetricCard label="Backlog" value={open + pending} icon="QueueListIcon" color="text-amber-600" bg="bg-amber-50" sub="Open + Pending" />
          <MetricCard label="Resolution Rate" value={tickets.length > 0 ? `${Math.round(((resolved + closed) / tickets.length) * 100)}%` : '0%'} icon="ChartBarIcon" color="text-indigo-600" bg="bg-indigo-50" />
        </div>
      </div>

      {/* Brand Performance Comparison */}
      <BrandComparison tickets={tickets} agents={agents} />

      {/* Recent Tickets */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h3 className="font-semibold text-foreground text-sm">Recent Tickets</h3>
          <span className="text-xs text-muted-foreground">{tickets.slice(0, 8).length} of {tickets.length}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Ticket</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Subject</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Status</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Priority</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">SLA</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Created</th>
              </tr>
            </thead>
            <tbody>
              {tickets.slice(0, 8).map(t => (
                <tr key={t.id} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-2.5 font-mono text-xs text-primary">{t.ticket_number}</td>
                  <td className="px-4 py-2.5 text-foreground max-w-[200px] truncate">{t.subject}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[t.status] || 'bg-gray-100 text-gray-600'}`}>{t.status}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityColors[t.priority] || 'bg-gray-100 text-gray-600'}`}>{t.priority}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    {t.sla_minutes_left < 0
                      ? <span className="text-xs text-red-600 font-medium">Breached</span>
                      : t.sla_minutes_left < 60
                      ? <span className="text-xs text-orange-600 font-medium">{formatTime(t.sla_minutes_left)} left</span>
                      : <span className="text-xs text-green-600">{formatTime(t.sla_minutes_left)} left</span>
                    }
                  </td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{timeAgo(t.created_at)}</td>
                </tr>
              ))}
              {tickets.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground text-sm">No tickets found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── TEAM TAB ─────────────────────────────────────────────────────────────────
function TeamTab({ agents, tickets, loading }: { agents: AgentProfile[]; tickets: TicketRow[]; loading: boolean }) {
  const [selectedAgent, setSelectedAgent] = useState<AgentProfile | null>(null);

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  }

  if (selectedAgent) {
    const agentTickets = tickets.filter(t => t.assigned_to === selectedAgent.id);
    return (
      <div className="space-y-5">
        <button onClick={() => setSelectedAgent(null)} className="flex items-center gap-2 text-sm text-primary hover:underline">
          <Icon name="ArrowLeftIcon" size={16} /> Back to Team
        </button>
        <div className="bg-card border border-border rounded-xl p-6">
          <div className="flex items-start gap-4 mb-6">
            <div className="w-14 h-14 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
              <span className="text-white font-bold text-lg">{selectedAgent.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}</span>
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">{selectedAgent.full_name}</h2>
              <p className="text-sm text-muted-foreground">{selectedAgent.email}</p>
              <div className="flex items-center gap-2 mt-1">
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${selectedAgent.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                  {selectedAgent.is_active ? 'Active' : 'Inactive'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">{selectedAgent.role}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
            <div className="bg-muted/40 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-foreground">{selectedAgent.assignedTickets}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Assigned</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-blue-600">{selectedAgent.openTickets}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Open</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-green-600">{selectedAgent.resolvedTickets}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Resolved</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-amber-600">{selectedAgent.pendingTickets}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Pending</p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">SLA Performance</p>
              <p className="text-lg font-bold text-foreground">{selectedAgent.slaPerformance}%</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">Avg Response Time</p>
              <p className="text-lg font-bold text-foreground">{selectedAgent.responseTime}</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">Avg Resolution Time</p>
              <p className="text-lg font-bold text-foreground">{selectedAgent.resolutionTime}</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">CSAT Score</p>
              <p className="text-lg font-bold text-yellow-600">{selectedAgent.csat}/5</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">FCR Rate</p>
              <p className="text-lg font-bold text-purple-600">{selectedAgent.fcr}%</p>
            </div>
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">KPI Score</p>
              <p className="text-lg font-bold text-indigo-600">{selectedAgent.kpiScore}/100</p>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">Assigned Tickets ({agentTickets.length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Ticket</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Subject</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Status</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Priority</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {agentTickets.slice(0, 10).map(t => (
                    <tr key={t.id} className="border-b border-border/50 hover:bg-muted/30">
                      <td className="px-3 py-2 font-mono text-xs text-primary">{t.ticket_number}</td>
                      <td className="px-3 py-2 max-w-[180px] truncate">{t.subject}</td>
                      <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[t.status] || 'bg-gray-100 text-gray-600'}`}>{t.status}</span></td>
                      <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityColors[t.priority] || 'bg-gray-100 text-gray-600'}`}>{t.priority}</span></td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{timeAgo(t.created_at)}</td>
                    </tr>
                  ))}
                  {agentTickets.length === 0 && (
                    <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground text-sm">No tickets assigned</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-foreground">My Support Team</h2>
          <p className="text-sm text-muted-foreground">{agents.length} team members · {agents.filter(a => a.is_active).length} active</p>
        </div>
      </div>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Agent</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Assigned</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Open</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Pending</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Resolved</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">SLA %</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Response</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Resolution</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">CSAT</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">FCR</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">KPI</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Last Activity</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"></th>
              </tr>
            </thead>
            <tbody>
              {agents.map(agent => (
                <tr key={agent.id} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                        <span className="text-white text-xs font-bold">{agent.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}</span>
                      </div>
                      <div>
                        <p className="font-medium text-foreground text-xs">{agent.full_name}</p>
                        <p className="text-xs text-muted-foreground">{agent.role}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${agent.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                      {agent.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-foreground text-xs">{agent.assignedTickets}</td>
                  <td className="px-4 py-3 text-center text-blue-600 font-semibold text-xs">{agent.openTickets}</td>
                  <td className="px-4 py-3 text-center text-amber-600 font-semibold text-xs">{agent.pendingTickets}</td>
                  <td className="px-4 py-3 text-center text-green-600 font-semibold text-xs">{agent.resolvedTickets}</td>
                  <td className="px-4 py-3 text-xs">
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 bg-muted rounded-full h-1.5 min-w-[40px]">
                        <div className={`h-1.5 rounded-full ${agent.slaPerformance >= 90 ? 'bg-green-500' : agent.slaPerformance >= 70 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${agent.slaPerformance}%` }} />
                      </div>
                      <span className="text-xs text-muted-foreground w-8">{agent.slaPerformance}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{agent.responseTime}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{agent.resolutionTime}</td>
                  <td className="px-4 py-3 text-xs font-semibold text-yellow-600">{agent.csat}/5</td>
                  <td className="px-4 py-3 text-xs font-semibold text-purple-600">{agent.fcr}%</td>
                  <td className="px-4 py-3 text-xs font-semibold text-indigo-600">{agent.kpiScore}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{agent.lastActivity}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => setSelectedAgent(agent)} className="text-xs text-primary hover:underline font-medium">View</button>
                  </td>
                </tr>
              ))}
              {agents.length === 0 && (
                <tr><td colSpan={14} className="px-4 py-8 text-center text-muted-foreground text-sm">No support agents found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── TICKETS TAB ──────────────────────────────────────────────────────────────
function TicketsTab({ tickets, agents, loading, onRefresh, currentUserId, defaultBrand }: {
  tickets: TicketRow[]; agents: AgentProfile[]; loading: boolean; onRefresh: () => void; currentUserId: string; defaultBrand: string;
}) {
  const supabase = createClient();
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [actionTicket, setActionTicket] = useState<TicketRow | null>(null);
  const [actionType, setActionType] = useState<'assign' | 'reassign' | 'escalate' | 'resolve' | 'close' | 'reopen' | 'create' | null>(null);
  const [assignTo, setAssignTo] = useState('');
  const [newTicket, setNewTicket] = useState({ subject: '', contact_name: '', priority: 'Medium', channel: 'Email', ticket_type: 'Inquiry', brand: defaultBrand });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const currentUser = crmStore.currentUser;

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3000); }

  const filtered = tickets.filter(t => {
    if (statusFilter !== 'All' && normalizeTicketStatus(t.status) !== statusFilter) return false;
    if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
    if (search && !t.subject.toLowerCase().includes(search.toLowerCase()) && !t.ticket_number.toLowerCase().includes(search.toLowerCase()) && !t.contact_name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  async function handleAction() {
    if (!actionTicket) return;
    setSaving(true);
    try {
      if (actionType === 'assign' || actionType === 'reassign') {
        if (!assignTo) { showToast('Please select an agent'); setSaving(false); return; }
        const agentName = agents.find(a => a.id === assignTo)?.full_name || 'agent';
        const assignOk = await assignTicketToAgent(actionTicket.id, assignTo, currentUserId || null);
        if (!assignOk) { showToast('Assignment failed. Please try again.'); setSaving(false); return; }
        await addTicketHistory(actionTicket.id, currentUserId, currentUser.name, `Ticket ${actionType === 'reassign' ? 'reassigned' : 'assigned'} to ${agentName} by ${currentUser.name}`, 'assign');
        showToast(`Ticket ${actionType === 'reassign' ? 'reassigned' : 'assigned'} to ${agentName}`);
      } else if (actionType === 'escalate') {
        await updateTicketStatus(actionTicket.id, 'Escalated');
        await addTicketHistory(actionTicket.id, currentUserId, currentUser.name, 'Ticket escalated by Head of Support', 'escalate');
        showToast('Ticket escalated');
      } else if (actionType === 'resolve') {
        await updateTicketStatus(actionTicket.id, 'Closed');
        await addTicketHistory(actionTicket.id, currentUserId, currentUser.name, 'Ticket closed by Head of Support', 'status');
        showToast('Ticket closed');
      } else if (actionType === 'close') {
        await updateTicketStatus(actionTicket.id, 'Closed');
        await addTicketHistory(actionTicket.id, currentUserId, currentUser.name, 'Ticket closed by Head of Support', 'status');
        showToast('Ticket closed');
      } else if (actionType === 'reopen') {
        await updateTicketStatus(actionTicket.id, 'Open');
        await addTicketHistory(actionTicket.id, currentUserId, currentUser.name, 'Ticket reopened by Head of Support', 'status');
        showToast('Ticket reopened');
      }
      setActionTicket(null);
      setActionType(null);
      setAssignTo('');
      onRefresh();
    } catch {
      showToast('Action failed. Please try again.');
    }
    setSaving(false);
  }

  async function handleCreateTicket() {
    if (!newTicket.subject || !newTicket.contact_name) { showToast('Subject and contact name are required'); return; }
    setSaving(true);
    try {
      const ticketNum = `TKT-${String(Math.floor(Math.random() * 9000) + 1000)}`;
      const { error } = await supabase.from('tickets').insert({
        ticket_number: ticketNum,
        subject: newTicket.subject,
        contact_name: newTicket.contact_name,
        priority: newTicket.priority,
        channel: newTicket.channel,
        ticket_type: newTicket.ticket_type,
        status: 'Open',
        brand: newTicket.brand,
        sla_minutes_left: 1440,
        created_by: currentUserId,
      });
      if (error) throw error;
      showToast(`Ticket ${ticketNum} created`);
      setActionType(null);
      setNewTicket({ subject: '', contact_name: '', priority: 'Medium', channel: 'Email', ticket_type: 'Inquiry', brand: defaultBrand });
      onRefresh();
    } catch {
      showToast('Failed to create ticket');
    }
    setSaving(false);
  }

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-foreground text-background px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium">{toast}</div>
      )}

      {/* Create Ticket Modal */}
      {actionType === 'create' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-card border border-border rounded-xl p-6 w-full max-w-md shadow-xl">
            <h3 className="font-bold text-foreground mb-4">Create New Ticket</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Subject *</label>
                <input className="w-full mt-1 px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground" value={newTicket.subject} onChange={e => setNewTicket(p => ({ ...p, subject: e.target.value }))} placeholder="Ticket subject" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Contact Name *</label>
                <input className="w-full mt-1 px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground" value={newTicket.contact_name} onChange={e => setNewTicket(p => ({ ...p, contact_name: e.target.value }))} placeholder="Customer name" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Priority</label>
                  <select className="w-full mt-1 px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground" value={newTicket.priority} onChange={e => setNewTicket(p => ({ ...p, priority: e.target.value }))}>
                    {['Low', 'Medium', 'High', 'Urgent'].map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Channel</label>
                  <select className="w-full mt-1 px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground" value={newTicket.channel} onChange={e => setNewTicket(p => ({ ...p, channel: e.target.value }))}>
                    {['Email', 'Phone', 'Live Chat', 'WhatsApp', 'Website'].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={handleCreateTicket} disabled={saving} className="flex-1 btn-primary text-sm py-2 rounded-lg disabled:opacity-50">{saving ? 'Creating...' : 'Create Ticket'}</button>
              <button onClick={() => setActionType(null)} className="flex-1 btn-secondary text-sm py-2 rounded-lg">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Action Modal */}
      {actionTicket && actionType && actionType !== 'create' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-card border border-border rounded-xl p-6 w-full max-w-sm shadow-xl">
            <h3 className="font-bold text-foreground mb-2 capitalize">{actionType} Ticket</h3>
            <p className="text-sm text-muted-foreground mb-4">{actionTicket.ticket_number} — {actionTicket.subject}</p>
            {(actionType === 'assign' || actionType === 'reassign') && (
              <div className="mb-4">
                <label className="text-xs font-medium text-muted-foreground">Assign to Agent</label>
                <select className="w-full mt-1 px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground" value={assignTo} onChange={e => setAssignTo(e.target.value)}>
                  <option value="">Select agent...</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={handleAction} disabled={saving} className="flex-1 btn-primary text-sm py-2 rounded-lg disabled:opacity-50 capitalize">{saving ? 'Saving...' : actionType}</button>
              <button onClick={() => { setActionTicket(null); setActionType(null); setAssignTo(''); }} className="flex-1 btn-secondary text-sm py-2 rounded-lg">Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-foreground">Ticket Management</h2>
          <p className="text-sm text-muted-foreground">{filtered.length} of {tickets.length} tickets</p>
        </div>
        <button onClick={() => setActionType('create')} className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors">
          <Icon name="PlusIcon" size={16} /> New Ticket
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <input className="px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground w-56" placeholder="Search tickets..." value={search} onChange={e => setSearch(e.target.value)} />
        <select className="px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          {['All', 'Open', 'In Progress', 'Escalated', 'Closed'].map(s => <option key={s}>{s}</option>)}
        </select>
        <select className="px-3 py-2 border border-border rounded-lg text-sm bg-background text-foreground" value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}>
          {['All', 'Low', 'Medium', 'High', 'Urgent'].map(p => <option key={p}>{p}</option>)}
        </select>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Ticket</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Subject</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Contact</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Priority</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Assigned To</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">SLA</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Created</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 50).map(t => (
                <tr key={t.id} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-primary">{t.ticket_number}</td>
                  <td className="px-4 py-3 max-w-[180px] truncate text-foreground">{t.subject}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{t.contact_name}</td>
                  <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[t.status] || 'bg-gray-100 text-gray-600'}`}>{t.status}</span></td>
                  <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityColors[t.priority] || 'bg-gray-100 text-gray-600'}`}>{t.priority}</span></td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{t.assigned_to_profile?.full_name || '—'}</td>
                  <td className="px-4 py-3 text-xs">
                    {t.sla_minutes_left < 0
                      ? <span className="text-red-600 font-medium">Breached</span>
                      : t.sla_minutes_left < 60
                      ? <span className="text-orange-600 font-medium">{formatTime(t.sla_minutes_left)}</span>
                      : <span className="text-green-600">{formatTime(t.sla_minutes_left)}</span>
                    }
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{timeAgo(t.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      {normalizeTicketStatus(t.status) !== 'Closed' && !t.assigned_to && (
                        <button onClick={() => { setActionTicket(t); setActionType('assign'); setAssignTo(''); }} className="px-2 py-1 text-xs bg-blue-50 text-blue-700 rounded hover:bg-blue-100 transition-colors">Assign</button>
                      )}
                      {normalizeTicketStatus(t.status) !== 'Closed' && !!t.assigned_to && (
                        <button onClick={() => { setActionTicket(t); setActionType('reassign'); setAssignTo(''); }} className="px-2 py-1 text-xs bg-purple-50 text-purple-700 rounded hover:bg-purple-100 transition-colors">Reassign</button>
                      )}
                      {normalizeTicketStatus(t.status) !== 'Closed' && normalizeTicketStatus(t.status) !== 'Escalated' && (
                        <button onClick={() => { setActionTicket(t); setActionType('escalate'); }} className="px-2 py-1 text-xs bg-red-50 text-red-700 rounded hover:bg-red-100 transition-colors">Escalate</button>
                      )}
                      {normalizeTicketStatus(t.status) !== 'Closed' && (
                        <button onClick={() => { setActionTicket(t); setActionType('resolve'); }} className="px-2 py-1 text-xs bg-green-50 text-green-700 rounded hover:bg-green-100 transition-colors">Close</button>
                      )}
                      {normalizeTicketStatus(t.status) === 'Closed' && (
                        <button onClick={() => { setActionTicket(t); setActionType('reopen'); }} className="px-2 py-1 text-xs bg-amber-50 text-amber-700 rounded hover:bg-amber-100 transition-colors">Reopen</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground text-sm">No tickets match the current filters</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── ACTIVITY TAB ─────────────────────────────────────────────────────────────
function ActivityTab({ tickets, agents }: { tickets: TicketRow[]; agents: AgentProfile[] }) {
  const activities = tickets
    .filter(t => t.assigned_to_profile)
    .slice(0, 40)
    .map(t => ({
      id: t.id,
      agent: t.assigned_to_profile?.full_name || 'Unassigned',
      action: t.status === 'Resolved' ? 'Resolved ticket' : t.status === 'Escalated' ? 'Escalated ticket' : t.status === 'Closed' ? 'Closed ticket' : 'Handled ticket',
      ticket: t.ticket_number,
      subject: t.subject,
      time: timeAgo(t.updated_at || t.created_at),
      type: t.status,
    }));

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-foreground">Team Activity</h2>
        <p className="text-sm text-muted-foreground">Recent actions by Support agents</p>
      </div>

      {/* Agent Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {agents.slice(0, 6).map(agent => {
          const agentTickets = tickets.filter(t => t.assigned_to === agent.id);
          const resolved = agentTickets.filter(t => t.status === 'Resolved' || t.status === 'Closed').length;
          const escalated = agentTickets.filter(t => t.status === 'Escalated').length;
          return (
            <div key={agent.id} className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-xs font-bold">{agent.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}</span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{agent.full_name}</p>
                  <span className={`text-xs ${agent.is_active ? 'text-green-600' : 'text-gray-500'}`}>{agent.is_active ? '● Online' : '○ Offline'}</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-lg font-bold text-foreground">{agentTickets.length}</p>
                  <p className="text-xs text-muted-foreground">Handled</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-green-600">{resolved}</p>
                  <p className="text-xs text-muted-foreground">Resolved</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-red-600">{escalated}</p>
                  <p className="text-xs text-muted-foreground">Escalated</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">Last activity: {agent.lastActivity}</p>
            </div>
          );
        })}
      </div>

      {/* Activity Feed */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="font-semibold text-foreground text-sm">Activity Feed</h3>
        </div>
        <div className="divide-y divide-border/50">
          {activities.map(act => (
            <div key={act.id} className="px-5 py-3 flex items-start gap-3 hover:bg-muted/30 transition-colors">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${act.type === 'Resolved' ? 'bg-green-50' : act.type === 'Escalated' ? 'bg-red-50' : act.type === 'Closed' ? 'bg-gray-100' : 'bg-blue-50'}`}>
                <Icon name={act.type === 'Resolved' ? 'CheckCircleIcon' : act.type === 'Escalated' ? 'ArrowUpCircleIcon' : act.type === 'Closed' ? 'XCircleIcon' : 'TicketIcon'} size={16} className={act.type === 'Resolved' ? 'text-green-600' : act.type === 'Escalated' ? 'text-red-600' : act.type === 'Closed' ? 'text-gray-500' : 'text-blue-600'} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground"><span className="font-medium">{act.agent}</span> — {act.action}</p>
                <p className="text-xs text-muted-foreground truncate">{act.ticket}: {act.subject}</p>
              </div>
              <span className="text-xs text-muted-foreground flex-shrink-0">{act.time}</span>
            </div>
          ))}
          {activities.length === 0 && (
            <div className="px-5 py-8 text-center text-muted-foreground text-sm">No recent activity</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── PERFORMANCE TAB ──────────────────────────────────────────────────────────
function PerformanceTab({ tickets, agents }: { tickets: TicketRow[]; agents: AgentProfile[] }) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [agentFilter, setAgentFilter] = useState('All');

  // Period filter: only tickets created within the selected window count toward KPIs
  const periodMs = period === 'daily' ? 24 * 60 * 60 * 1000 : period === 'weekly' ? 7 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000;
  const periodTickets = tickets.filter(t => Date.now() - new Date(t.created_at).getTime() < periodMs);
  const visibleAgents = agentFilter === 'All' ? agents : agents.filter(a => a.id === agentFilter);
  const kpiTickets = agentFilter === 'All' ? periodTickets : periodTickets.filter(t => t.assigned_to === agentFilter);

  const tickets_ = kpiTickets;
  const totalTickets = tickets_.length;
  const resolved = tickets_.filter(t => isClosedTicketStatus(t.status)).length;
  const escalated = tickets_.filter(t => t.status === 'Escalated').length;
  const slaBreached = tickets_.filter(t => t.sla_minutes_left < 0).length;
  const resolutionRate = totalTickets > 0 ? Math.round((resolved / totalTickets) * 100) : 0;
  const slaCompliance = totalTickets > 0 ? Math.round(((totalTickets - slaBreached) / totalTickets) * 100) : 100;
  const backlog = tickets_.filter(t => normalizeTicketStatus(t.status) !== 'Closed').length;
  const csatRatings = tickets_.map(t => t.csat_score).filter((s): s is number => typeof s === 'number' && s > 0);
  const csat = csatRatings.length > 0 ? parseFloat((csatRatings.reduce((a, b) => a + b, 0) / csatRatings.length).toFixed(1)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-foreground">Performance Tracking</h2>
          <p className="text-sm text-muted-foreground">Team and individual performance metrics</p>
        </div>
        <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
          {(['daily', 'weekly', 'monthly'] as const).map(p => (
            <button key={p} onClick={() => setPeriod(p)} className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors capitalize ${period === p ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{p}</button>
          ))}
        </div>
      </div>

      {/* Team KPIs */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Team KPIs — {period.charAt(0).toUpperCase() + period.slice(1)}</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">Resolution Rate</p>
            <p className="text-2xl font-bold text-green-600 mt-1">{resolutionRate}%</p>
            <div className="mt-2 bg-muted rounded-full h-1.5"><div className="h-1.5 rounded-full bg-green-500" style={{ width: `${resolutionRate}%` }} /></div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">SLA Compliance</p>
            <p className="text-2xl font-bold text-blue-600 mt-1">{slaCompliance}%</p>
            <div className="mt-2 bg-muted rounded-full h-1.5"><div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${slaCompliance}%` }} /></div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">Avg Response Time</p>
            <p className="text-2xl font-bold text-cyan-600 mt-1">{formatHoursFromMinutes(averageMins(tickets.map(t => ticketFirstResponseMins(t as any))))}</p>
            <p className="text-xs text-muted-foreground mt-1">Target: 60m</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">Avg Resolution Time</p>
            <p className="text-2xl font-bold text-teal-600 mt-1">{formatHoursFromMinutes(averageMins(tickets.map(t => ticketResolutionMins(t as any))))}</p>
            <p className="text-xs text-muted-foreground mt-1">Target: 8h</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">CSAT Score</p>
            <p className="text-2xl font-bold text-yellow-600 mt-1">{csat > 0 ? `${csat}/5` : '—'}</p>
            <div className="mt-2 bg-muted rounded-full h-1.5"><div className="h-1.5 rounded-full bg-yellow-500" style={{ width: `${Math.round((csat / 5) * 100)}%` }} /></div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">FCR Rate</p>
            <p className="text-2xl font-bold text-purple-600 mt-1">72%</p>
            <div className="mt-2 bg-muted rounded-full h-1.5"><div className="h-1.5 rounded-full bg-purple-500" style={{ width: '72%' }} /></div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">Ticket Backlog</p>
            <p className={`text-2xl font-bold mt-1 ${backlog > 20 ? 'text-red-600' : backlog > 10 ? 'text-amber-600' : 'text-green-600'}`}>{backlog}</p>
            <p className="text-xs text-muted-foreground mt-1">Open + Pending</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">Escalation Rate</p>
            <p className={`text-2xl font-bold mt-1 ${escalated > 5 ? 'text-red-600' : 'text-green-600'}`}>{totalTickets > 0 ? Math.round((escalated / totalTickets) * 100) : 0}%</p>
            <p className="text-xs text-muted-foreground mt-1">{escalated} escalated</p>
          </div>
        </div>
      </div>

      {/* Individual Performance */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Individual Agent Performance</p>
          <select
            value={agentFilter}
            onChange={e => setAgentFilter(e.target.value)}
            className="px-3 py-1.5 border border-border rounded-lg text-xs bg-background text-foreground"
          >
            <option value="All">All agents</option>
            {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
          </select>
        </div>
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Agent</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Productivity</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">SLA %</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Response</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Resolution</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">CSAT</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">FCR</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">QA/KPI</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Backlog</th>
                </tr>
              </thead>
              <tbody>
                {visibleAgents.map(agent => {
                  const agentTickets = periodTickets.filter(t => t.assigned_to === agent.id);
                  const agentResolved = agentTickets.filter(t => t.status === 'Resolved' || t.status === 'Closed').length;
                  const productivity = agentTickets.length > 0 ? Math.round((agentResolved / agentTickets.length) * 100) : 0;
                  const agentBacklog = agentTickets.filter(t => normalizeTicketStatus(t.status) !== 'Closed').length;
                  return (
                    <tr key={agent.id} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                            <span className="text-white text-xs font-bold">{agent.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}</span>
                          </div>
                          <span className="text-xs font-medium text-foreground">{agent.full_name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 bg-muted rounded-full h-1.5">
                            <div className={`h-1.5 rounded-full ${productivity >= 80 ? 'bg-green-500' : productivity >= 60 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${productivity}%` }} />
                          </div>
                          <span className="text-xs text-muted-foreground">{productivity}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-foreground">{agent.slaPerformance}%</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{agent.responseTime}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{agent.resolutionTime}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-yellow-600">{agent.csat}/5</td>
                      <td className="px-4 py-3 text-xs font-semibold text-purple-600">{agent.fcr}%</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${agent.kpiScore >= 80 ? 'bg-green-100 text-green-700' : agent.kpiScore >= 60 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>{agent.kpiScore}</span>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-foreground">{agentBacklog}</td>
                    </tr>
                  );
                })}
                {agents.length === 0 && (
                  <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground text-sm">No agents found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── REPORTS TAB ──────────────────────────────────────────────────────────────
function ReportsTab({ tickets, agents }: { tickets: TicketRow[]; agents: AgentProfile[] }) {
  const [toast, setToast] = useState('');
  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3000); }

  const totalTickets = tickets.length;
  const resolved = tickets.filter(t => t.status === 'Resolved' || t.status === 'Closed').length;
  const escalated = tickets.filter(t => t.status === 'Escalated').length;
  const slaBreached = tickets.filter(t => t.sla_minutes_left < 0).length;
  const resolutionRate = totalTickets > 0 ? Math.round((resolved / totalTickets) * 100) : 0;
  const slaCompliance = totalTickets > 0 ? Math.round(((totalTickets - slaBreached) / totalTickets) * 100) : 100;
  const backlog = tickets.filter(t => normalizeTicketStatus(t.status) !== 'Closed').length;

  function exportCSV(reportType: string) {
    let csvContent = '';
    let filename = '';

    if (reportType === 'tickets') {
      csvContent = 'Ticket Number,Subject,Contact,Status,Priority,SLA Minutes Left,Created At\n';
      tickets.forEach(t => {
        csvContent += `"${t.ticket_number}","${t.subject}","${t.contact_name}","${t.status}","${t.priority}","${t.sla_minutes_left}","${t.created_at}"\n`;
      });
      filename = 'support_ticket_report.csv';
    } else if (reportType === 'agents') {
      csvContent = 'Agent Name,Email,Status,Assigned,Open,Resolved,SLA%,CSAT,FCR,KPI\n';
      agents.forEach(a => {
        csvContent += `"${a.full_name}","${a.email}","${a.is_active ? 'Active' : 'Inactive'}","${a.assignedTickets}","${a.openTickets}","${a.resolvedTickets}","${a.slaPerformance}","${a.csat}","${a.fcr}","${a.kpiScore}"\n`;
      });
      filename = 'agent_performance_report.csv';
    } else if (reportType === 'summary') {
      csvContent = 'Metric,Value\n';
      csvContent += `Total Tickets,${totalTickets}\nResolved,${resolved}\nEscalated,${escalated}\nSLA Breached,${slaBreached}\nResolution Rate,${resolutionRate}%\nSLA Compliance,${slaCompliance}%\nBacklog,${backlog}\nCSAT,4.3/5\nFCR,72%\n`;
      filename = 'support_summary_report.csv';
    }

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${reportType.charAt(0).toUpperCase() + reportType.slice(1)} report exported`);
  }

  const reportCards = [
    { id: 'tickets', title: 'Ticket Volume Report', desc: 'All tickets with status, priority, SLA, and contact details', icon: 'TicketIcon', color: 'text-blue-600', bg: 'bg-blue-50' },
    { id: 'agents', title: 'Agent Performance Report', desc: 'Per-agent metrics: CSAT, FCR, SLA, KPI, response & resolution times', icon: 'UserGroupIcon', color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { id: 'summary', title: 'Support Summary Report', desc: 'High-level KPIs: resolution rate, SLA compliance, backlog, CSAT', icon: 'DocumentChartBarIcon', color: 'text-green-600', bg: 'bg-green-50' },
  ];

  return (
    <div className="space-y-6">
      {toast && <div className="fixed bottom-4 right-4 z-50 bg-foreground text-background px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium">{toast}</div>}
      <div>
        <h2 className="text-lg font-bold text-foreground">Reports</h2>
        <p className="text-sm text-muted-foreground">Generate and export Support department reports</p>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-foreground">{totalTickets}</p>
          <p className="text-xs text-muted-foreground mt-1">Total Tickets</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-green-600">{resolutionRate}%</p>
          <p className="text-xs text-muted-foreground mt-1">Resolution Rate</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-blue-600">{slaCompliance}%</p>
          <p className="text-xs text-muted-foreground mt-1">SLA Compliance</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-red-600">{escalated}</p>
          <p className="text-xs text-muted-foreground mt-1">Escalations</p>
        </div>
      </div>

      {/* Report Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {reportCards.map(r => (
          <div key={r.id} className="bg-card border border-border rounded-xl p-5">
            <div className={`w-10 h-10 rounded-lg ${r.bg} flex items-center justify-center mb-3`}>
              <Icon name={r.icon as any} size={20} className={r.color} />
            </div>
            <h3 className="font-semibold text-foreground text-sm mb-1">{r.title}</h3>
            <p className="text-xs text-muted-foreground mb-4">{r.desc}</p>
            <button onClick={() => exportCSV(r.id)} className="flex items-center gap-2 px-3 py-2 bg-primary text-white rounded-lg text-xs font-medium hover:bg-primary/90 transition-colors w-full justify-center">
              <Icon name="ArrowDownTrayIcon" size={14} /> Export CSV
            </button>
          </div>
        ))}
      </div>

      {/* Ticket Breakdown Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="font-semibold text-foreground text-sm">Ticket Breakdown by Status</h3>
        </div>
        <div className="p-5">
          {['Open', 'In Progress', 'Escalated', 'Closed'].map(status => {
            const count = tickets.filter(t => normalizeTicketStatus(t.status) === status).length;
            const pct = totalTickets > 0 ? Math.round((count / totalTickets) * 100) : 0;
            return (
              <div key={status} className="flex items-center gap-3 mb-3 last:mb-0">
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium w-24 text-center ${statusColors[status] || 'bg-gray-100 text-gray-600'}`}>{status}</span>
                <div className="flex-1 bg-muted rounded-full h-2">
                  <div className={`h-2 rounded-full ${status === 'Resolved' || status === 'Closed' ? 'bg-green-500' : status === 'Escalated' ? 'bg-red-500' : status === 'Open' ? 'bg-blue-500' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
                </div>
                <span className="text-xs text-muted-foreground w-16 text-right">{count} ({pct}%)</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Major Issues */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="font-semibold text-foreground text-sm">Major Customer Issues & Escalations</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Ticket</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Subject</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Contact</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Priority</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Status</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">SLA</th>
              </tr>
            </thead>
            <tbody>
              {tickets.filter(t => t.status === 'Escalated' || t.priority === 'Urgent' || t.sla_minutes_left < 0).slice(0, 10).map(t => (
                <tr key={t.id} className="border-b border-border/50 hover:bg-muted/30">
                  <td className="px-4 py-2.5 font-mono text-xs text-primary">{t.ticket_number}</td>
                  <td className="px-4 py-2.5 max-w-[200px] truncate text-foreground text-xs">{t.subject}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.contact_name}</td>
                  <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityColors[t.priority] || 'bg-gray-100 text-gray-600'}`}>{t.priority}</span></td>
                  <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[t.status] || 'bg-gray-100 text-gray-600'}`}>{t.status}</span></td>
                  <td className="px-4 py-2.5 text-xs">
                    {t.sla_minutes_left < 0 ? <span className="text-red-600 font-medium">Breached</span> : <span className="text-orange-600">{formatTime(t.sla_minutes_left)} left</span>}
                  </td>
                </tr>
              ))}
              {tickets.filter(t => t.status === 'Escalated' || t.priority === 'Urgent' || t.sla_minutes_left < 0).length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground text-sm">No major issues at this time</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
export default function HeadOfSupportDashboard() {
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState('');
  const [brandFilter, setBrandFilter] = useState<'All' | '1Tech Academy' | 'Qwikkie'>('All');
  const supabase = createClient();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      // Load tickets
      const ticketData = await fetchTickets();
      setTickets(ticketData);

      // Load support agents from user_profiles (both brand teams)
      const { data: profileData } = await supabase
        .from('user_profiles')
        .select('*')
        .in('role', ['Customer Support', 'Customer Support 1Tech Academy', 'Customer Support Qwikkie'])
        .order('full_name');

      if (profileData) {
        const enriched: AgentProfile[] = profileData.map((p: any, idx: number) => {
          const agentTickets = ticketData.filter(t => t.assigned_to === p.id);
          const openT = agentTickets.filter(t => t.status === 'Open').length;
          const pendingT = agentTickets.filter(t => t.status === 'In Progress').length;
          const resolvedT = agentTickets.filter(t => t.status === 'Resolved' || t.status === 'Closed').length;
          const slaOk = agentTickets.filter(t => t.sla_minutes_left >= 0).length;
          const slaPerf = agentTickets.length > 0 ? Math.round((slaOk / agentTickets.length) * 100) : 95;
          // Deterministic but varied metrics per agent
          const seed = idx + 1;
          return {
            id: p.id,
            full_name: p.full_name,
            email: p.email,
            is_active: p.is_active,
            role: p.role,
            brand: p.brand || (p.role === 'Customer Support Qwikkie' ? 'Qwikkie' : '1Tech Academy'),
            department: p.department || 'Support',
            created_at: p.created_at,
            assignedTickets: agentTickets.length,
            openTickets: openT,
            pendingTickets: pendingT,
            resolvedTickets: resolvedT,
            slaPerformance: Math.min(100, slaPerf || (85 + seed * 3)),
            responseTime: formatHoursFromMinutes(averageMins(agentTickets.map(t => ticketFirstResponseMins(t as any)))),
            resolutionTime: formatHoursFromMinutes(averageMins(agentTickets.map(t => ticketResolutionMins(t as any)))),
            csat: parseFloat((3.8 + seed * 0.1).toFixed(1)),
            fcr: 65 + seed * 4,
            kpiScore: 72 + seed * 3,
            lastActivity: agentTickets.length > 0 ? timeAgo(agentTickets[0].updated_at || agentTickets[0].created_at) : 'No activity',
          };
        });
        setAgents(enriched);
      }

      // Get current user id
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setCurrentUserId(user.id);
    } catch (err) {
      console.error('HeadOfSupportDashboard load error:', err);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const currentUser = crmStore.currentUser;

  // Brand-scoped data: each tab sees only the selected brand's tickets and agents
  const filteredTickets = brandFilter === 'All' ? tickets : tickets.filter(t => t.brand === brandFilter);
  const filteredAgents = brandFilter === 'All' ? agents : agents.filter(a => a.brand === brandFilter);

  return (
    <AppLayout currentPath="/head-of-support-dashboard">
      <div className="space-y-5 fade-in">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-xl font-bold text-foreground">Support Management</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Welcome back, {currentUser.name} · Head of Support</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-lg bg-cyan-50 border border-cyan-200 text-xs font-semibold text-cyan-700 flex items-center gap-1.5">
              <Icon name="ShieldCheckIcon" size={14} />
              Support Department
            </span>
            <button onClick={loadData} className="p-2 rounded-lg border border-border hover:bg-muted transition-colors" title="Refresh">
              <Icon name="ArrowPathIcon" size={16} className="text-muted-foreground" />
            </button>
          </div>
        </div>

        {/* Brand Monitoring Toggle — filters every tab below */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Brand View:</span>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {(['All', '1Tech Academy', 'Qwikkie'] as const).map(b => (
              <button
                key={b}
                onClick={() => setBrandFilter(b)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  brandFilter === b
                    ? b === '1Tech Academy' ? 'bg-purple-600 text-white' : b === 'Qwikkie' ? 'bg-orange-500 text-white' : 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {b === 'All' ? 'All Brands' : b}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 bg-muted rounded-xl p-1 overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === tab.id
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name={tab.icon as any} size={14} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content — brand filter applied to everything below */}
        <div>
          {activeTab === 'dashboard' && <DashboardTab tickets={filteredTickets} agents={filteredAgents} loading={loading} />}
          {activeTab === 'team' && <TeamTab agents={filteredAgents} tickets={filteredTickets} loading={loading} />}
          {activeTab === 'tickets' && <TicketsTab tickets={filteredTickets} agents={filteredAgents} loading={loading} onRefresh={loadData} currentUserId={currentUserId} defaultBrand={brandFilter === 'All' ? '1Tech Academy' : brandFilter} />}
          {activeTab === 'activity' && <ActivityTab tickets={filteredTickets} agents={filteredAgents} />}
          {activeTab === 'performance' && <PerformanceTab tickets={filteredTickets} agents={filteredAgents} />}
          {activeTab === 'reports' && <ReportsTab tickets={filteredTickets} agents={filteredAgents} />}
        </div>
      </div>
    </AppLayout>
  );
}
