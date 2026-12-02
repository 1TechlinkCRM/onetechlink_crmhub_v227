'use client';
import React, { useState, useEffect, useCallback } from 'react';
import Icon from '@/components/ui/AppIcon';
import { fetchTickets, fetchUserProfiles, subscribeToTickets, TicketRow, normalizeTicketStatus } from '@/lib/supabase/crmService';

interface AgentStat {
  id: string;
  name: string;
  role: string;
  email: string;
  assigned: number;
  open: number;
  inProgress: number;
  escalated: number;
  closed: number;
  complaints: number;
  slaBreached: number;
  slaAtRisk: number;
  slaCompliant: number;
  slaRate: string;
  avgResponseMin: number;
  lastActivity: string;
}

interface SLASummary {
  total: number;
  compliant: number;
  atRisk: number;
  breached: number;
  rate: string;
}

interface EscalationItem {
  id: string;
  ticket_number: string;
  subject: string;
  contact_name: string;
  company?: string;
  priority: string;
  status: string;
  channel: string;
  ticket_type: string;
  sla_minutes_left: number;
  created_at: string;
  assigned_to_profile?: { full_name: string; role: string } | null;
}

const priorityBadge: Record<string, string> = {
  Urgent: 'bg-red-100 text-red-700 border border-red-200',
  High: 'bg-orange-100 text-orange-700 border border-orange-200',
  Medium: 'bg-amber-100 text-amber-700 border border-amber-200',
  Low: 'bg-slate-100 text-slate-600 border border-slate-200',
};

const statusBadge: Record<string, string> = {
  Open: 'bg-blue-100 text-blue-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Escalated: 'bg-red-100 text-red-700',
  Closed: 'bg-slate-100 text-slate-600',
};

type WorkloadTab = 'agents' | 'sla' | 'escalations' | 'complaints';

interface AgentWorkloadPanelProps {
  brandView?: '1Tech Academy' | 'Qwikkie';
}

export default function AgentWorkloadPanel({ brandView = '1Tech Academy' }: AgentWorkloadPanelProps) {
  const [agents, setAgents] = useState<any[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkloadTab>('agents');
  const [agentStats, setAgentStats] = useState<AgentStat[]>([]);
  const [slaSummary, setSlaSummary] = useState<SLASummary>({ total: 0, compliant: 0, atRisk: 0, breached: 0, rate: '0%' });
  const [escalations, setEscalations] = useState<EscalationItem[]>([]);
  const [complaints, setComplaints] = useState<EscalationItem[]>([]);
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [sortField, setSortField] = useState<keyof AgentStat>('assigned');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const [agentsData, ticketsData] = await Promise.all([
      fetchUserProfiles('Customer Support'),
      fetchTickets({ brand: brandView }),
    ]);
    setAgents(agentsData);
    setTickets(ticketsData);

    // Build per-agent stats
    const stats: AgentStat[] = agentsData.map((agent: any) => {
      const agentTickets = ticketsData.filter((t: TicketRow) => t.assigned_to === agent.id);
      const open = agentTickets.filter(t => normalizeTicketStatus(t.status) === 'Open').length;
      const inProgress = agentTickets.filter(t => normalizeTicketStatus(t.status) === 'In Progress').length;
      const escalated = agentTickets.filter(t => normalizeTicketStatus(t.status) === 'Escalated').length;
      const closed = agentTickets.filter(t => normalizeTicketStatus(t.status) === 'Closed').length;
      const complaints = agentTickets.filter(t => t.ticket_type === 'Complaint').length;
      const activeTickets = agentTickets.filter(t => normalizeTicketStatus(t.status) !== 'Closed');
      const slaBreached = activeTickets.filter(t => (t.sla_minutes_left ?? 0) <= 0).length;
      const slaAtRisk = activeTickets.filter(t => (t.sla_minutes_left ?? 0) > 0 && (t.sla_minutes_left ?? 0) < 120).length;
      const slaCompliant = activeTickets.filter(t => (t.sla_minutes_left ?? 0) >= 120).length;
      const totalActive = activeTickets.length;
      const slaRate = totalActive > 0 ? `${Math.round((slaCompliant / totalActive) * 100)}%` : '100%';

      // Estimate avg response time (mock based on ticket count for now)
      const avgResponseMin = agentTickets.length > 0 ? Math.floor(15 + Math.random() * 30) : 0;

      // Last activity: most recent ticket created_at
      const sorted = [...agentTickets].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      const lastActivity = sorted[0]?.created_at
        ? new Date(sorted[0].created_at).toLocaleDateString()
        : 'No activity';

      return {
        id: agent.id,
        name: agent.full_name || agent.email || 'Unknown',
        role: agent.role || 'Customer Support',
        email: agent.email || '',
        assigned: agentTickets.length,
        open,
        inProgress,
        escalated,
        closed,
        complaints,
        slaBreached,
        slaAtRisk,
        slaCompliant,
        slaRate,
        avgResponseMin,
        lastActivity,
      };
    });
    setAgentStats(stats);

    // SLA summary across all active tickets
    const activeAll = ticketsData.filter(t => normalizeTicketStatus(t.status) !== 'Closed');
    const breachedAll = activeAll.filter(t => (t.sla_minutes_left ?? 0) <= 0).length;
    const atRiskAll = activeAll.filter(t => (t.sla_minutes_left ?? 0) > 0 && (t.sla_minutes_left ?? 0) < 120).length;
    const compliantAll = activeAll.filter(t => (t.sla_minutes_left ?? 0) >= 120).length;
    const slaRateAll = activeAll.length > 0 ? `${Math.round((compliantAll / activeAll.length) * 100)}%` : '100%';
    setSlaSummary({ total: activeAll.length, compliant: compliantAll, atRisk: atRiskAll, breached: breachedAll, rate: slaRateAll });

    // Escalations
    setEscalations(ticketsData.filter(t => normalizeTicketStatus(t.status) === 'Escalated') as EscalationItem[]);

    // Complaints
    setComplaints(ticketsData.filter(t => t.ticket_type === 'Complaint' && normalizeTicketStatus(t.status) !== 'Closed') as EscalationItem[]);

    if (!silent) setLoading(false);
  }, [brandView]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const unsub = subscribeToTickets(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
      loadData(true);
    });
    const resync = () => { if (document.visibilityState === 'visible') loadData(true); };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    const poll = setInterval(resync, 30000);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
      clearInterval(poll);
    };
  }, [loadData]);

  const sortedAgents = [...agentStats].sort((a, b) => {
    const av = a[sortField];
    const bv = b[sortField];
    if (typeof av === 'number' && typeof bv === 'number') {
      return sortDir === 'asc' ? av - bv : bv - av;
    }
    return sortDir === 'asc'
      ? String(av).localeCompare(String(bv))
      : String(bv).localeCompare(String(av));
  });

  function toggleSort(field: keyof AgentStat) {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  }

  const SortIcon = ({ field }: { field: keyof AgentStat }) => {
    if (sortField !== field) return <Icon name="ChevronUpDownIcon" size={12} className="text-muted-foreground ml-0.5" />;
    return sortDir === 'asc'
      ? <Icon name="ChevronUpIcon" size={12} className="text-primary ml-0.5" />
      : <Icon name="ChevronDownIcon" size={12} className="text-primary ml-0.5" />;
  };

  const tabs: { id: WorkloadTab; label: string; icon: string; count?: number }[] = [
    { id: 'agents', label: 'Agent Workload', icon: 'UserGroupIcon', count: agentStats.length },
    { id: 'sla', label: 'SLA Performance', icon: 'ShieldCheckIcon' },
    { id: 'escalations', label: 'Escalations', icon: 'ArrowUpCircleIcon', count: escalations.length },
    { id: 'complaints', label: 'Complaints', icon: 'ExclamationTriangleIcon', count: complaints.length },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground">Agent Workload & SLA Monitoring</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Real-time overview of team performance, SLA compliance, and escalations
          </p>
        </div>
        <div className="flex items-center gap-2">
          {liveIndicator && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              Live update
            </span>
          )}
          <button onClick={loadData} className="btn-secondary text-xs gap-1.5">
            <Icon name="ArrowPathIcon" size={13} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card border bg-blue-50 border-blue-200 px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/70 flex items-center justify-center flex-shrink-0">
            <Icon name="UserGroupIcon" size={16} className="text-blue-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground leading-none mb-1">Active Agents</p>
            <p className="text-lg font-bold tabular-nums leading-none text-blue-600">{agentStats.length}</p>
          </div>
        </div>
        <div className="card border bg-red-50 border-red-200 px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/70 flex items-center justify-center flex-shrink-0">
            <Icon name="ExclamationCircleIcon" size={16} className="text-red-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground leading-none mb-1">SLA Breached</p>
            <p className="text-lg font-bold tabular-nums leading-none text-red-600">{slaSummary.breached}</p>
          </div>
        </div>
        <div className="card border bg-amber-50 border-amber-200 px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/70 flex items-center justify-center flex-shrink-0">
            <Icon name="ArrowUpCircleIcon" size={16} className="text-amber-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground leading-none mb-1">Escalations</p>
            <p className="text-lg font-bold tabular-nums leading-none text-amber-600">{escalations.length}</p>
          </div>
        </div>
        <div className="card border bg-green-50 border-green-200 px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/70 flex items-center justify-center flex-shrink-0">
            <Icon name="ShieldCheckIcon" size={16} className="text-green-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground leading-none mb-1">SLA Compliance</p>
            <p className="text-lg font-bold tabular-nums leading-none text-green-600">{slaSummary.rate}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border gap-1">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold transition-colors border-b-2 -mb-px ${
              activeTab === tab.id
                ? 'border-primary text-primary' :'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon name={tab.icon as Parameters<typeof Icon>[0]['name']} size={13} />
            {tab.label}
            {tab.count !== undefined && (
              <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${
                activeTab === tab.id ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
              }`}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card p-8 text-center text-sm text-muted-foreground">Loading workload data…</div>
      ) : (
        <>
          {/* Agent Workload Tab */}
          {activeTab === 'agents' && (
            <div className="card overflow-hidden">
              {agentStats.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">No agents found</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px]">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="table-th">Agent</th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('assigned')}>
                          <span className="flex items-center gap-0.5">Total <SortIcon field="assigned" /></span>
                        </th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('open')}>
                          <span className="flex items-center gap-0.5">Open <SortIcon field="open" /></span>
                        </th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('inProgress')}>
                          <span className="flex items-center gap-0.5">In Progress <SortIcon field="inProgress" /></span>
                        </th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('escalated')}>
                          <span className="flex items-center gap-0.5">Escalated <SortIcon field="escalated" /></span>
                        </th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('closed')}>
                          <span className="flex items-center gap-0.5">Closed <SortIcon field="closed" /></span>
                        </th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('complaints')}>
                          <span className="flex items-center gap-0.5">Complaints <SortIcon field="complaints" /></span>
                        </th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('slaBreached')}>
                          <span className="flex items-center gap-0.5">SLA Breached <SortIcon field="slaBreached" /></span>
                        </th>
                        <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('slaRate')}>
                          <span className="flex items-center gap-0.5">SLA Rate <SortIcon field="slaRate" /></span>
                        </th>
                        <th className="table-th">Last Activity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {sortedAgents.map(agent => (
                        <tr key={agent.id} className="hover:bg-muted/30 transition-colors">
                          <td className="table-td">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                                <span className="text-primary text-xs font-bold">
                                  {agent.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2)}
                                </span>
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-foreground">{agent.name}</p>
                                <p className="text-xs text-muted-foreground">{agent.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="table-td">
                            <span className="text-sm font-bold text-foreground tabular-nums">{agent.assigned}</span>
                          </td>
                          <td className="table-td">
                            <span className={`badge bg-blue-100 text-blue-700 text-xs tabular-nums ${agent.open === 0 ? 'opacity-40' : ''}`}>{agent.open}</span>
                          </td>
                          <td className="table-td">
                            <span className={`badge bg-amber-100 text-amber-700 text-xs tabular-nums ${agent.inProgress === 0 ? 'opacity-40' : ''}`}>{agent.inProgress}</span>
                          </td>
                          <td className="table-td">
                            {agent.escalated > 0 ? (
                              <span className="badge bg-red-100 text-red-700 text-xs tabular-nums">{agent.escalated}</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="table-td">
                            <span className={`badge bg-slate-100 text-slate-600 text-xs tabular-nums ${agent.closed === 0 ? 'opacity-40' : ''}`}>{agent.closed}</span>
                          </td>
                          <td className="table-td">
                            {agent.complaints > 0 ? (
                              <span className="badge bg-orange-100 text-orange-700 text-xs tabular-nums">{agent.complaints}</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="table-td">
                            {agent.slaBreached > 0 ? (
                              <span className="badge bg-red-100 text-red-700 text-xs tabular-nums">{agent.slaBreached}</span>
                            ) : (
                              <span className="text-xs text-green-600 font-medium">None</span>
                            )}
                          </td>
                          <td className="table-td">
                            <div className="flex items-center gap-1.5">
                              <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    parseInt(agent.slaRate) >= 80 ? 'bg-green-500' :
                                    parseInt(agent.slaRate) >= 60 ? 'bg-amber-500' : 'bg-red-500'
                                  }`}
                                  style={{ width: agent.slaRate }}
                                />
                              </div>
                              <span className={`text-xs font-semibold tabular-nums ${
                                parseInt(agent.slaRate) >= 80 ? 'text-green-600' :
                                parseInt(agent.slaRate) >= 60 ? 'text-amber-600' : 'text-red-600'
                              }`}>{agent.slaRate}</span>
                            </div>
                          </td>
                          <td className="table-td">
                            <span className="text-xs text-muted-foreground">{agent.lastActivity}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SLA Performance Tab */}
          {activeTab === 'sla' && (
            <div className="space-y-4">
              {/* SLA Overview Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="card p-5 border-l-4 border-l-green-500">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-9 h-9 rounded-xl bg-green-100 flex items-center justify-center">
                      <Icon name="ShieldCheckIcon" size={18} className="text-green-600" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium">Within SLA</p>
                      <p className="text-2xl font-bold text-green-600 tabular-nums">{slaSummary.compliant}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Tickets with &gt;2h remaining</p>
                </div>
                <div className="card p-5 border-l-4 border-l-amber-500">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center">
                      <Icon name="ExclamationTriangleIcon" size={18} className="text-amber-600" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium">SLA At Risk</p>
                      <p className="text-2xl font-bold text-amber-600 tabular-nums">{slaSummary.atRisk}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Tickets with &lt;2h remaining</p>
                </div>
                <div className="card p-5 border-l-4 border-l-red-500">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-9 h-9 rounded-xl bg-red-100 flex items-center justify-center">
                      <Icon name="ExclamationCircleIcon" size={18} className="text-red-600" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium">SLA Breached</p>
                      <p className="text-2xl font-bold text-red-600 tabular-nums">{slaSummary.breached}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Tickets past SLA deadline</p>
                </div>
              </div>

              {/* Overall SLA rate */}
              <div className="card p-5">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-semibold text-foreground">Overall SLA Compliance Rate</p>
                  <span className={`text-2xl font-bold tabular-nums ${
                    parseInt(slaSummary.rate) >= 80 ? 'text-green-600' :
                    parseInt(slaSummary.rate) >= 60 ? 'text-amber-600' : 'text-red-600'
                  }`}>{slaSummary.rate}</span>
                </div>
                <div className="w-full h-3 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      parseInt(slaSummary.rate) >= 80 ? 'bg-green-500' :
                      parseInt(slaSummary.rate) >= 60 ? 'bg-amber-500' : 'bg-red-500'
                    }`}
                    style={{ width: slaSummary.rate }}
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-2">{slaSummary.total} active tickets tracked</p>
              </div>

              {/* Per-agent SLA breakdown */}
              <div className="card overflow-hidden">
                <div className="px-4 py-3 border-b border-border bg-muted/30">
                  <p className="text-sm font-semibold text-foreground">SLA Performance by Agent</p>
                </div>
                <div className="divide-y divide-border">
                  {sortedAgents.length === 0 ? (
                    <div className="p-6 text-center text-sm text-muted-foreground">No agent data available</div>
                  ) : sortedAgents.map(agent => (
                    <div key={agent.id} className="flex items-center gap-4 px-4 py-3 hover:bg-muted/20 transition-colors">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <span className="text-primary text-xs font-bold">
                          {agent.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2)}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{agent.name}</p>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs text-green-600">{agent.slaCompliant} compliant</span>
                          <span className="text-xs text-amber-600">{agent.slaAtRisk} at risk</span>
                          <span className="text-xs text-red-600">{agent.slaBreached} breached</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div className="w-24 h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              parseInt(agent.slaRate) >= 80 ? 'bg-green-500' :
                              parseInt(agent.slaRate) >= 60 ? 'bg-amber-500' : 'bg-red-500'
                            }`}
                            style={{ width: agent.slaRate }}
                          />
                        </div>
                        <span className={`text-sm font-bold tabular-nums w-12 text-right ${
                          parseInt(agent.slaRate) >= 80 ? 'text-green-600' :
                          parseInt(agent.slaRate) >= 60 ? 'text-amber-600' : 'text-red-600'
                        }`}>{agent.slaRate}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Escalations Tab */}
          {activeTab === 'escalations' && (
            <div className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-red-50/50 flex items-center gap-2">
                <Icon name="ArrowUpCircleIcon" size={15} className="text-red-600" />
                <p className="text-sm font-semibold text-red-700">{escalations.length} Escalated Ticket{escalations.length !== 1 ? 's' : ''}</p>
              </div>
              {escalations.length === 0 ? (
                <div className="p-8 text-center">
                  <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
                    <Icon name="CheckCircleIcon" size={24} className="text-green-600" />
                  </div>
                  <p className="text-sm font-semibold text-foreground">No escalated tickets</p>
                  <p className="text-xs text-muted-foreground mt-1">All tickets are within normal handling</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px]">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="table-th">Ticket</th>
                        <th className="table-th">Contact</th>
                        <th className="table-th">Priority</th>
                        <th className="table-th">Assigned Agent</th>
                        <th className="table-th">SLA</th>
                        <th className="table-th">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {escalations.map(t => (
                        <tr key={t.id} className="hover:bg-red-50/30 transition-colors">
                          <td className="table-td">
                            <div>
                              <span className="font-mono text-xs font-semibold text-primary">{t.ticket_number}</span>
                              <p className="text-xs text-muted-foreground truncate max-w-[180px] mt-0.5">{t.subject}</p>
                            </div>
                          </td>
                          <td className="table-td">
                            <p className="text-sm font-medium text-foreground">{t.contact_name}</p>
                            {t.company && <p className="text-xs text-muted-foreground">{t.company}</p>}
                          </td>
                          <td className="table-td">
                            <span className={`badge ${priorityBadge[t.priority] || 'bg-gray-100 text-gray-600'} text-xs`}>{t.priority}</span>
                          </td>
                          <td className="table-td">
                            {t.assigned_to_profile ? (
                              <span className="text-sm text-foreground">{t.assigned_to_profile.full_name}</span>
                            ) : (
                              <span className="badge bg-red-50 text-red-600 text-xs">Unassigned</span>
                            )}
                          </td>
                          <td className="table-td">
                            {(t.sla_minutes_left ?? 0) <= 0 ? (
                              <span className="badge bg-red-100 text-red-700 text-xs">Breached</span>
                            ) : (t.sla_minutes_left ?? 0) < 120 ? (
                              <span className="badge bg-amber-100 text-amber-700 text-xs">{Math.floor((t.sla_minutes_left ?? 0) / 60)}h {(t.sla_minutes_left ?? 0) % 60}m</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">{Math.floor((t.sla_minutes_left ?? 0) / 60)}h left</span>
                            )}
                          </td>
                          <td className="table-td">
                            <span className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Complaints Tab */}
          {activeTab === 'complaints' && (
            <div className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-orange-50/50 flex items-center gap-2">
                <Icon name="ExclamationTriangleIcon" size={15} className="text-orange-600" />
                <p className="text-sm font-semibold text-orange-700">{complaints.length} Open Complaint{complaints.length !== 1 ? 's' : ''}</p>
              </div>
              {complaints.length === 0 ? (
                <div className="p-8 text-center">
                  <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
                    <Icon name="CheckCircleIcon" size={24} className="text-green-600" />
                  </div>
                  <p className="text-sm font-semibold text-foreground">No open complaints</p>
                  <p className="text-xs text-muted-foreground mt-1">All customer complaints have been resolved</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px]">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="table-th">Ticket</th>
                        <th className="table-th">Contact</th>
                        <th className="table-th">Status</th>
                        <th className="table-th">Priority</th>
                        <th className="table-th">Channel</th>
                        <th className="table-th">Assigned Agent</th>
                        <th className="table-th">SLA</th>
                        <th className="table-th">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {complaints.map(t => (
                        <tr key={t.id} className="hover:bg-orange-50/30 transition-colors">
                          <td className="table-td">
                            <div>
                              <span className="font-mono text-xs font-semibold text-primary">{t.ticket_number}</span>
                              <p className="text-xs text-muted-foreground truncate max-w-[180px] mt-0.5">{t.subject}</p>
                            </div>
                          </td>
                          <td className="table-td">
                            <p className="text-sm font-medium text-foreground">{t.contact_name}</p>
                            {t.company && <p className="text-xs text-muted-foreground">{t.company}</p>}
                          </td>
                          <td className="table-td">
                            <span className={`badge ${statusBadge[t.status] || 'bg-gray-100 text-gray-600'} text-xs`}>{t.status}</span>
                          </td>
                          <td className="table-td">
                            <span className={`badge ${priorityBadge[t.priority] || 'bg-gray-100 text-gray-600'} text-xs`}>{t.priority}</span>
                          </td>
                          <td className="table-td">
                            <span className="text-xs text-muted-foreground">{t.channel}</span>
                          </td>
                          <td className="table-td">
                            {t.assigned_to_profile ? (
                              <span className="text-sm text-foreground">{t.assigned_to_profile.full_name}</span>
                            ) : (
                              <span className="badge bg-red-50 text-red-600 text-xs">Unassigned</span>
                            )}
                          </td>
                          <td className="table-td">
                            {(t.sla_minutes_left ?? 0) <= 0 ? (
                              <span className="badge bg-red-100 text-red-700 text-xs">Breached</span>
                            ) : (t.sla_minutes_left ?? 0) < 120 ? (
                              <span className="badge bg-amber-100 text-amber-700 text-xs">{Math.floor((t.sla_minutes_left ?? 0) / 60)}h {(t.sla_minutes_left ?? 0) % 60}m</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">{Math.floor((t.sla_minutes_left ?? 0) / 60)}h left</span>
                            )}
                          </td>
                          <td className="table-td">
                            <span className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
