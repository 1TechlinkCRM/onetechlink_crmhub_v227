'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  LineChart, Line,
} from 'recharts';
import { crmStore, CRMActivity } from '@/lib/crmStore';
import {
  exportToCSV, fetchTickets, fetchUserProfiles, fetchUserPresence, subscribeToTickets,
  subscribeToUserPresence, normalizeTicketStatus, formatHoursFromMinutes,
  ticketFirstResponseMins, ticketResolutionMins, averageMins, computeTicketStats, computeLast24hResponse, TicketRow, UserPresenceRow,
  ACTIVITY_MODULES, computeUserActivitySummaries, countSystemActivities, UserActivitySummary, ActivitySources,
} from '@/lib/supabase/crmService';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';



type AgentStatus = 'online' | 'offline' | 'busy';

interface Agent {
  id: string;
  name: string;
  role: string;
  department: string;
  resolved: number;
  avgTime: string;
  avgTimeMin: number;
  csat: number;
  open: number;
  escalated: number;
  status: AgentStatus;
  firstResponse: string;
  slaCompliance: number;
  ticketsThisMonth: number;
  assigned: number;
  brand: '1Tech Academy' | 'Qwikkie';
  // Extended fields for Head of CS view
  pending: number;
  fcr: number; // First Contact Resolution %
  kpiScore: number; // 0-100
  lastActivity: string;
}

// Vendor tracking data for BDM view
interface VendorPerf {
  id: string;
  name: string;
  category: string;
  stage: string;
  engagementScore: number;
  dealsInProgress: number;
  dealsWon: number;
  revenue: number;
  lastActivity: string;
  responseRate: number;
  onboardingProgress: number;
  status: 'Active' | 'Inactive' | 'Pending';
  brand: '1Tech Academy' | 'Qwikkie';
}

const allVendorData: VendorPerf[] = [];

const allAgents: Agent[] = [];

const statusDot: Record<AgentStatus, string> = {
  online: 'bg-green-500',
  busy: 'bg-amber-500',
  offline: 'bg-slate-300',
};

const statusLabel: Record<AgentStatus, string> = {
  online: 'Online',
  busy: 'Busy',
  offline: 'Offline',
};

const statusBadge: Record<AgentStatus, string> = {
  online: 'bg-green-100 text-green-700',
  busy: 'bg-amber-100 text-amber-700',
  offline: 'bg-gray-100 text-gray-600',
};

const typeColors: Record<string, string> = {
  ticket: 'bg-red-50 text-red-500',
  campaign: 'bg-blue-50 text-blue-500',
  vendor: 'bg-green-50 text-green-600',
  contact: 'bg-purple-50 text-purple-500',
  survey: 'bg-amber-50 text-amber-600',
  project: 'bg-indigo-50 text-indigo-500',
};

const typeBadge: Record<string, string> = {
  ticket: 'bg-red-100 text-red-700',
  campaign: 'bg-blue-100 text-blue-700',
  vendor: 'bg-green-100 text-green-700',
  contact: 'bg-purple-100 text-purple-700',
  survey: 'bg-amber-100 text-amber-700',
  project: 'bg-indigo-100 text-indigo-700',
};

const typeLabels: Record<string, string> = {
  ticket: 'Ticket', campaign: 'Campaign', vendor: 'Vendor',
  contact: 'Contact', survey: 'Survey', project: 'Project',
};

const vendorStatusBadge: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Inactive: 'bg-gray-100 text-gray-600',
  Pending: 'bg-amber-100 text-amber-700',
};

const stageBadge: Record<string, string> = {
  'Active Vendor': 'bg-green-100 text-green-700',
  'Onboarding': 'bg-amber-100 text-amber-700',
  'Qualified': 'bg-blue-100 text-blue-700',
  'Lead': 'bg-sky-100 text-sky-700',
  'Prospect': 'bg-slate-100 text-slate-600',
};

interface Toast { id: number; msg: string }

// ─── Head of CS: Individual Agent Detail Modal ───────────────────────────────
interface AgentDetailModalProps {
  agent: Agent;
  onClose: () => void;
}

type DateRangeMode = 'all_time' | 'custom';

function AgentDetailModal({ agent, onClose }: AgentDetailModalProps) {
  const [dateRangeMode, setDateRangeMode] = useState<DateRangeMode>('all_time');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Compute display metrics based on date range
  // For "all_time" we use the full agent data; for "custom" we simulate a proportional subset
  const getScaledMetrics = () => {
    if (dateRangeMode === 'all_time' || !startDate || !endDate) {
      return agent;
    }
    // Calculate days in range vs 30-day baseline
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
    const ratio = Math.min(1, diffDays / 30);
    return {
      ...agent,
      resolved: Math.round(agent.resolved * ratio),
      open: Math.round(agent.open * ratio),
      pending: Math.round(agent.pending * ratio),
      escalated: Math.round(agent.escalated * ratio),
      assigned: Math.round(agent.assigned * ratio),
      ticketsThisMonth: Math.round(agent.ticketsThisMonth * ratio),
    };
  };

  const metrics = getScaledMetrics();

  const radarData = [
    { metric: 'CSAT', value: (agent.csat / 5) * 100 },
    { metric: 'SLA', value: agent.slaCompliance },
    { metric: 'Speed', value: Math.max(0, 100 - (agent.avgTimeMin / 400) * 100) },
    { metric: 'FCR', value: agent.fcr },
    { metric: 'KPI', value: agent.kpiScore },
  ];

  const trendData = [
    { week: 'W1', resolved: Math.round(metrics.resolved * 0.7), csat: +(agent.csat * 0.92).toFixed(1) },
    { week: 'W2', resolved: Math.round(metrics.resolved * 0.85), csat: +(agent.csat * 0.96).toFixed(1) },
    { week: 'W3', resolved: Math.round(metrics.resolved * 0.9), csat: +(agent.csat * 0.98).toFixed(1) },
    { week: 'W4', resolved: metrics.resolved, csat: agent.csat },
  ];

  const kpiColor = agent.kpiScore >= 90 ? 'text-green-600' : agent.kpiScore >= 75 ? 'text-blue-600' : agent.kpiScore >= 60 ? 'text-amber-600' : 'text-red-600';
  const kpiBg = agent.kpiScore >= 90 ? 'bg-green-50 border-green-200' : agent.kpiScore >= 75 ? 'bg-blue-50 border-blue-200' : agent.kpiScore >= 60 ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-card rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-6 border-b border-border">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
              <span className="text-blue-700 text-lg font-bold">{agent.name.split(' ').map(n => n[0]).join('')}</span>
            </div>
            <div>
              <h2 className="text-xl font-bold text-foreground">{agent.name}</h2>
              <p className="text-sm text-muted-foreground">{agent.role} · {agent.department}</p>
              <div className="flex items-center gap-2 mt-1">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusBadge[agent.status]}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusDot[agent.status]}`} />
                  {statusLabel[agent.status]}
                </span>
                <span className="text-xs text-muted-foreground">Last active: {agent.lastActivity}</span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-muted transition-colors">
            <Icon name="XMarkIcon" size={20} className="text-muted-foreground" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Date Range Filter */}
          <div className="card border border-border p-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Performance Period</p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
                <button
                  onClick={() => setDateRangeMode('all_time')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${dateRangeMode === 'all_time' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  All Time
                </button>
                <button
                  onClick={() => setDateRangeMode('custom')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${dateRangeMode === 'custom' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  <Icon name="CalendarIcon" size={13} />
                  Date Range
                </button>
              </div>
              {dateRangeMode === 'custom' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <label className="text-xs text-muted-foreground font-medium">From:</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                      className="px-2 py-1.5 text-xs border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="text-xs text-muted-foreground font-medium">To:</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      className="px-2 py-1.5 text-xs border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  {startDate && endDate && (
                    <span className="text-xs text-blue-600 font-medium">
                      {Math.max(1, Math.ceil((new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24)))} days selected
                    </span>
                  )}
                </div>
              )}
              {dateRangeMode === 'all_time' && (
                <span className="text-xs text-muted-foreground">Showing all-time performance metrics</span>
              )}
            </div>
          </div>

          {/* KPI Score Banner */}
          <div className={`rounded-xl border p-4 flex items-center justify-between ${kpiBg}`}>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Overall KPI / Performance Score</p>
              <p className={`text-4xl font-bold mt-1 ${kpiColor}`}>{agent.kpiScore}<span className="text-lg font-medium text-muted-foreground">/100</span></p>
            </div>
            <div className="w-20 h-20">
              <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e5e7eb" strokeWidth="3" />
                <circle
                  cx="18" cy="18" r="15.9" fill="none"
                  stroke={agent.kpiScore >= 90 ? '#16a34a' : agent.kpiScore >= 75 ? '#2563eb' : agent.kpiScore >= 60 ? '#d97706' : '#dc2626'}
                  strokeWidth="3"
                  strokeDasharray={`${agent.kpiScore} ${100 - agent.kpiScore}`}
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          {/* Ticket Metrics Grid */}
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">Ticket Metrics {dateRangeMode === 'custom' && startDate && endDate ? `(${startDate} – ${endDate})` : '(All Time)'}</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { label: 'Assigned', value: String(metrics.assigned), icon: 'InboxIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
                { label: 'Open', value: String(metrics.open), icon: 'FolderOpenIcon', color: metrics.open > 10 ? 'bg-red-50 border-red-200 text-red-700' : 'bg-blue-50 border-blue-200 text-blue-700' },
                { label: 'Pending', value: String(metrics.pending), icon: 'ClockIcon', color: metrics.pending > 6 ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-slate-50 border-slate-200 text-slate-700' },
                { label: 'Resolved', value: String(metrics.resolved), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
                { label: 'Escalated', value: String(metrics.escalated), icon: 'ArrowUpCircleIcon', color: metrics.escalated >= 4 ? 'bg-red-50 border-red-200 text-red-700' : 'bg-orange-50 border-orange-200 text-orange-700' },
                { label: 'This Month', value: String(metrics.ticketsThisMonth), icon: 'CalendarIcon', color: 'bg-indigo-50 border-indigo-200 text-indigo-700' },
              ].map(m => (
                <div key={m.label} className={`card border ${m.color} p-3`}>
                  <div className="flex items-center gap-2">
                    <Icon name={m.icon as Parameters<typeof Icon>[0]['name']} size={16} />
                    <div>
                      <p className="text-xs text-muted-foreground">{m.label}</p>
                      <p className="text-xl font-bold text-foreground">{m.value}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Performance Metrics */}
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">Performance Metrics</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { label: 'SLA Performance', value: `${agent.slaCompliance}%`, icon: 'ShieldCheckIcon', color: agent.slaCompliance >= 95 ? 'bg-green-50 border-green-200 text-green-700' : agent.slaCompliance >= 85 ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-amber-50 border-amber-200 text-amber-700' },
                { label: 'Avg Response Time', value: agent.firstResponse, icon: 'BoltIcon', color: 'bg-sky-50 border-sky-200 text-sky-700' },
                { label: 'Avg Resolution Time', value: agent.avgTime, icon: 'ClockIcon', color: 'bg-violet-50 border-violet-200 text-violet-700' },
                { label: 'CSAT Score', value: `${agent.csat.toFixed(1)}/5`, icon: 'StarIcon', color: agent.csat >= 4.5 ? 'bg-green-50 border-green-200 text-green-700' : agent.csat >= 4.0 ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-red-50 border-red-200 text-red-700' },
                { label: 'FCR Rate', value: `${agent.fcr}%`, icon: 'CheckBadgeIcon', color: agent.fcr >= 85 ? 'bg-green-50 border-green-200 text-green-700' : agent.fcr >= 70 ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-amber-50 border-amber-200 text-amber-700' },
                { label: 'Last Activity', value: agent.lastActivity, icon: 'ClockIcon', color: 'bg-gray-50 border-gray-200 text-gray-700' },
              ].map(m => (
                <div key={m.label} className={`card border ${m.color} p-3`}>
                  <div className="flex items-center gap-2">
                    <Icon name={m.icon as Parameters<typeof Icon>[0]['name']} size={16} />
                    <div>
                      <p className="text-xs text-muted-foreground">{m.label}</p>
                      <p className="text-base font-bold text-foreground">{m.value}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Radar */}
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-foreground mb-2">Performance Radar</h3>
              <ResponsiveContainer width="100%" height={200}>
                <RadarChart data={radarData}>
                  <PolarGrid />
                  <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11 }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9 }} />
                  <Radar name={agent.name} dataKey="value" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.3} />
                </RadarChart>
              </ResponsiveContainer>
            </div>

            {/* Weekly Trend */}
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-foreground mb-2">Weekly Trend</h3>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={trendData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="resolved" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} name="Resolved" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Head of Customer Support: Team Performance View ─────────────────────────
interface HeadCSViewProps {
  agents: Agent[];
  activities: CRMActivity[];
  lastUpdated: string;
}

function HeadCSView({ agents: _mockAgents, activities, lastUpdated }: HeadCSViewProps) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [sortBy, setSortBy] = useState<'resolved' | 'csat' | 'slaCompliance' | 'kpiScore'>('kpiScore');
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [liveTickets, setLiveTickets] = useState<TicketRow[]>([]);
  const [liveProfiles, setLiveProfiles] = useState<any[]>([]);
  const [presence, setPresence] = useState<UserPresenceRow[]>([]);
  const [liveLoading, setLiveLoading] = useState(true);

  const loadLive = useCallback(async () => {
    const [t, p, pr] = await Promise.all([
      fetchTickets({}),
      fetchUserProfiles('Customer Support'),
      fetchUserPresence(),
    ]);
    setLiveTickets(t || []);
    setLiveProfiles((p || []) as any[]);
    setPresence(pr || []);
    setLiveLoading(false);
  }, []);

  useEffect(() => { loadLive(); }, [loadLive]);

  useEffect(() => {
    const unsubT = subscribeToTickets(() => { loadLive(); });
    const unsubP = subscribeToUserPresence(() => { loadLive(); });
    const onFocus = () => { loadLive(); };
    window.addEventListener('focus', onFocus);
    const poll = setInterval(loadLive, 30000);
    return () => { unsubT(); unsubP(); window.removeEventListener('focus', onFocus); clearInterval(poll); };
  }, [loadLive]);

  // Live agents built from real tickets + presence — same status rules as the Support Desk
  const supportAgents: Agent[] = useMemo(() => {
    const now = Date.now();
    return liveProfiles.map((p: any) => {
      const mine = liveTickets.filter(t => t.assigned_to === p.id);
      const norm = (t: TicketRow) => normalizeTicketStatus(t.status);
      const open = mine.filter(t => norm(t) === 'Open').length;
      const pending = mine.filter(t => norm(t) === 'In Progress').length;
      const escalated = mine.filter(t => norm(t) === 'Escalated').length;
      const resolved = mine.filter(t => norm(t) === 'Closed').length;
      const withSla = mine.filter(t => !!t.sla_deadline);
      const slaMet = withSla.filter(t => {
        const deadline = new Date(t.sla_deadline as string).getTime();
        if (norm(t) === 'Closed') return new Date((t as any).resolved_at || t.updated_at).getTime() <= deadline;
        return deadline >= now;
      });
      const slaCompliance = withSla.length ? Math.round((slaMet.length / withSla.length) * 100) : 100;
      const scores = mine.map(t => (t as any).csat_score).filter((v: unknown): v is number => typeof v === 'number' && v > 0);
      const csat = scores.length ? scores.reduce((a: number, b: number) => a + b, 0) / scores.length : 0;
      const fcr = resolved > 0 ? Math.round((mine.filter(t => norm(t) === 'Closed' && !t.transferred_by).length / resolved) * 100) : 0;
      const avgRes = averageMins(mine.map(t => ticketResolutionMins(t as any)));
      const avgFrt = averageMins(mine.map(t => ticketFirstResponseMins(t as any)));
      const lastTouch = mine.reduce((m, t) => Math.max(m, new Date(t.updated_at || t.created_at).getTime()), 0);
      const diffMin = lastTouch ? Math.floor((now - lastTouch) / 60000) : -1;
      const lastActivity = diffMin < 0 ? 'No activity' : diffMin < 1 ? 'Just now' : diffMin < 60 ? `${diffMin}m ago` : diffMin < 1440 ? `${Math.floor(diffMin / 60)}h ago` : `${Math.floor(diffMin / 1440)}d ago`;
      const pres = presence.find(x => x.user_id === p.id)?.status;
      const status: AgentStatus = pres === 'Online' ? 'online' : pres === 'Busy' ? 'busy' : 'offline';
      const resolvedScore = mine.length ? resolved / mine.length : 0;
      const kpiScore = mine.length ? Math.round((slaCompliance * 0.5) + (resolvedScore * 100 * 0.3) + ((csat ? csat / 5 : 0.8) * 100 * 0.2)) : 0;
      return {
        id: p.id,
        name: p.full_name || p.email || 'Agent',
        role: 'Support Agent',
        department: 'Support',
        resolved,
        avgTime: formatHoursFromMinutes(avgRes),
        avgTimeMin: avgRes ?? 0,
        csat,
        open,
        escalated,
        status,
        firstResponse: formatHoursFromMinutes(avgFrt),
        slaCompliance,
        ticketsThisMonth: mine.filter(t => new Date(t.created_at).getMonth() === new Date().getMonth() && new Date(t.created_at).getFullYear() === new Date().getFullYear()).length,
        assigned: mine.length,
        brand: '1Tech Academy' as const,
        pending,
        fcr,
        kpiScore,
        lastActivity,
      } as Agent;
    });
  }, [liveProfiles, liveTickets, presence]);

  const filtered = supportAgents
    .filter(a => {
      const matchSearch = a.name.toLowerCase().includes(search.toLowerCase()) || a.role.toLowerCase().includes(search.toLowerCase());
      const matchStatus = filterStatus === 'All' || a.status === filterStatus;
      return matchSearch && matchStatus;
    })
    .sort((a, b) => b[sortBy] - a[sortBy]);

  // Summary KPIs
  const deskStats = computeTicketStats(liveTickets);
  const teamAvgFrt = computeLast24hResponse(liveTickets as any[]).avgResponseMins;
  const teamAvgRes = averageMins(liveTickets.map(t => ticketResolutionMins(t as any)));
  const totalAssigned = supportAgents.reduce((s, a) => s + a.assigned, 0);
  const totalOpen = supportAgents.reduce((s, a) => s + a.open, 0);
  const totalPending = supportAgents.reduce((s, a) => s + a.pending, 0);
  const totalResolved = supportAgents.reduce((s, a) => s + a.resolved, 0);
  const avgSla = supportAgents.length > 0 ? Math.round(supportAgents.reduce((s, a) => s + a.slaCompliance, 0) / supportAgents.length) : 0;
  const avgCsat = supportAgents.length > 0 ? (supportAgents.reduce((s, a) => s + a.csat, 0) / supportAgents.length).toFixed(1) : '0.0';
  const avgFcr = supportAgents.length > 0 ? Math.round(supportAgents.reduce((s, a) => s + a.fcr, 0) / supportAgents.length) : 0;
  const avgKpi = supportAgents.length > 0 ? Math.round(supportAgents.reduce((s, a) => s + a.kpiScore, 0) / supportAgents.length) : 0;
  const onlineCount = supportAgents.filter(a => a.status === 'online').length;

  const barData = filtered.map(a => ({
    name: a.name.split(' ')[0],
    Assigned: a.assigned,
    Open: a.open,
    Pending: a.pending,
    Resolved: a.resolved,
  }));

  function handleAgentClick(agent: Agent) {
    setSelectedAgent(agent);
    setShowDetailModal(true);
  }

  function handleExport() {
    const rows = supportAgents.map(a => ({
      'Name': a.name,
      'Role': a.role,
      'Status': statusLabel[a.status],
      'Assigned': a.assigned,
      'Open': a.open,
      'Pending': a.pending,
      'Resolved': a.resolved,
      'SLA Performance (%)': a.slaCompliance,
      'Avg Response Time': a.firstResponse,
      'Avg Resolution Time': a.avgTime,
      'CSAT': a.csat.toFixed(1),
      'FCR (%)': a.fcr,
      'KPI Score': a.kpiScore,
      'Last Activity': a.lastActivity,
    }));
    exportToCSV(rows, 'customer_support_team_performance');
  }

  return (
    <>
      {showDetailModal && selectedAgent && (
        <AgentDetailModal agent={selectedAgent} onClose={() => setShowDetailModal(false)} />
      )}

      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Customer Support Team Performance</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              All Customer Support agents · KPIs, metrics & individual performance · Live
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lastUpdated && (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs font-medium text-green-700">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                Live · {lastUpdated}
              </span>
            )}
            <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
              <Icon name="ArrowDownTrayIcon" size={15} />
              Export Report
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Agents Online', value: `${onlineCount}/${supportAgents.length}`, icon: 'UserGroupIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Total Tickets (Support Desk)', value: String(deskStats.total), icon: 'TicketIcon', color: 'bg-slate-50 border-slate-200 text-slate-700' },
            { label: 'Total Assigned', value: String(totalAssigned), icon: 'InboxIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
            { label: 'Unassigned', value: String(deskStats.unassigned), icon: 'QueueListIcon', color: 'bg-rose-50 border-rose-200 text-rose-700' },
            { label: 'Open Tickets', value: String(totalOpen), icon: 'FolderOpenIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Pending Tickets', value: String(totalPending), icon: 'ClockIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Resolved Tickets', value: String(totalResolved), icon: 'CheckCircleIcon', color: 'bg-teal-50 border-teal-200 text-teal-700' },
            { label: 'Avg First Response (24h)', value: formatHoursFromMinutes(teamAvgFrt), icon: 'BoltIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Avg Resolution Time', value: formatHoursFromMinutes(teamAvgRes), icon: 'ClockIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
            { label: 'Avg SLA Performance', value: `${avgSla}%`, icon: 'ShieldCheckIcon', color: avgSla >= 90 ? 'bg-green-50 border-green-200 text-green-700' : 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Avg CSAT', value: `${avgCsat}/5`, icon: 'StarIcon', color: 'bg-yellow-50 border-yellow-200 text-yellow-700' },
            { label: 'Avg FCR', value: `${avgFcr}%`, icon: 'CheckBadgeIcon', color: 'bg-indigo-50 border-indigo-200 text-indigo-700' },
          ].map(stat => (
            <div key={stat.label} className={`card border ${stat.color} p-4`}>
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                  <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                  <p className="text-xl font-bold text-foreground">{stat.value}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Avg KPI Banner */}
        <div className="card border border-border p-4 flex items-center justify-between bg-gradient-to-r from-blue-50 to-indigo-50">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Team Average KPI / Performance Score</p>
            <p className={`text-3xl font-bold mt-0.5 ${avgKpi >= 85 ? 'text-green-600' : avgKpi >= 70 ? 'text-blue-600' : 'text-amber-600'}`}>{avgKpi}<span className="text-base font-medium text-muted-foreground">/100</span></p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Click any agent row to view their detailed performance profile</p>
            <p className="text-xs font-medium text-blue-600 mt-0.5 flex items-center justify-end gap-1">
              <Icon name="CursorArrowRaysIcon" size={13} />
              Individual agent view available
            </p>
          </div>
        </div>

        {/* Bar Chart */}
        <div className="card p-5">
          <h2 className="text-base font-semibold text-foreground mb-4">Ticket Volume by Agent</h2>
          {barData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={barData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Assigned" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Resolved" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Open" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Pending" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">No support agents found</div>
          )}
        </div>

        {/* Agent Table */}
        <div className="card border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">{filtered.length} agents · Customer Support</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Status</option>
                <option value="online">Online</option>
                <option value="busy">Busy</option>
                <option value="offline">Offline</option>
              </select>
              <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="kpiScore">Sort: KPI Score</option>
                <option value="resolved">Sort: Resolved</option>
                <option value="csat">Sort: CSAT</option>
                <option value="slaCompliance">Sort: SLA</option>
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search agents..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Agent</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assigned</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Open</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pending</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Resolved</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">SLA %</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg Response</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg Resolution</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">CSAT</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">FCR %</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">KPI Score</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Last Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.length === 0 && (
                  <tr><td colSpan={13} className="px-4 py-8 text-center text-sm text-muted-foreground">No support agents found</td></tr>
                )}
                {filtered.map(a => (
                  <tr
                    key={a.id}
                    onClick={() => handleAgentClick(a)}
                    className="hover:bg-blue-50/40 transition-colors cursor-pointer group"
                    title="Click to view detailed performance"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                          <span className="text-blue-700 text-xs font-bold">{a.name.split(' ').map(n => n[0]).join('')}</span>
                        </div>
                        <div>
                          <p className="font-medium text-foreground group-hover:text-blue-600 transition-colors">{a.name}</p>
                          <p className="text-xs text-muted-foreground">{a.role}</p>
                        </div>
                        <Icon name="ChevronRightIcon" size={14} className="text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity ml-1" />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusBadge[a.status]}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusDot[a.status]}`} />
                        {statusLabel[a.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-purple-600">{a.assigned}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      <span className={a.open > 10 ? 'text-red-600' : 'text-foreground'}>{a.open}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      <span className={a.pending > 6 ? 'text-amber-600' : 'text-foreground'}>{a.pending}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-green-600">{a.resolved}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-semibold tabular-nums ${a.slaCompliance >= 95 ? 'text-green-600' : a.slaCompliance >= 85 ? 'text-foreground' : 'text-amber-600'}`}>{a.slaCompliance}%</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{a.firstResponse}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{a.avgTime}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Icon name="StarIcon" size={12} className="text-amber-500" variant="solid" />
                        <span className={`font-semibold tabular-nums ${a.csat >= 4.5 ? 'text-green-600' : a.csat >= 4.0 ? 'text-foreground' : 'text-amber-600'}`}>{a.csat.toFixed(1)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-semibold tabular-nums ${a.fcr >= 85 ? 'text-green-600' : a.fcr >= 70 ? 'text-foreground' : 'text-amber-600'}`}>{a.fcr}%</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-bold tabular-nums text-sm ${a.kpiScore >= 90 ? 'text-green-600' : a.kpiScore >= 75 ? 'text-blue-600' : a.kpiScore >= 60 ? 'text-amber-600' : 'text-red-600'}`}>{a.kpiScore}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{a.lastActivity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AgentPerformancePage() {
  const { userProfile } = useAuth();
  const [agents, setAgents] = useState<Agent[]>(allAgents);
  const [activities, setActivities] = useState<CRMActivity[]>([]);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [sortBy, setSortBy] = useState<'resolved' | 'csat' | 'slaCompliance'>('resolved');
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [actSearch, setActSearch] = useState('');
  const [actFilterType, setActFilterType] = useState('All');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lastUpdated, setLastUpdated] = useState('');
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorFilterStage, setVendorFilterStage] = useState('All');
  const [selectedVendor, setSelectedVendor] = useState<VendorPerf | null>(null);
  const [brandView, setBrandView] = useState<'1Tech Academy' | 'Qwikkie'>('1Tech Academy');

  const currentUser = crmStore.currentUser;
  const isBDM = currentUser.role === 'BDM' || currentUser.role === 'BDM_Academy' || currentUser.role === 'BDM_Qwikkie';
  const isCRMAdmin = currentUser.role === 'CRM Admin';
  const isHeadCS = currentUser.role === 'Head of Customer Support';

  // BDM sub-view toggle: 'vendors' | 'support'
  const [bdmView, setBdmView] = useState<'vendors' | 'support'>('vendors');

  // Department-based access: CRM Admin sees all, others see only their department
  const rawDepartment = userProfile?.department || null;
  // Derive effective department from role
  const userDepartment = (() => {
    if (currentUser.role === 'Customer Support' || currentUser.role === 'Head of Customer Support') return 'Support';
    if (currentUser.role === 'BDM' || currentUser.role === 'BDM_Academy' || currentUser.role === 'BDM_Qwikkie') return 'BDM';
    if (currentUser.role === 'Digital Marketing') return 'Digital Marketing';
    if (currentUser.role === 'Head of Digital Media') return 'Digital Marketing';
    return rawDepartment;
  })();
  const isDeptFiltered = !isCRMAdmin && !!userDepartment;

  function addToast(msg: string) {
    const id = Date.now();
    setToasts(t => [...t, { id, msg }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  useEffect(() => {
    setActivities([...crmStore.activities]);
    const unsub = crmStore.subscribe(() => {
      setActivities([...crmStore.activities]);
      setLastUpdated(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    });
    const interval = setInterval(() => {
      setLastUpdated(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 45000);
    return () => { unsub(); clearInterval(interval); };
  }, []);

  // Reset selections when brand changes
  useEffect(() => {
    setSelectedAgent(null);
    setSelectedVendor(null);
    setSearch('');
    setVendorSearch('');
  }, [brandView]);

  // ── CRM Admin: live per-user activity summary (all registered users, all modules) ──
  const [userProfilesAll, setUserProfilesAll] = useState<any[]>([]);
  const [activitySources, setActivitySources] = useState<Partial<ActivitySources>>({});
  const [activityLogRows, setActivityLogRows] = useState<any[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [userSearch, setUserSearch] = useState('');
  const [userDeptFilter, setUserDeptFilter] = useState('All');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const USERS_PER_PAGE = 8;
  const [userPage, setUserPage] = useState(1);
  // Calendar month shown in the summary, formatted 'YYYY-MM' (UTC). Empty string = not yet initialised.
  const [selectedMonth, setSelectedMonth] = useState('');

  const monthKey = (ts?: string | null): string => {
    if (!ts) return '';
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const currentMonthKey = () => monthKey(new Date().toISOString());
  const monthLabel = (key: string): string => {
    const [y, m] = key.split('-').map(Number);
    if (!y || !m) return key;
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  };

  const loadActivitySummary = useCallback(async () => {
    const supabase = createClient();
    try {
      const [up, t, c, sp, co, v, p, su, lg] = await Promise.all([
        supabase.from('user_profiles').select('*').order('full_name'),
        supabase.from('tickets').select('id,status,created_by,assigned_to,created_at,updated_at'),
        supabase.from('campaigns').select('id,created_by,created_at,updated_at'),
        supabase.from('social_posts').select('id,created_by,created_at,updated_at'),
        supabase.from('contacts').select('id,created_by,created_at,updated_at'),
        supabase.from('vendors').select('id,created_by,created_at,updated_at'),
        supabase.from('projects').select('id,created_by,assigned_to,created_at,updated_at'),
        supabase.from('surveys').select('id,created_by,created_at,updated_at'),
        supabase.from('agent_activity_log').select('id,actor_id,activity_type,created_at').not('activity_type', 'in', '(login,logout)').order('created_at', { ascending: false }).limit(50000),
      ]);
      setUserProfilesAll(up.data || []);
      setActivityLogRows(lg.data || []);
      setActivitySources({
        tickets: t.data || [],
        campaigns: c.data || [],
        socialPosts: sp.data || [],
        contacts: co.data || [],
        vendors: v.data || [],
        projects: p.data || [],
        surveys: su.data || [],
      });
    } catch (e) {
      console.error('Agent performance summary load error:', e);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isCRMAdmin) return;
    loadActivitySummary();
    const supabase = createClient();
    const tables = ['tickets', 'campaigns', 'social_posts', 'contacts', 'vendors', 'projects', 'surveys', 'user_profiles', 'agent_activity_log'];
    const channels = tables.map(tbl =>
      supabase
        .channel(`ap-summary-${tbl}-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: tbl }, () => { loadActivitySummary(); })
        .subscribe()
    );
    return () => { channels.forEach(ch => supabase.removeChannel(ch)); };
  }, [isCRMAdmin, loadActivitySummary]);

  useEffect(() => {
    if (!selectedMonth) setSelectedMonth(currentMonthKey());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth]);

  // Months that have data (plus the current month), newest first
  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    set.add(currentMonthKey());
    for (const m of ACTIVITY_MODULES) {
      for (const row of (activitySources[m.key] ?? []) as any[]) {
        const k = monthKey(row?.created_at);
        if (k) set.add(k);
      }
    }
    for (const l of activityLogRows) {
      const k = monthKey(l?.created_at);
      if (k) set.add(k);
    }
    return Array.from(set).sort().reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activitySources, activityLogRows]);

  // Only records created within the selected calendar month are counted
  const monthlySources = useMemo(() => {
    const out: Partial<ActivitySources> = {};
    for (const m of ACTIVITY_MODULES) {
      out[m.key] = ((activitySources[m.key] ?? []) as any[]).filter(r => monthKey(r?.created_at) === selectedMonth);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activitySources, selectedMonth]);
  const monthlyLogRows = useMemo(
    () => activityLogRows.filter(l => monthKey(l?.created_at) === selectedMonth),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activityLogRows, selectedMonth],
  );

  const userSummary = useMemo(
    () => computeUserActivitySummaries(userProfilesAll, monthlySources, monthlyLogRows),
    [userProfilesAll, monthlySources, monthlyLogRows],
  );
  const systemTotals = useMemo(() => countSystemActivities(monthlySources), [monthlySources]);
  const totalLogEntries = useMemo(() => userSummary.users.reduce((s, u) => s + u.logEntries, 0), [userSummary]);
  const summaryDepartments = useMemo(
    () => ['All', ...Array.from(new Set(userSummary.users.map(u => u.department).filter(d => d && d !== '—'))).sort()],
    [userSummary],
  );
  const departmentSummaries = useMemo(() => {
    return summaryDepartments.filter(d => d !== 'All').map(dept => {
      const members = userSummary.users.filter(u => u.department === dept);
      const byModule = {} as Record<string, number>;
      ACTIVITY_MODULES.forEach(m => { byModule[m.key] = members.reduce((s, u) => s + u.byModule[m.key], 0); });
      return {
        dept,
        users: members.length,
        activeUsers: members.filter(u => u.total > 0 || u.logEntries > 0).length,
        byModule,
        total: members.reduce((s, u) => s + u.total, 0),
        logEntries: members.reduce((s, u) => s + u.logEntries, 0),
      };
    });
  }, [summaryDepartments, userSummary]);
  const visibleUsers: UserActivitySummary[] = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return userSummary.users.filter(u => {
      const matchDept = userDeptFilter === 'All' || u.department === userDeptFilter;
      const matchSearch = !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.role.toLowerCase().includes(q);
      return matchDept && matchSearch;
    });
  }, [userSummary, userSearch, userDeptFilter]);
  const activeUsersCount = userSummary.users.filter(u => u.total > 0 || u.logEntries > 0).length;

  const totalUserPages = Math.max(1, Math.ceil(visibleUsers.length / USERS_PER_PAGE));
  const currentUserPage = Math.min(userPage, totalUserPages);
  const pagedUsers = useMemo(
    () => visibleUsers.slice((currentUserPage - 1) * USERS_PER_PAGE, currentUserPage * USERS_PER_PAGE),
    [visibleUsers, currentUserPage],
  );
  const pageStart = visibleUsers.length === 0 ? 0 : (currentUserPage - 1) * USERS_PER_PAGE + 1;
  const pageEnd = Math.min(currentUserPage * USERS_PER_PAGE, visibleUsers.length);
  const pageNumbers = useMemo(() => {
    if (totalUserPages <= 7) return Array.from({ length: totalUserPages }, (_, i) => i + 1);
    const nums: (number | 'ellipsis-start' | 'ellipsis-end')[] = [1];
    const from = Math.max(2, currentUserPage - 1);
    const to = Math.min(totalUserPages - 1, currentUserPage + 1);
    if (from > 2) nums.push('ellipsis-start');
    for (let i = from; i <= to; i++) nums.push(i);
    if (to < totalUserPages - 1) nums.push('ellipsis-end');
    nums.push(totalUserPages);
    return nums;
  }, [totalUserPages, currentUserPage]);

  // Return to the first page when filters change; keep page in range when records are added/removed
  useEffect(() => { setUserPage(1); }, [userSearch, userDeptFilter, selectedMonth]);
  useEffect(() => { if (userPage > totalUserPages) setUserPage(totalUserPages); }, [userPage, totalUserPages]);

  function handleExportUserSummary() {
    const rows = userSummary.users.map(u => {
      const row: Record<string, unknown> = {
        'Name': u.name,
        'Email': u.email,
        'Role': u.role,
        'Department': u.department,
        'Account Status': u.isActive ? 'Active' : 'Inactive',
      };
      ACTIVITY_MODULES.forEach(m => { row[m.label] = u.byModule[m.key]; });
      row['Total Records'] = u.total;
      row['Activity Log Entries'] = u.logEntries;
      row['Last Activity'] = u.lastActivityAt ? new Date(u.lastActivityAt).toISOString() : '';
      return row;
    });
    if (userSummary.unattributedTotal > 0) {
      const row: Record<string, unknown> = { 'Name': 'Unassigned / system records', 'Email': '', 'Role': '', 'Department': '', 'Account Status': '' };
      ACTIVITY_MODULES.forEach(m => { row[m.label] = userSummary.unattributed[m.key]; });
      row['Total Records'] = userSummary.unattributedTotal;
      row['Activity Log Entries'] = 0;
      row['Last Activity'] = '';
      rows.push(row);
    }
    exportToCSV(rows, `user_activity_summary_${selectedMonth || currentMonthKey()}`);
    addToast('User activity summary exported');
  }

  function changeAgentStatus(agentId: string, newStatus: AgentStatus) {
    setAgents(prev => prev.map(a => a.id === agentId ? { ...a, status: newStatus } : a));
    const agent = agents.find(a => a.id === agentId);
    if (agent) {
      addToast(`${agent.name} status changed to ${statusLabel[newStatus]}`);
      crmStore.addActivity({
        type: 'ticket',
        message: `${agent.name} is now ${statusLabel[newStatus]}`,
        actor: agent.name,
        time: 'just now',
        icon: 'UserCircleIcon',
        color: 'text-blue-500',
        bg: 'bg-blue-50',
      });
    }
  }

  // Brand-filtered data, then department-filtered for non-admins
  const brandAgents = agents.filter(a => {
    const matchBrand = a.brand === brandView;
    const matchDept = isDeptFiltered ? a.department === userDepartment : true;
    return matchBrand && matchDept;
  });
  const brandVendors = allVendorData.filter(v => v.brand === brandView);

  function handleExportReport() {
    if (isBDM) {
      const rows = brandVendors.map(v => ({
        'Vendor ID': v.id,
        'Vendor Name': v.name,
        'Brand': v.brand,
        'Category': v.category,
        'Stage': v.stage,
        'Status': v.status,
        'Engagement Score': v.engagementScore,
        'Deals In Progress': v.dealsInProgress,
        'Deals Won': v.dealsWon,
        'Revenue (₦)': v.revenue.toLocaleString(),
        'Response Rate (%)': v.responseRate,
        'Onboarding Progress (%)': v.onboardingProgress,
        'Last Activity': v.lastActivity,
      }));
      exportToCSV(rows, `vendor_performance_report_${brandView.replace(' ', '_')}`);
      addToast(`${brandView} vendor performance report exported`);
    } else {
      const rows = brandAgents.map(a => ({
        'Agent ID': a.id,
        'Name': a.name,
        'Brand': a.brand,
        'Role': a.role,
        'Department': a.department,
        'Status': statusLabel[a.status],
        'Assigned': a.assigned,
        'Resolved': a.resolved,
        'Open': a.open,
        'Escalated': a.escalated,
        'Avg Resolution Time': a.avgTime,
        'First Response': a.firstResponse,
        'CSAT Score': a.csat.toFixed(1),
        'SLA Compliance (%)': a.slaCompliance,
        'Tickets This Month': a.ticketsThisMonth,
      }));

      exportToCSV(rows, `agent_performance_report_${brandView.replace(' ', '_')}`);
      addToast(`${brandView} agent performance report exported`);
    }
  }

  const filtered = brandAgents
    .filter(a => {
      const matchSearch = a.name.toLowerCase().includes(search.toLowerCase()) || a.role.toLowerCase().includes(search.toLowerCase());
      const matchStatus = filterStatus === 'All' || a.status === filterStatus;
      return matchSearch && matchStatus;
    })
    .sort((a, b) => b[sortBy] - a[sortBy]);

  const totalResolved = brandAgents.reduce((s, a) => s + a.resolved, 0);
  const avgCsat = brandAgents.length > 0 ? (brandAgents.reduce((s, a) => s + a.csat, 0) / brandAgents.length).toFixed(1) : '0.0';
  const avgSla = brandAgents.length > 0 ? Math.round(brandAgents.reduce((s, a) => s + a.slaCompliance, 0) / brandAgents.length) : 0;
  const onlineCount = brandAgents.filter(a => a.status === 'online').length;

  const barData = filtered.map(a => ({
    name: a.name.split(' ')[0],
    Resolved: a.resolved,
    Open: a.open,
    Escalated: a.escalated,
    Assigned: a.assigned,
  }));

  const radarData = selectedAgent ? [
    { metric: 'CSAT', value: (selectedAgent.csat / 5) * 100 },
    { metric: 'SLA', value: selectedAgent.slaCompliance },
    { metric: 'Speed', value: Math.max(0, 100 - (selectedAgent.avgTimeMin / 400) * 100) },
    { metric: 'Volume', value: (selectedAgent.resolved / 40) * 100 },
    { metric: 'Escalation', value: Math.max(0, 100 - (selectedAgent.escalated / 6) * 100) },
  ] : [];

  const filteredActivities = activities.filter(a => {
    const matchSearch = a.message.toLowerCase().includes(actSearch.toLowerCase()) || a.actor.toLowerCase().includes(actSearch.toLowerCase());
    const matchType = actFilterType === 'All' || a.type === actFilterType;
    return matchSearch && matchType;
  });

  // Vendor filtered list for BDM
  const filteredVendors = brandVendors.filter(v => {
    const matchSearch = v.name.toLowerCase().includes(vendorSearch.toLowerCase()) || v.category.toLowerCase().includes(vendorSearch.toLowerCase());
    const matchStage = vendorFilterStage === 'All' || v.stage === vendorFilterStage;
    return matchSearch && matchStage;
  });

  const vendorBarData = filteredVendors.map(v => ({
    name: v.name.split(' ')[0],
    Engagement: v.engagementScore,
    'Response Rate': v.responseRate,
    'Onboarding %': v.onboardingProgress,
  }));

  const vendorRadarData = selectedVendor ? [
    { metric: 'Engagement', value: selectedVendor.engagementScore },
    { metric: 'Response', value: selectedVendor.responseRate },
    { metric: 'Onboarding', value: selectedVendor.onboardingProgress },
    { metric: 'Deals Won', value: Math.min(100, selectedVendor.dealsWon * 14) },
    { metric: 'Revenue', value: Math.min(100, (selectedVendor.revenue / 5000000) * 100) },
  ] : [];

  // BDM KPI metrics from brand-filtered vendors
  const totalActive = brandVendors.filter(v => v.status === 'Active').length;
  const avgEngagement = brandVendors.length > 0 ? Math.round(brandVendors.reduce((s, v) => s + v.engagementScore, 0) / brandVendors.length) : 0;
  const totalRevenue = brandVendors.reduce((s, v) => s + v.revenue, 0);
  const totalDealsWon = brandVendors.reduce((s, v) => s + v.dealsWon, 0);

  const BrandToggle = () => (
    <div className="flex items-center gap-2">
      <span className="text-sm font-semibold text-muted-foreground">Brand View:</span>
      <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
        {(['1Tech Academy', 'Qwikkie'] as const).map(brand => (
          <button
            key={brand}
            onClick={() => setBrandView(brand)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              brandView === brand
                ? brand === '1Tech Academy' ? 'bg-purple-600 text-white' : 'bg-orange-500 text-white' :'text-muted-foreground hover:text-foreground'
            }`}
          >
            {brand}
          </button>
        ))}
      </div>
      {isDeptFiltered && (
        <span className="ml-2 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200">
          Dept: {userDepartment}
        </span>
      )}
    </div>
  );

  // BDM Support agents filtered by brand
  const bdmSupportAgents = agents.filter(a => a.department === 'BDM' && a.brand === brandView);
  const bdmSupportFiltered = bdmSupportAgents
    .filter(a => {
      const matchSearch = a.name.toLowerCase().includes(search.toLowerCase()) || a.role.toLowerCase().includes(search.toLowerCase());
      const matchStatus = filterStatus === 'All' || a.status === filterStatus;
      return matchSearch && matchStatus;
    })
    .sort((a, b) => b[sortBy] - a[sortBy]);

  const bdmSupportResolved = bdmSupportAgents.reduce((s, a) => s + a.resolved, 0);
  const bdmSupportAvgCsat = bdmSupportAgents.length > 0 ? (bdmSupportAgents.reduce((s, a) => s + a.csat, 0) / bdmSupportAgents.length).toFixed(1) : '0.0';
  const bdmSupportAvgSla = bdmSupportAgents.length > 0 ? Math.round(bdmSupportAgents.reduce((s, a) => s + a.slaCompliance, 0) / bdmSupportAgents.length) : 0;
  const bdmSupportOnline = bdmSupportAgents.filter(a => a.status === 'online').length;

  const bdmSupportBarData = bdmSupportFiltered.map(a => ({
    name: a.name.split(' ')[0],
    Resolved: a.resolved,
    Open: a.open,
    Escalated: a.escalated,
    Assigned: a.assigned,
  }));

  const bdmSupportRadarData = selectedAgent ? [
    { metric: 'CSAT', value: (selectedAgent.csat / 5) * 100 },
    { metric: 'SLA', value: selectedAgent.slaCompliance },
    { metric: 'Speed', value: Math.max(0, 100 - (selectedAgent.avgTimeMin / 400) * 100) },
    { metric: 'Volume', value: (selectedAgent.resolved / 40) * 100 },
    { metric: 'Escalation', value: Math.max(0, 100 - (selectedAgent.escalated / 6) * 100) },
  ] : [];

  const bdmSupportActivities = activities.filter(a =>
    (a.department === 'BDM' || a.type === 'vendor' || a.type === 'contact') &&
    (a.brand === brandView || !a.brand)
  );

  // ── Head of Customer Support: dedicated view ──
  if (isHeadCS) {
    return (
      <AppLayout currentPath="/agent-performance">
        <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
          {toasts.map(t => (
            <div key={t.id} className="px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600 pointer-events-auto">{t.msg}</div>
          ))}
        </div>
        <HeadCSView agents={agents} activities={activities} lastUpdated={lastUpdated} />
      </AppLayout>
    );
  }

  // BDM view: Vendor Performance + BDM Support Users
  if (isBDM) {
    return (
      <AppLayout currentPath="/agent-performance">
        <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
          {toasts.map(t => (
            <div key={t.id} className="px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600 pointer-events-auto">{t.msg}</div>
          ))}
        </div>

        <div className="space-y-6 fade-in">
          <BrandToggle />

          {/* BDM Sub-view Toggle */}
          <div className="flex items-center gap-1 bg-muted rounded-xl p-1 w-fit">
            <button
              onClick={() => setBdmView('vendors')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${bdmView === 'vendors' ? 'bg-card shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <span className="flex items-center gap-1.5">
                <Icon name="BuildingOfficeIcon" size={15} />
                Vendor Performance
              </span>
            </button>
            <button
              onClick={() => { setBdmView('support'); setSelectedAgent(null); }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${bdmView === 'support' ? 'bg-card shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <span className="flex items-center gap-1.5">
                <Icon name="UserGroupIcon" size={15} />
                BDM Support Users
              </span>
            </button>
          </div>

          {/* BDM Support Users View */}
          {bdmView === 'support' && (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-foreground tracking-tight">BDM Support Users Performance</h1>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {brandView} · Activity metrics and KPIs for your BDM Support team · Live
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {lastUpdated && (
                    <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs font-medium text-green-700">
                      <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      Live · {lastUpdated}
                    </span>
                  )}
                  <button
                    onClick={() => {
                      const rows = bdmSupportAgents.map(a => ({
                        'Agent ID': a.id, 'Name': a.name, 'Brand': a.brand, 'Role': a.role,
                        'Status': statusLabel[a.status], 'Assigned': a.assigned, 'Resolved': a.resolved,
                        'Open': a.open, 'Escalated': a.escalated, 'Avg Resolution Time': a.avgTime,
                        'First Response': a.firstResponse, 'CSAT Score': a.csat.toFixed(1),
                        'SLA Compliance (%)': a.slaCompliance, 'Tickets This Month': a.ticketsThisMonth,
                      }));
                      exportToCSV(rows, `bdm_support_performance_${brandView.replace(' ', '_')}`);
                      addToast(`BDM Support performance report exported`);
                    }}
                    className="btn-secondary text-xs gap-1.5"
                  >
                    <Icon name="ArrowDownTrayIcon" size={15} />
                    Export Report
                  </button>
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Total Resolved', value: String(bdmSupportResolved), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
                  { label: 'Avg CSAT', value: `${bdmSupportAvgCsat}/5`, icon: 'StarIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
                  { label: 'Avg SLA Compliance', value: `${bdmSupportAvgSla}%`, icon: 'ClockIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
                  { label: 'Agents Online', value: `${bdmSupportOnline}/${bdmSupportAgents.length}`, icon: 'UserGroupIcon', color: 'bg-teal-50 border-teal-200 text-teal-700' },
                ].map(stat => (
                  <div key={stat.label} className={`card border ${stat.color} p-4`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                        <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                        <p className="text-xl font-bold text-foreground">{stat.value}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Charts */}
              <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
                <div className="xl:col-span-3 card p-5">
                  <h2 className="text-base font-semibold text-foreground mb-4">Activity Volume by BDM Support User — {brandView}</h2>
                  {bdmSupportBarData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={bdmSupportBarData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="Assigned" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Resolved" fill="#10b981" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Open" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Escalated" fill="#ef4444" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">No BDM Support users for {brandView}</div>
                  )}
                </div>
                <div className="xl:col-span-2 card p-5">
                  <h2 className="text-base font-semibold text-foreground mb-1">User Radar</h2>
                  <p className="text-xs text-muted-foreground mb-3">Click a user row to view their radar chart</p>
                  {selectedAgent ? (
                    <>
                      <p className="text-sm font-semibold text-foreground mb-2">{selectedAgent.name}</p>
                      <ResponsiveContainer width="100%" height={200}>
                        <RadarChart data={bdmSupportRadarData}>
                          <PolarGrid />
                          <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11 }} />
                          <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9 }} />
                          <Radar name={selectedAgent.name} dataKey="value" stroke="#14b8a6" fill="#14b8a6" fillOpacity={0.3} />
                        </RadarChart>
                      </ResponsiveContainer>
                    </>
                  ) : (
                    <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">Select a user to view radar</div>
                  )}
                </div>
              </div>

              {/* BDM Support Users Table */}
              <div className="card border border-border overflow-hidden">
                <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-foreground">{bdmSupportFiltered.length} BDM Support users · {brandView}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                      className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                      <option value="All">All Status</option>
                      <option value="online">Online</option>
                      <option value="busy">Busy</option>
                      <option value="offline">Offline</option>
                    </select>
                    <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                      className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                      <option value="resolved">Sort: Resolved</option>
                      <option value="csat">Sort: CSAT</option>
                      <option value="slaCompliance">Sort: SLA</option>
                    </select>
                    <div className="relative">
                      <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input type="text" placeholder="Search users..." value={search} onChange={e => setSearch(e.target.value)}
                        className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
                    </div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assigned</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Resolved</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Open</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Escalated</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg Time</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">1st Response</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">CSAT</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">SLA %</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {bdmSupportFiltered.length === 0 && (
                        <tr><td colSpan={10} className="px-4 py-8 text-center text-sm text-muted-foreground">No BDM Support users found for {brandView}</td></tr>
                      )}
                      {bdmSupportFiltered.map(a => (
                        <tr
                          key={a.id}
                          onClick={() => setSelectedAgent(selectedAgent?.id === a.id ? null : a)}
                          className={`hover:bg-muted/40 transition-colors cursor-pointer ${selectedAgent?.id === a.id ? 'bg-teal-50/40' : ''}`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0">
                                <span className="text-teal-700 text-xs font-bold">{a.name.split(' ').map(n => n[0]).join('')}</span>
                              </div>
                              <div>
                                <p className="font-medium text-foreground">{a.name}</p>
                                <p className="text-xs text-muted-foreground">{a.role}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-purple-600">{a.assigned}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-green-600">{a.resolved}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            <span className={a.open > 10 ? 'text-red-600' : 'text-foreground'}>{a.open}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            <span className={a.escalated >= 4 ? 'text-red-600' : a.escalated >= 2 ? 'text-amber-600' : 'text-green-600'}>{a.escalated}</span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{a.avgTime}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{a.firstResponse}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Icon name="StarIcon" size={12} className="text-amber-500" variant="solid" />
                              <span className={`font-semibold tabular-nums ${a.csat >= 4.5 ? 'text-green-600' : a.csat >= 4.0 ? 'text-foreground' : 'text-amber-600'}`}>{a.csat.toFixed(1)}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className={`font-semibold tabular-nums ${a.slaCompliance >= 95 ? 'text-green-600' : a.slaCompliance >= 85 ? 'text-foreground' : 'text-amber-600'}`}>{a.slaCompliance}%</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`badge ${statusBadge[a.status]}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${statusDot[a.status]} inline-block mr-1`} />
                              {statusLabel[a.status]}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* BDM Support Activity Log */}
              <div className="card border border-border overflow-hidden">
                <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">BDM Support Activity Log — {brandView}</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">BDM-related activities by support users</p>
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200">
                    <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    <span className="text-xs font-medium text-green-700">Live</span>
                  </div>
                </div>
                <div className="divide-y divide-border max-h-72 overflow-y-auto">
                  {bdmSupportActivities.length === 0 && (
                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">No BDM support activities yet</div>
                  )}
                  {bdmSupportActivities.map((a) => (
                    <div key={a.id} className="flex gap-4 px-4 py-4 hover:bg-muted/30 transition-colors">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${typeColors[a.type]}`}>
                        <Icon name={a.icon as Parameters<typeof Icon>[0]['name']} size={16} className={a.color} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm text-foreground leading-snug">{a.message}</p>
                          <span className={`badge flex-shrink-0 ${typeBadge[a.type]}`}>{typeLabels[a.type]}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-muted-foreground font-medium">{a.actor}</span>
                          <span className="w-1 h-1 rounded-full bg-border inline-block" />
                          <span className="text-xs text-muted-foreground">{a.time}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Vendor Performance View */}
          {bdmView === 'vendors' && (
          <div className="space-y-6">

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Vendor Performance</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                {brandView} · Vendor activity, engagement metrics & pipeline tracking · BDM View
              </p>
            </div>
            <div className="flex items-center gap-2">
              {lastUpdated && (
                <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs font-medium text-green-700">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  Live · {lastUpdated}
                </span>
              )}
              <button onClick={handleExportReport} className="btn-secondary text-xs gap-1.5">
                <Icon name="ArrowDownTrayIcon" size={15} />
                Export Report
              </button>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Active Vendors', value: String(totalActive), icon: 'BuildingOfficeIcon', color: 'bg-green-50 border-green-200 text-green-700' },
              { label: 'Avg Engagement', value: `${avgEngagement}%`, icon: 'ChartBarIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
              { label: 'Total Revenue', value: `₦${(totalRevenue / 1000000).toFixed(1)}M`, icon: 'CurrencyDollarIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
              { label: 'Deals Won', value: String(totalDealsWon), icon: 'TrophyIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            ].map(stat => (
              <div key={stat.label} className={`card border ${stat.color} p-4`}>
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                    <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                    <p className="text-xl font-bold text-foreground">{stat.value}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
            <div className="xl:col-span-3 card p-5">
              <h2 className="text-base font-semibold text-foreground mb-4">Vendor Engagement & Performance Metrics — {brandView}</h2>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={vendorBarData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Engagement" fill="#6366f1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Response Rate" fill="#10b981" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Onboarding %" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="xl:col-span-2 card p-5">
              <h2 className="text-base font-semibold text-foreground mb-1">Vendor Radar</h2>
              <p className="text-xs text-muted-foreground mb-3">Click a vendor row to view their radar chart</p>
              {selectedVendor ? (
                <>
                  <p className="text-sm font-semibold text-foreground mb-2">{selectedVendor.name}</p>
                  <ResponsiveContainer width="100%" height={200}>
                    <RadarChart data={vendorRadarData}>
                      <PolarGrid />
                      <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9 }} />
                      <Radar name={selectedVendor.name} dataKey="value" stroke="#6366f1" fill="#6366f1" fillOpacity={0.3} />
                    </RadarChart>
                  </ResponsiveContainer>
                </>
              ) : (
                <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">
                  Select a vendor to view radar
                </div>
              )}
            </div>
          </div>

          {/* Vendor Table */}
          <div className="card border border-border overflow-hidden">
            <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-foreground">{filteredVendors.length} vendors · {brandView}</span>
              <div className="flex flex-wrap items-center gap-2">
                <select value={vendorFilterStage} onChange={e => setVendorFilterStage(e.target.value)}
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="All">All Stages</option>
                  {['Active Vendor', 'Onboarding', 'Qualified', 'Lead', 'Prospect'].map(s => <option key={s}>{s}</option>)}
                </select>
                <div className="relative">
                  <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input type="text" placeholder="Search vendors..." value={vendorSearch} onChange={e => setVendorSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Vendor</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Stage</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Engagement</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Response Rate</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Deals Won</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Revenue</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Onboarding</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Last Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredVendors.length === 0 && (
                    <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">No vendors found for {brandView}</td></tr>
                  )}
                  {filteredVendors.map(v => (
                    <tr
                      key={v.id}
                      onClick={() => setSelectedVendor(selectedVendor?.id === v.id ? null : v)}
                      className={`hover:bg-muted/40 transition-colors cursor-pointer ${selectedVendor?.id === v.id ? 'bg-indigo-50/40' : ''}`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
                            <span className="text-indigo-700 text-xs font-bold">{v.name.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
                          </div>
                          <div>
                            <p className="font-medium text-foreground">{v.name}</p>
                            <p className="text-xs text-muted-foreground">{v.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3"><span className={`badge ${stageBadge[v.stage] || 'bg-gray-100 text-gray-600'}`}>{v.stage}</span></td>
                      <td className="px-4 py-3"><span className={`badge ${vendorStatusBadge[v.status]}`}>{v.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
                            <div className="h-full rounded-full bg-indigo-500" style={{ width: `${v.engagementScore}%` }} />
                          </div>
                          <span className={`font-semibold tabular-nums text-xs ${v.engagementScore >= 80 ? 'text-green-600' : v.engagementScore >= 60 ? 'text-foreground' : 'text-amber-600'}`}>{v.engagementScore}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={`font-semibold tabular-nums ${v.responseRate >= 90 ? 'text-green-600' : v.responseRate >= 70 ? 'text-foreground' : 'text-amber-600'}`}>{v.responseRate}%</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-purple-600">{v.dealsWon}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-green-600">
                        {v.revenue > 0 ? `₦${(v.revenue / 1000000).toFixed(1)}M` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
                            <div className="h-full rounded-full bg-amber-500" style={{ width: `${v.onboardingProgress}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-muted-foreground">{v.onboardingProgress}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{v.lastActivity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Activity Log */}
          <div className="card border border-border overflow-hidden">
            <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">Vendor Activity Log — {brandView}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Vendor-related activities in chronological order</p>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                <span className="text-xs font-medium text-green-700">Live</span>
              </div>
            </div>
            <div className="divide-y divide-border max-h-72 overflow-y-auto">
              {activities.filter(a => a.type === 'vendor' || a.type === 'contact').length === 0 && (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">No vendor activities yet</div>
              )}
              {activities.filter(a => a.type === 'vendor' || a.type === 'contact').map((a) => (
                <div key={a.id} className="flex gap-4 px-4 py-4 hover:bg-muted/30 transition-colors">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${typeColors[a.type]}`}>
                    <Icon name={a.icon as Parameters<typeof Icon>[0]['name']} size={16} className={a.color} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm text-foreground leading-snug">{a.message}</p>
                      <span className={`badge flex-shrink-0 ${typeBadge[a.type]}`}>{typeLabels[a.type]}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-muted-foreground font-medium">{a.actor}</span>
                      <span className="w-1 h-1 rounded-full bg-border inline-block" />
                      <span className="text-xs text-muted-foreground">{a.time}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          </div>
          )}
        </div>
      </AppLayout>
    );
  }

  // ── CRM Admin: summary of every registered user's activities on the CRM ──
  if (isCRMAdmin) {
    return (
      <AppLayout currentPath="/agent-performance">
        <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
          {toasts.map(t => (
            <div key={t.id} className="px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600 pointer-events-auto">{t.msg}</div>
          ))}
        </div>

        <div className="space-y-6 fade-in">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Agent Performance</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Summary of activities carried out on the CRM by every registered user · All departments · Live
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Icon name="CalendarIcon" size={15} className="text-muted-foreground" />
                <select
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(e.target.value)}
                  aria-label="Select month"
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {monthOptions.map(k => (
                    <option key={k} value={k}>{monthLabel(k)}{k === currentMonthKey() ? ' (current)' : ''}</option>
                  ))}
                </select>
              </div>
              {lastUpdated && (
                <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs font-medium text-green-700">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  Live · {lastUpdated}
                </span>
              )}
              <button onClick={handleExportUserSummary} className="btn-secondary text-xs gap-1.5" disabled={userSummary.users.length === 0}>
                <Icon name="ArrowDownTrayIcon" size={15} />
                Export Summary
              </button>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Registered Users', value: String(userSummary.users.length), icon: 'UserGroupIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
              { label: 'Users With Activity', value: `${activeUsersCount}/${userSummary.users.length}`, icon: 'UserCircleIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
              { label: `Total Activities · ${selectedMonth ? monthLabel(selectedMonth) : ''}`, value: String(systemTotals.total), icon: 'BoltIcon', color: 'bg-green-50 border-green-200 text-green-700' },
              { label: 'Logged Actions', value: String(totalLogEntries), icon: 'ClipboardDocumentListIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            ].map(stat => (
              <div key={stat.label} className={`card border ${stat.color} p-4`}>
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                    <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                    <p className="text-xl font-bold text-foreground">{stat.value}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Departmental view */}
          <div className="card border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Departmental view</p>
              <div className="flex flex-wrap gap-1.5">
                {summaryDepartments.map(d => (
                  <button
                    key={d}
                    onClick={() => setUserDeptFilter(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${userDeptFilter === d ? 'bg-primary text-white' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
                  >
                    {d === 'All' ? 'All Departments' : d}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {departmentSummaries.filter(ds => userDeptFilter === 'All' || ds.dept === userDeptFilter).map(ds => (
                <button
                  key={ds.dept}
                  onClick={() => setUserDeptFilter(userDeptFilter === ds.dept ? 'All' : ds.dept)}
                  className={`text-left rounded-lg border p-3 transition-colors ${userDeptFilter === ds.dept ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40'}`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-foreground">{ds.dept}</p>
                    <span className="text-xs text-muted-foreground">{ds.activeUsers}/{ds.users} active</span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-4">
                    <div>
                      <p className="text-xl font-bold text-primary tabular-nums">{ds.total}</p>
                      <p className="text-[11px] text-muted-foreground">Records</p>
                    </div>
                    <div>
                      <p className="text-xl font-bold text-foreground tabular-nums">{ds.logEntries}</p>
                      <p className="text-[11px] text-muted-foreground">Log entries</p>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {ACTIVITY_MODULES.filter(m => ds.byModule[m.key] > 0).map(m => `${m.label} ${ds.byModule[m.key]}`).join(' · ') || 'No records yet'}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Activities by module */}
          <div className="card border border-border p-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Activities by module (all users) · {selectedMonth ? monthLabel(selectedMonth) : ''}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {ACTIVITY_MODULES.map(m => (
                <div key={m.key} className="rounded-lg border border-border p-3 text-center">
                  <p className="text-lg font-bold text-foreground tabular-nums">{systemTotals.byModule[m.key] ?? 0}</p>
                  <p className="text-xs text-muted-foreground">{m.label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Chart: top users by activity */}
          {visibleUsers.some(u => u.total > 0) && (
            <div className="card p-5">
              <h2 className="text-base font-semibold text-foreground mb-4">Activities by User</h2>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={visibleUsers.filter(u => u.total > 0).slice(0, 12).map(u => ({ name: u.name.split(' ')[0], ...Object.fromEntries(ACTIVITY_MODULES.map(m => [m.label, u.byModule[m.key]])) }))}
                  margin={{ top: 0, right: 0, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  {ACTIVITY_MODULES.map((m, i) => (
                    <Bar key={m.key} dataKey={m.label} stackId="a" fill={['#0ea5e9', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b', '#6366f1', '#14b8a6'][i % 7]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* User activity table */}
          <div className="card border border-border overflow-hidden">
            <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-foreground">{visibleUsers.length} of {userSummary.users.length} registered users</span>
              <div className="flex flex-wrap items-center gap-2">
                <select value={userDeptFilter} onChange={e => setUserDeptFilter(e.target.value)}
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  {summaryDepartments.map(d => <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>)}
                </select>
                <div className="relative">
                  <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input type="text" placeholder="Search users..." value={userSearch} onChange={e => setUserSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Department</th>
                    {ACTIVITY_MODULES.map(m => (
                      <th key={m.key} className="text-right px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{m.label}</th>
                    ))}
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Log Entries</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Last Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {summaryLoading && (
                    <tr><td colSpan={ACTIVITY_MODULES.length + 5} className="px-4 py-8 text-center text-sm text-muted-foreground">Loading user activity...</td></tr>
                  )}
                  {!summaryLoading && visibleUsers.length === 0 && (
                    <tr><td colSpan={ACTIVITY_MODULES.length + 5} className="px-4 py-8 text-center text-sm text-muted-foreground">No users found</td></tr>
                  )}
                  {pagedUsers.map(u => (
                    <tr key={u.userId} onClick={() => setExpandedUserId(expandedUserId === u.userId ? null : u.userId)}
                      className={`hover:bg-muted/40 transition-colors cursor-pointer ${expandedUserId === u.userId ? 'bg-blue-50/40' : ''}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <span className="text-primary text-xs font-bold">{u.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}</span>
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-foreground truncate">{u.name}</p>
                            <p className="text-xs text-muted-foreground truncate">{u.role}{!u.isActive ? ' · Inactive' : ''}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{u.department}</td>
                      {ACTIVITY_MODULES.map(m => (
                        <td key={m.key} className="px-3 py-3 text-right tabular-nums">
                          <span className={u.byModule[m.key] > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{u.byModule[m.key]}</span>
                        </td>
                      ))}
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-primary">{u.total}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">{u.logEntries}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {u.lastActivityAt ? new Date(u.lastActivityAt).toLocaleString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                    </tr>
                  ))}
                  {!summaryLoading && userSummary.unattributedTotal > 0 && userDeptFilter === 'All' && !userSearch.trim() && (
                    <tr className="bg-muted/30">
                      <td className="px-4 py-3 text-sm italic text-muted-foreground">Unassigned / system records</td>
                      <td className="px-4 py-3 text-muted-foreground">—</td>
                      {ACTIVITY_MODULES.map(m => (
                        <td key={m.key} className="px-3 py-3 text-right tabular-nums text-muted-foreground">{userSummary.unattributed[m.key]}</td>
                      ))}
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-muted-foreground">{userSummary.unattributedTotal}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">0</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">—</td>
                    </tr>
                  )}
                </tbody>
                {!summaryLoading && (
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/40">
                      <td className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground" colSpan={2}>System total</td>
                      {ACTIVITY_MODULES.map(m => (
                        <td key={m.key} className="px-3 py-3 text-right font-semibold tabular-nums text-foreground">{systemTotals.byModule[m.key] ?? 0}</td>
                      ))}
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-foreground">{systemTotals.total}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-foreground">{totalLogEntries}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {!summaryLoading && visibleUsers.length > 0 && (
              <div className="p-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Showing {pageStart}–{pageEnd} of {visibleUsers.length} users
                </p>
                <nav className="flex items-center gap-1" aria-label="Pagination">
                  <button
                    onClick={() => setUserPage(1)}
                    disabled={currentUserPage === 1}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-border bg-background text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    First
                  </button>
                  <button
                    onClick={() => setUserPage(p => Math.max(1, Math.min(p, totalUserPages) - 1))}
                    disabled={currentUserPage === 1}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-border bg-background text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Previous
                  </button>
                  {pageNumbers.map(n =>
                    typeof n === 'number' ? (
                      <button
                        key={n}
                        onClick={() => setUserPage(n)}
                        aria-current={n === currentUserPage ? 'page' : undefined}
                        className={`min-w-[2rem] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          n === currentUserPage
                            ? 'bg-primary text-white border-primary' :'border-border bg-background text-foreground hover:bg-muted'
                        }`}
                      >
                        {n}
                      </button>
                    ) : (
                      <span key={n} className="px-1 text-xs text-muted-foreground">…</span>
                    ),
                  )}
                  <button
                    onClick={() => setUserPage(p => Math.min(totalUserPages, Math.min(p, totalUserPages) + 1))}
                    disabled={currentUserPage === totalUserPages}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-border bg-background text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                  </button>
                  <button
                    onClick={() => setUserPage(totalUserPages)}
                    disabled={currentUserPage === totalUserPages}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-border bg-background text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Last
                  </button>
                </nav>
              </div>
            )}
          </div>
        </div>
      </AppLayout>
    );
  }

  // Default view: Agent Performance (non-admin roles)
  return (
    <AppLayout currentPath="/agent-performance">
      {/* Toast */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className="px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600 pointer-events-auto">{t.msg}</div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        <BrandToggle />

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Agent Performance</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {brandView} · {isDeptFiltered ? `${userDepartment} department agents` : 'Full agent KPIs, metrics, performance & activity log'} · Live
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lastUpdated && (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs font-medium text-green-700">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                Live · {lastUpdated}
              </span>
            )}
            <button onClick={handleExportReport} className="btn-secondary text-xs gap-1.5">
              <Icon name="ArrowDownTrayIcon" size={15} />
              Export Report
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Resolved', value: String(totalResolved), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Avg CSAT', value: `${avgCsat}/5`, icon: 'StarIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Avg SLA Compliance', value: `${avgSla}%`, icon: 'ClockIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Agents Online', value: `${onlineCount}/${brandAgents.length}`, icon: 'UserGroupIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
          ].map(stat => (
            <div key={stat.label} className={`card border ${stat.color} p-4`}>
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                  <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                  <p className="text-xl font-bold text-foreground">{stat.value}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <div className="xl:col-span-3 card p-5">
            <h2 className="text-base font-semibold text-foreground mb-4">Ticket Volume by Agent — {brandView}{isDeptFiltered ? ` · ${userDepartment}` : ''}</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={barData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Assigned" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Resolved" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Open" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Escalated" fill="#ef4444" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="xl:col-span-2 card p-5">
            <h2 className="text-base font-semibold text-foreground mb-1">Agent Radar</h2>
            <p className="text-xs text-muted-foreground mb-3">Click an agent row to view their radar chart</p>
            {selectedAgent ? (
              <>
                <p className="text-sm font-semibold text-foreground mb-2">{selectedAgent.name}</p>
                <ResponsiveContainer width="100%" height={200}>
                  <RadarChart data={radarData}>
                    <PolarGrid />
                    <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9 }} />
                    <Radar name={selectedAgent.name} dataKey="value" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.3} />
                  </RadarChart>
                </ResponsiveContainer>
              </>
            ) : (
              <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">
                Select an agent to view radar
              </div>
            )}
          </div>
        </div>

        {/* Agent Table */}
        <div className="card border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">{filtered.length} agents · {brandView}{isDeptFiltered ? ` · ${userDepartment}` : ''}</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Status</option>
                <option value="online">Online</option>
                <option value="busy">Busy</option>
                <option value="offline">Offline</option>
              </select>
              <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="resolved">Sort: Resolved</option>
                <option value="csat">Sort: CSAT</option>
                <option value="slaCompliance">Sort: SLA</option>
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search agents..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Agent</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assigned</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Resolved</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Open</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Escalated</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg Time</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">1st Response</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">CSAT</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">SLA %</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.length === 0 && (
                  <tr><td colSpan={10} className="px-4 py-8 text-center text-sm text-muted-foreground">No agents found{isDeptFiltered ? ` for ${userDepartment} department` : ` for ${brandView}`}</td></tr>
                )}
                {filtered.map(a => (
                  <tr
                    key={a.id}
                    onClick={() => setSelectedAgent(selectedAgent?.id === a.id ? null : a)}
                    className={`hover:bg-muted/40 transition-colors cursor-pointer ${selectedAgent?.id === a.id ? 'bg-blue-50/40' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                          <span className="text-primary text-xs font-bold">{a.name.split(' ').map(n => n[0]).join('')}</span>
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{a.name}</p>
                          <p className="text-xs text-muted-foreground">{a.role}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-purple-600">{a.assigned}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-green-600">{a.resolved}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      <span className={a.open > 10 ? 'text-red-600' : 'text-foreground'}>{a.open}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      <span className={a.escalated >= 4 ? 'text-red-600' : a.escalated >= 2 ? 'text-amber-600' : 'text-green-600'}>{a.escalated}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{a.avgTime}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{a.firstResponse}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Icon name="StarIcon" size={12} className="text-amber-500" variant="solid" />
                        <span className={`font-semibold tabular-nums ${a.csat >= 4.5 ? 'text-green-600' : a.csat >= 4.0 ? 'text-foreground' : 'text-amber-600'}`}>{a.csat.toFixed(1)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-semibold tabular-nums ${a.slaCompliance >= 95 ? 'text-green-600' : a.slaCompliance >= 85 ? 'text-foreground' : 'text-amber-600'}`}>{a.slaCompliance}%</span>
                    </td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <div className="relative group">
                        <span className={`badge cursor-pointer ${statusBadge[a.status]}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusDot[a.status]} inline-block mr-1`} />
                          {statusLabel[a.status]}
                        </span>
                        <div className="absolute left-0 top-full mt-1 w-32 bg-card border border-border rounded-lg shadow-lg z-20 overflow-hidden hidden group-hover:block">
                          {(['online', 'busy', 'offline'] as AgentStatus[]).map(s => (
                            <button key={s} onClick={() => changeAgentStatus(a.id, s)}
                              className={`w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-muted transition-colors ${a.status === s ? 'bg-muted font-semibold' : ''}`}>
                              <span className={`w-2 h-2 rounded-full ${statusDot[s]}`} />
                              {statusLabel[s]}
                            </button>
                          ))}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Activity Log Section */}
        <div className="card border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Activity Log</h2>
              <p className="text-xs text-muted-foreground mt-0.5">All CRM activities in chronological order — live updates</p>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-xs font-medium text-green-700">Live</span>
            </div>
          </div>

          <div className="p-4 border-b border-border">
            <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
              {Object.entries(typeLabels).map(([type, label]) => {
                const count = activities.filter(a => a.type === type).length;
                return (
                  <button key={type} onClick={() => setActFilterType(actFilterType === type ? 'All' : type)}
                    className={`card border p-3 text-center transition-all hover:shadow-sm ${actFilterType === type ? 'border-primary bg-primary/5' : 'border-border'}`}>
                    <p className="text-lg font-bold text-foreground">{count}</p>
                    <p className="text-xs text-muted-foreground">{label}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">{filteredActivities.length} activities</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={actFilterType} onChange={e => setActFilterType(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Types</option>
                {Object.entries(typeLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search activities..." value={actSearch} onChange={e => setActSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-48" />
              </div>
              {(actFilterType !== 'All' || actSearch) && (
                <button onClick={() => { setActFilterType('All'); setActSearch(''); }} className="text-xs text-primary font-medium hover:underline">Clear</button>
              )}
            </div>
          </div>

          <div className="divide-y divide-border max-h-96 overflow-y-auto">
            {filteredActivities.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">No activities found</div>
            )}
            {filteredActivities.map((a) => (
              <div key={a.id} className="flex gap-4 px-4 py-4 hover:bg-muted/30 transition-colors">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${typeColors[a.type]}`}>
                  <Icon name={a.icon as Parameters<typeof Icon>[0]['name']} size={16} className={a.color} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-foreground leading-snug">{a.message}</p>
                    <span className={`badge flex-shrink-0 ${typeBadge[a.type]}`}>{typeLabels[a.type]}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <span className="text-primary text-xs font-bold">{a.actor.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
                    </div>
                    <span className="text-xs text-muted-foreground font-medium">{a.actor}</span>
                    <span className="w-1 h-1 rounded-full bg-border inline-block" />
                    <span className="text-xs text-muted-foreground">{a.time}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}