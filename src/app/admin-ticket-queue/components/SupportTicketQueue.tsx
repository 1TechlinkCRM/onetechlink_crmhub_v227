'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import {
  fetchTickets, fetchUserProfiles, assignTicketToAgent, fetchTicketHistory,
  fetchTicketNotes, subscribeToTickets, exportToCSV, addTicketHistory, TicketRow, normalizeTicketStatus,
} from '@/lib/supabase/crmService';
import { createClient } from '@/lib/supabase/client';
import { crmStore } from '@/lib/crmStore';

type QueueTicket = TicketRow & { category?: string | null };

interface AgentProfile { id: string; full_name: string }
interface Toast { id: number; msg: string; type: 'success' | 'error' }

const STATUSES = ['Open', 'In Progress', 'Escalated', 'Closed'];
const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'];
const PAGE_SIZE = 10;

const statusBadge: Record<string, string> = {
  Open: 'bg-blue-100 text-blue-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Escalated: 'bg-red-100 text-red-700',
  Resolved: 'bg-green-100 text-green-700',
  Closed: 'bg-slate-100 text-slate-600',
  Assigned: 'bg-purple-100 text-purple-700',
};

const priorityBadge: Record<string, string> = {
  Urgent: 'bg-red-100 text-red-700',
  High: 'bg-orange-100 text-orange-700',
  Medium: 'bg-amber-100 text-amber-700',
  Low: 'bg-slate-100 text-slate-600',
};

const historyColors: Record<string, string> = {
  system: 'bg-slate-100 text-slate-500',
  assign: 'bg-blue-100 text-blue-600',
  status: 'bg-amber-100 text-amber-600',
  note: 'bg-purple-100 text-purple-600',
  escalate: 'bg-red-100 text-red-600',
  priority: 'bg-orange-100 text-orange-600',
};

function isClosed(t: QueueTicket) {
  return normalizeTicketStatus(t.status) === 'Closed';
}

function categoryOf(t: QueueTicket) {
  return t.category || t.ticket_type || 'Uncategorised';
}

function fmt(date?: string | null) {
  if (!date) return '—';
  return new Date(date).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  });
}

export default function SupportTicketQueue() {
  const [tickets, setTickets] = useState<QueueTicket[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date(0));
  const [toasts, setToasts] = useState<Toast[]>([]);

  const [search, setSearch] = useState('');
  const [fStatus, setFStatus] = useState('All');
  const [fPriority, setFPriority] = useState('All');
  const [fAgent, setFAgent] = useState('All');
  const [fCategory, setFCategory] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<QueueTicket | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [agentPick, setAgentPick] = useState('');
  const [statusPick, setStatusPick] = useState('');
  const [priorityPick, setPriorityPick] = useState('');
  const [escalateReason, setEscalateReason] = useState('');
  const [busy, setBusy] = useState(false);

  function toast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  const load = useCallback(async () => {
    const [t, a] = await Promise.all([fetchTickets({}), fetchUserProfiles('Customer Support')]);
    setTickets((t || []) as QueueTicket[]);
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
    const resync = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    const poll = setInterval(resync, 30000);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
      clearInterval(poll);
    };
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(tickets.map(categoryOf))).sort(),
    [tickets],
  );

  const isOverdue = useCallback(
    (t: QueueTicket) => !isClosed(t) && !!t.sla_deadline && new Date(t.sla_deadline) < now,
    [now],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : null;
    return tickets.filter(t => {
      if (fStatus !== 'All' && normalizeTicketStatus(t.status) !== fStatus) return false;
      if (fPriority !== 'All' && t.priority !== fPriority) return false;
      if (fCategory !== 'All' && categoryOf(t) !== fCategory) return false;
      if (fAgent === 'Unassigned' && t.assigned_to) return false;
      if (fAgent !== 'All' && fAgent !== 'Unassigned' && t.assigned_to !== fAgent) return false;
      const created = new Date(t.created_at).getTime();
      if (from !== null && created < from) return false;
      if (to !== null && created > to) return false;
      if (q) {
        const hay = `${t.ticket_number} ${t.subject} ${t.contact_name} ${t.company || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, search, fStatus, fPriority, fCategory, fAgent, dateFrom, dateTo]);

  useEffect(() => { setPage(1); }, [search, fStatus, fPriority, fCategory, fAgent, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const stats = useMemo(() => ({
    all: tickets.length,
    overdue: tickets.filter(isOverdue).length,
    urgent: tickets.filter(t => t.priority === 'Urgent' && !isClosed(t)).length,
    escalated: tickets.filter(t => normalizeTicketStatus(t.status) === 'Escalated').length,
    unassigned: tickets.filter(t => !t.assigned_to && !isClosed(t)).length,
  }), [tickets, isOverdue]);

  async function actor() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return {
      id: user?.id || '',
      name: crmStore.currentUser.name || user?.email || 'Head of Customer Support',
    };
  }

  async function refreshDetail(t: QueueTicket) {
    const [h, n] = await Promise.all([fetchTicketHistory(t.id), fetchTicketNotes(t.id)]);
    setHistory(h || []);
    setNotes(n || []);
  }

  async function openTicket(t: QueueTicket) {
    setSelected(t);
    setAgentPick(t.assigned_to || '');
    setStatusPick(normalizeTicketStatus(t.status));
    setPriorityPick(t.priority);
    setEscalateReason('');
    setHistory([]);
    setNotes([]);
    await refreshDetail(t);
  }

  async function afterChange(ticketId: string, patch: Partial<QueueTicket>) {
    setTickets(prev => prev.map(x => (x.id === ticketId ? { ...x, ...patch } : x)));
    setSelected(prev => (prev && prev.id === ticketId ? { ...prev, ...patch } : prev));
    const current = tickets.find(x => x.id === ticketId);
    if (current) await refreshDetail({ ...current, ...patch });
    load();
  }

  async function handleAssign() {
    if (!selected || !agentPick) return;
    setBusy(true);
    const a = await actor();
    const agentName = agents.find(x => x.id === agentPick)?.full_name || 'agent';
    const reassign = !!selected.assigned_to;
    const ok = await assignTicketToAgent(selected.id, agentPick, a.id || null);
    if (ok) {
      await addTicketHistory(
        selected.id, a.id, a.name,
        `Ticket ${reassign ? 'reassigned' : 'assigned'} to ${agentName} by ${a.name}`, 'assign',
      );
      toast(`${selected.ticket_number} ${reassign ? 'reassigned' : 'assigned'} to ${agentName}`);
      await afterChange(selected.id, {
        assigned_to: agentPick,
        assigned_by: a.id || undefined,
        assigned_at: new Date().toISOString(),
        status: reassign && agentPick === selected.assigned_to ? selected.status : 'Open',
        assigned_to_profile: { full_name: agentName, role: 'Customer Support' },
      });
      setStatusPick(reassign && agentPick === selected.assigned_to ? selected.status : 'Open');
    } else {
      toast('Assignment failed', 'error');
    }
    setBusy(false);
  }

  async function handleStatus() {
    if (!selected || !statusPick || statusPick === selected.status) return;
    setBusy(true);
    const a = await actor();
    const supabase = createClient();
    const { error } = await supabase.from('tickets').update({ status: statusPick }).eq('id', selected.id);
    if (!error) {
      await addTicketHistory(
        selected.id, a.id, a.name,
        `Status changed from ${selected.status} to ${statusPick} by ${a.name}`, 'status',
      );
      toast(`Status updated to ${statusPick}`);
      await afterChange(selected.id, { status: statusPick });
    } else {
      toast('Status update failed', 'error');
    }
    setBusy(false);
  }

  async function handlePriority() {
    if (!selected || !priorityPick || priorityPick === selected.priority) return;
    setBusy(true);
    const a = await actor();
    const supabase = createClient();
    const { error } = await supabase.from('tickets').update({ priority: priorityPick }).eq('id', selected.id);
    if (!error) {
      await addTicketHistory(
        selected.id, a.id, a.name,
        `Priority changed from ${selected.priority} to ${priorityPick} by ${a.name}`, 'priority',
      );
      toast(`Priority updated to ${priorityPick}`);
      await afterChange(selected.id, { priority: priorityPick });
    } else {
      toast('Priority update failed', 'error');
    }
    setBusy(false);
  }

  async function handleEscalate() {
    if (!selected || selected.status === 'Escalated') return;
    setBusy(true);
    const a = await actor();
    const supabase = createClient();
    const { error } = await supabase.from('tickets').update({ status: 'Escalated' }).eq('id', selected.id);
    if (!error) {
      const reason = escalateReason.trim();
      await addTicketHistory(
        selected.id, a.id, a.name,
        `Complaint escalated by ${a.name}${reason ? ` — ${reason}` : ''}`, 'escalate',
      );
      toast(`${selected.ticket_number} escalated`);
      setStatusPick('Escalated');
      setEscalateReason('');
      await afterChange(selected.id, { status: 'Escalated' });
    } else {
      toast('Escalation failed', 'error');
    }
    setBusy(false);
  }

  function handleExport() {
    exportToCSV(
      filtered.map(t => ({
        'Ticket ID': t.ticket_number,
        Customer: t.contact_name,
        Company: t.company || '',
        Subject: t.subject,
        Category: categoryOf(t),
        Priority: t.priority,
        Status: t.status,
        'Assigned Agent': t.assigned_to_profile?.full_name || 'Unassigned',
        'Date Created': t.created_at ? new Date(t.created_at).toISOString() : '',
        'Last Updated': t.updated_at ? new Date(t.updated_at).toISOString() : '',
        'SLA Deadline': t.sla_deadline ? new Date(t.sla_deadline).toISOString() : '',
        Overdue: isOverdue(t) ? 'Yes' : 'No',
      })),
      'admin_ticket_queue',
    );
    toast('Export downloaded');
  }

  const hasFilters = search || fStatus !== 'All' || fPriority !== 'All' || fAgent !== 'All'
    || fCategory !== 'All' || dateFrom || dateTo;

  function clearFilters() {
    setSearch(''); setFStatus('All'); setFPriority('All'); setFAgent('All');
    setFCategory('All'); setDateFrom(''); setDateTo('');
  }

  const selectCls = 'text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary';

  return (
    <>
      <div className="fixed top-4 right-4 z-[60] space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : 'bg-red-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Admin Ticket Queue</h1>
              {live && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              All team tickets — assign, reprioritise, escalate and review history
            </p>
          </div>
          <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
            <Icon name="ArrowDownTrayIcon" size={15} />
            Export CSV
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            { label: 'All Tickets', value: stats.all, tone: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Overdue', value: stats.overdue, tone: 'bg-rose-50 border-rose-200 text-rose-700' },
            { label: 'Urgent', value: stats.urgent, tone: 'bg-red-50 border-red-200 text-red-700' },
            { label: 'Escalated', value: stats.escalated, tone: 'bg-orange-50 border-orange-200 text-orange-700' },
            { label: 'Unassigned', value: stats.unassigned, tone: 'bg-slate-50 border-slate-200 text-slate-700' },
          ].map(s => (
            <div key={s.label} className={`card border p-4 ${s.tone}`}>
              <p className="text-xs font-medium opacity-80">{s.label}</p>
              <p className="text-2xl font-bold mt-0.5">{loading ? '—' : s.value}</p>
            </div>
          ))}
        </div>

        <div className="card border border-border">
          <div className="p-4 border-b border-border space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search ticket, customer, subject…"
                className={`${selectCls} min-w-[220px]`} />
              <select value={fStatus} onChange={e => setFStatus(e.target.value)} className={selectCls}>
                <option value="All">All Status</option>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <select value={fPriority} onChange={e => setFPriority(e.target.value)} className={selectCls}>
                <option value="All">All Priority</option>
                {PRIORITIES.map(s => <option key={s}>{s}</option>)}
              </select>
              <select value={fCategory} onChange={e => setFCategory(e.target.value)} className={selectCls}>
                <option value="All">All Categories</option>
                {categories.map(c => <option key={c}>{c}</option>)}
              </select>
              <select value={fAgent} onChange={e => setFAgent(e.target.value)} className={selectCls}>
                <option value="All">All Agents</option>
                <option value="Unassigned">Unassigned</option>
                {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
              </select>
              <div className="flex items-center gap-1.5">
                <label className="text-xs text-muted-foreground">From</label>
                <input type="date" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)} className={selectCls} />
              </div>
              <div className="flex items-center gap-1.5">
                <label className="text-xs text-muted-foreground">To</label>
                <input type="date" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)} className={selectCls} />
              </div>
              {hasFilters && <button onClick={clearFilters} className="btn-ghost text-xs">Clear filters</button>}
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span>{filtered.length} of {tickets.length} tickets</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-200" /> Overdue</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-200" /> Urgent</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-orange-200" /> Escalated</span>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading tickets...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    {['Ticket ID', 'Customer', 'Subject', 'Category', 'Priority', 'Status', 'Assigned Agent', 'Created', 'Last Updated', 'SLA Deadline', ''].map(h => (
                      <th key={h || 'actions'} className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pageRows.length === 0 && (
                    <tr><td colSpan={11} className="px-4 py-10 text-center text-sm text-muted-foreground">No tickets match these filters</td></tr>
                  )}
                  {pageRows.map(t => {
                    const overdue = isOverdue(t);
                    const urgent = t.priority === 'Urgent' && !isClosed(t);
                    const escalated = t.status === 'Escalated';
                    const rowTone = overdue ? 'bg-rose-50/60' : escalated ? 'bg-orange-50/60' : urgent ? 'bg-red-50/50' : '';
                    const edge = overdue ? 'border-l-4 border-l-rose-500' : escalated ? 'border-l-4 border-l-orange-500' : urgent ? 'border-l-4 border-l-red-400' : 'border-l-4 border-l-transparent';
                    return (
                      <tr key={t.id} className={`hover:bg-muted/30 transition-colors ${rowTone} ${edge}`}>
                        <td className="px-3 py-3 font-mono text-xs font-semibold text-primary whitespace-nowrap">{t.ticket_number}</td>
                        <td className="px-3 py-3">
                          <div className="text-sm font-medium text-foreground">{t.contact_name}</div>
                          <div className="text-xs text-muted-foreground">{t.company || '—'}</div>
                        </td>
                        <td className="px-3 py-3 max-w-[220px]"><span className="block truncate text-foreground" title={t.subject}>{t.subject}</span></td>
                        <td className="px-3 py-3 text-xs text-muted-foreground whitespace-nowrap">{categoryOf(t)}</td>
                        <td className="px-3 py-3"><span className={`badge ${priorityBadge[t.priority] || ''} text-xs`}>{t.priority}</span></td>
                        <td className="px-3 py-3">
                          <span className={`badge ${statusBadge[t.status] || ''} text-xs`}>{t.status}</span>
                          {overdue && <span className="badge bg-rose-100 text-rose-700 text-xs ml-1">Overdue</span>}
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                          {t.assigned_to_profile?.full_name || <span className="badge bg-slate-100 text-slate-600 text-xs">Unassigned</span>}
                        </td>
                        <td className="px-3 py-3 text-xs text-muted-foreground whitespace-nowrap">{fmt(t.created_at)}</td>
                        <td className="px-3 py-3 text-xs text-muted-foreground whitespace-nowrap">{fmt(t.updated_at)}</td>
                        <td className={`px-3 py-3 text-xs whitespace-nowrap ${overdue ? 'text-rose-600 font-semibold' : 'text-muted-foreground'}`}>{fmt(t.sla_deadline)}</td>
                        <td className="px-3 py-3">
                          <button onClick={() => openTicket(t)} className="btn-secondary text-xs gap-1 py-1.5 px-2.5 whitespace-nowrap">
                            <Icon name="EyeIcon" size={13} />
                            Manage
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {filtered.length > PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border text-xs text-muted-foreground">
              <span>Page {safePage} of {totalPages}</span>
              <div className="flex items-center gap-2">
                <button disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} className="btn-secondary text-xs py-1 px-2.5 disabled:opacity-50">Previous</button>
                <button disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)} className="btn-secondary text-xs py-1 px-2.5 disabled:opacity-50">Next</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {selected && (
        <>
          <div className="fixed inset-0 bg-foreground/20 z-40" onClick={() => setSelected(null)} />
          <div className="fixed right-0 top-0 h-full w-full max-w-lg bg-card border-l border-border shadow-xl z-50 flex flex-col">
            <div className="flex items-start justify-between px-5 py-4 border-b border-border flex-shrink-0">
              <div>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-mono text-sm font-bold text-primary">{selected.ticket_number}</span>
                  <span className={`badge ${priorityBadge[selected.priority] || ''} text-xs`}>{selected.priority}</span>
                  <span className={`badge ${statusBadge[selected.status] || ''} text-xs`}>{selected.status}</span>
                  {isOverdue(selected) && <span className="badge bg-rose-100 text-rose-700 text-xs">Overdue</span>}
                </div>
                <p className="text-sm font-semibold text-foreground leading-snug max-w-sm">{selected.subject}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {selected.contact_name}{selected.company ? ` · ${selected.company}` : ''} · {categoryOf(selected)}
                </p>
              </div>
              <button onClick={() => setSelected(null)} className="btn-ghost p-1.5 flex-shrink-0">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="card p-4 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {selected.assigned_to ? 'Reassign agent' : 'Assign agent'}
                </p>
                <select value={agentPick} onChange={e => setAgentPick(e.target.value)} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                  <option value="">— Select agent —</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
                <button onClick={handleAssign} disabled={busy || !agentPick || agentPick === selected.assigned_to}
                  className="w-full btn-primary text-sm gap-1.5 disabled:opacity-50">
                  <Icon name="UserPlusIcon" size={15} />
                  {selected.assigned_to ? 'Reassign' : 'Assign'}
                </button>
              </div>

              <div className="card p-4 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status & priority</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <select value={statusPick} onChange={e => setStatusPick(e.target.value)} className="w-full px-2 py-2 text-sm border border-border rounded-lg bg-background">
                      {STATUSES.map(s => <option key={s}>{s}</option>)}
                    </select>
                    <button onClick={handleStatus} disabled={busy || statusPick === selected.status} className="w-full btn-secondary text-xs disabled:opacity-50">Update status</button>
                  </div>
                  <div className="space-y-2">
                    <select value={priorityPick} onChange={e => setPriorityPick(e.target.value)} className="w-full px-2 py-2 text-sm border border-border rounded-lg bg-background">
                      {PRIORITIES.map(s => <option key={s}>{s}</option>)}
                    </select>
                    <button onClick={handlePriority} disabled={busy || priorityPick === selected.priority} className="w-full btn-secondary text-xs disabled:opacity-50">Update priority</button>
                  </div>
                </div>
              </div>

              <div className="card p-4 space-y-3 border border-orange-200 bg-orange-50/40">
                <p className="text-xs font-semibold text-orange-700 uppercase tracking-wider">Escalate complaint</p>
                <textarea value={escalateReason} onChange={e => setEscalateReason(e.target.value)} rows={2}
                  placeholder="Reason for escalation (optional)"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                <button onClick={handleEscalate} disabled={busy || selected.status === 'Escalated'}
                  className="w-full btn-secondary text-sm gap-1.5 border-orange-300 text-orange-700 hover:bg-orange-50 disabled:opacity-50">
                  <Icon name="ArrowUpCircleIcon" size={15} />
                  {selected.status === 'Escalated' ? 'Already escalated' : 'Escalate ticket'}
                </button>
              </div>

              <div className="card p-4 text-xs space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Details</p>
                <div className="flex justify-between"><span className="text-muted-foreground">Assigned agent</span><span>{selected.assigned_to_profile?.full_name || 'Unassigned'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span>{fmt(selected.created_at)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Last updated</span><span>{fmt(selected.updated_at)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">SLA deadline</span><span>{fmt(selected.sla_deadline)}</span></div>
              </div>

              <div className="card p-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Ticket history</p>
                {history.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No history recorded yet.</p>
                ) : (
                  <div className="relative">
                    <div className="absolute left-3.5 top-0 bottom-0 w-px bg-border" />
                    <div className="space-y-3">
                      {history.map((h: any) => (
                        <div key={h.id} className="flex gap-3 relative">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 z-10 ${historyColors[h.history_type] || 'bg-gray-100 text-gray-500'}`}>
                            <Icon name="ClockIcon" size={12} />
                          </div>
                          <div className="flex-1 min-w-0 pt-0.5">
                            <p className="text-xs text-foreground leading-snug">{h.action}</p>
                            <p className="text-xs text-muted-foreground mt-1">{h.actor_name} · {fmt(h.created_at)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {notes.length > 0 && (
                <div className="card p-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Notes & replies</p>
                  <div className="space-y-3">
                    {notes.map((n: any) => (
                      <div key={n.id} className="p-3 rounded-lg bg-purple-50 border border-purple-100">
                        <p className="text-xs text-foreground leading-snug whitespace-pre-wrap">{n.content}</p>
                        <p className="text-xs text-muted-foreground mt-1.5">{n.author_name} · {fmt(n.created_at)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
