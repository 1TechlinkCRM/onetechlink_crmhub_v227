'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import TicketDetailDrawer from './TicketDetailDrawer';
import { crmStore } from '@/lib/crmStore';
import { fetchTickets, fetchUserProfiles, transferTicketToAdmin, assignTicketToAgent, addTicketHistory, subscribeToTicketActivity, TicketRow, fetchChatSessions, ChatSessionRow, ticketRecencyTime, normalizeTicketStatus, ticketSlaMinutesLeft, isTicketSlaBreached, isTicketSlaMet } from '@/lib/supabase/crmService';

type SortField = 'ticket_number' | 'contact_name' | 'priority' | 'status' | 'created_at' | 'sla_minutes_left' | 'recent';
type SortDir = 'asc' | 'desc';

const priorityOrder: Record<string, number> = { Urgent: 4, High: 3, Medium: 2, Low: 1 };
const statusOrder: Record<string, number> = { Escalated: 5, Open: 4, 'In Progress': 3, Closed: 1 };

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
  // Legacy fallbacks
  Resolved: 'bg-slate-100 text-slate-600',
  Assigned: 'bg-amber-100 text-amber-700',
};

const channelIcon: Record<string, string> = {
  WhatsApp: 'ChatBubbleLeftIcon',
  Email: 'EnvelopeIcon',
  App: 'DevicePhoneMobileIcon',
  Instagram: 'CameraIcon',
  Phone: 'PhoneIcon',
  Website: 'GlobeAltIcon',
  'X (Twitter)': 'ChatBubbleOvalLeftEllipsisIcon',
  'Social Media': 'ShareIcon',
};

const typeBadge: Record<string, string> = {
  Complaint: 'bg-red-50 text-red-600',
  Inquiry: 'bg-blue-50 text-blue-600',
  Request: 'bg-purple-50 text-purple-600',
};

// Status filter options — "Resolved" and "Assigned" removed
const STATUS_FILTER_OPTIONS = ['All', 'Open', 'In Progress', 'Escalated', 'Closed'];

function SlaCell({ minutes, status, breached, met }: { minutes: number; status: string; breached: boolean; met?: boolean }) {
  if (met) return <span className="badge bg-green-50 text-green-700 text-xs">Met</span>;
  if (breached) {
    return (
      <span className="badge bg-red-100 text-red-700 text-xs gap-1 border border-red-200">
        <Icon name="ExclamationCircleIcon" size={11} />Breached
      </span>
    );
  }
  if (status === 'Closed') return <span className="badge bg-green-50 text-green-700 text-xs">Met</span>;
  if (minutes < 60) return <span className="badge bg-red-50 text-red-600 text-xs">{minutes}m left</span>;
  if (minutes < 240) return <span className="badge bg-amber-50 text-amber-700 text-xs">{Math.floor(minutes / 60)}h {minutes % 60}m</span>;
  return <span className="text-xs text-muted-foreground tabular-nums">{Math.floor(minutes / 60)}h {minutes % 60}m left</span>;
}

interface Toast { id: number; msg: string; type: 'success' | 'error' | 'info' | 'warning' }

interface TicketTableSectionProps {
  brandView?: '1Tech Academy' | 'Qwikkie';
}

export default function TicketTableSection({ brandView = '1Tech Academy' }: TicketTableSectionProps) {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [convertedChatTickets, setConvertedChatTickets] = useState<string[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterPriority, setFilterPriority] = useState('All');
  const [filterChannel, setFilterChannel] = useState('All');
  const [filterType, setFilterType] = useState('All');
  const [filterOwner, setFilterOwner] = useState('All');
  const [filterAssignment, setFilterAssignment] = useState('All');
  const [sortField, setSortField] = useState<SortField>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(8);
  const [drawerTicket, setDrawerTicket] = useState<TicketRow | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [assignModal, setAssignModal] = useState<{ ticket: TicketRow; mode: 'transfer' | 'assign' } | null>(null);
  const [selectedAgent, setSelectedAgent] = useState('');
  const currentUser = crmStore.currentUser;
  const [myUserId, setMyUserId] = useState<string | null>(currentUser.id || null);
  const [nowMs, setNowMs] = useState(0);

  // Live clock so SLA countdowns and breach flags update in real time
  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    (async () => {
      const { createClient: cc } = await import('@/lib/supabase/client');
      const { data } = await cc().auth.getUser();
      if (active && data.user) setMyUserId(data.user.id);
    })();
    return () => { active = false; };
  }, []);

  const isQwikkieSupport = currentUser.role === 'Customer Support' && brandView === 'Qwikkie';
  const is1TechSupport = currentUser.role === 'Customer Support' && brandView === '1Tech Academy';
  const isAdmin = currentUser.role === 'CRM Admin';
  const isHeadCS = currentUser.role === 'Head of Customer Support';
  const canManageTickets = isAdmin || isHeadCS;
  // Dim tickets that don't belong to the logged-in support agent (agents only)
  const isAgentView = currentUser.role === 'Customer Support';
  const isMine = (t: TicketRow) => {
    if (!t.assigned_to) return false;
    if (myUserId && t.assigned_to === myUserId) return true;
    const n = (t.assigned_to_profile?.full_name || '').trim().toLowerCase();
    return !!n && n === (currentUser.name || '').trim().toLowerCase();
  };

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  const loadSeqRef = useRef(0);
  const chatLoadedRef = useRef(false);
  const agentsLoadedRef = useRef(false);

  const loadData = useCallback(async (silent = false) => {
    const seq = ++loadSeqRef.current;
    if (!silent) setLoading(true);
    // Agents and chat sessions change rarely: fetch them once, not on every refresh
    const needAgents = !agentsLoadedRef.current;
    const needChats = !chatLoadedRef.current;
    const [ticketsData, agentsData, chatData] = await Promise.all([
      fetchTickets({
        brand: brandView,
      }),
      needAgents ? fetchUserProfiles('Customer Support') : Promise.resolve(null),
      needChats ? fetchChatSessions() : Promise.resolve(null),
    ]);
    // Ignore stale responses so older data never overwrites newer data
    if (seq !== loadSeqRef.current) return;
    setTickets(ticketsData);
    if (agentsData) {
      setAgents(agentsData);
      agentsLoadedRef.current = true;
    }
    if (chatData) {
      // Collect ticket IDs that came from live chat conversions
      const chatTicketIds = chatData
        .filter((s: ChatSessionRow) => s.converted_to_ticket && s.ticket_id)
        .map((s: ChatSessionRow) => s.ticket_id as string);
      setConvertedChatTickets(chatTicketIds);
      chatLoadedRef.current = true;
    }
    if (!silent) setLoading(false);
  }, [brandView]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const unsub = subscribeToTicketActivity(() => {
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

  const filtered = useMemo(() => {
    return tickets.filter(t => {
      // Support agents only see the tickets assigned to them
      if (isAgentView && !isMine(t)) return false;
      if (search && !t.ticket_number.toLowerCase().includes(search.toLowerCase()) &&
          !t.contact_name.toLowerCase().includes(search.toLowerCase()) &&
          !t.subject.toLowerCase().includes(search.toLowerCase())) return false;
      if (filterStatus !== 'All' && normalizeTicketStatus(t.status) !== filterStatus) return false;
      if (filterPriority !== 'All' && t.priority !== filterPriority) return false;
      if (filterChannel !== 'All' && t.channel !== filterChannel) return false;
      if (filterType !== 'All' && t.ticket_type !== filterType) return false;
      if (filterOwner === 'Mine' && !isMine(t)) return false;
      if (filterOwner === 'Others' && (!t.assigned_to || isMine(t))) return false;
      if (isHeadCS && filterAssignment === 'Assigned' && !t.assigned_to) return false;
      if (isHeadCS && filterAssignment === 'Unassigned' && !!t.assigned_to) return false;
      return true;
    }).sort((a, b) => {
      let cmp = 0;
      if (sortField === 'ticket_number') cmp = a.ticket_number.localeCompare(b.ticket_number);
      else if (sortField === 'contact_name') cmp = a.contact_name.localeCompare(b.contact_name);
      else if (sortField === 'priority') cmp = priorityOrder[a.priority] - priorityOrder[b.priority];
      else if (sortField === 'status') cmp = (statusOrder[a.status] || 0) - (statusOrder[b.status] || 0);
      else if (sortField === 'sla_minutes_left') cmp = ticketSlaMinutesLeft(a, nowMs || Date.now()) - ticketSlaMinutesLeft(b, nowMs || Date.now());
      else if (sortField === 'recent') cmp = ticketRecencyTime(a) - ticketRecencyTime(b);
      else if (sortField === 'created_at') cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [tickets, search, filterStatus, filterPriority, filterChannel, filterType, filterOwner, filterAssignment, sortField, sortDir, myUserId, isAgentView, nowMs]);

  function handleExport() {
    if (filtered.length === 0) {
      addToast('No tickets to export', 'warning');
      return;
    }
    const rows = filtered.map(t => ({
      'Ticket ID': t.ticket_number,
      Subject: t.subject,
      Contact: t.contact_name,
      Company: t.company || '—',
      Type: t.ticket_type,
      Channel: t.channel,
      Priority: t.priority,
      Status: t.status,
      Source: t.ticket_source,
      'Created By': t.transferred_by_profile?.full_name || '—',
      'Assigned By': t.assigned_by_profile?.full_name || '—',
      'Assigned To': t.assigned_to_profile?.full_name || 'Unassigned',
      'Assigned At': t.assigned_at ? new Date(t.assigned_at).toLocaleString() : '—',
      'SLA Minutes Left': ticketSlaMinutesLeft(t),
      'SLA Breached': isTicketSlaBreached(t) ? 'Yes' : 'No',
      Created: new Date(t.created_at).toLocaleString(),
    }));

    const headers = Object.keys(rows[0]);
    const csvContent = [
      headers.join(','),
      ...rows.map(row =>
        headers.map(h => {
          const val = (row as Record<string, unknown>)[h];
          const str = val === null || val === undefined ? '' : String(val);
          return str.includes(',') || str.includes('"') || str.includes('\n')
            ? `"${str.replace(/"/g, '""')}"`
            : str;
        }).join(',')
      ),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `tickets_report_${brandView.replace(' ', '_')}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast(`Exported ${rows.length} ticket${rows.length !== 1 ? 's' : ''} to CSV`);
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paginated = filtered.slice((currentPage - 1) * perPage, currentPage * perPage);

  function toggleSort(field: SortField) {
    if (sortField === field) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  }

  function toggleSelect(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === paginated.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(paginated.map(t => t.id)));
  }

  async function handleTransferToAdmin(ticket: TicketRow) {
    const ok = await transferTicketToAdmin(ticket.id, ticket.created_by || '');
    if (ok) { addToast(`Ticket ${ticket.ticket_number} transferred to Admin`); loadData(); }
    else addToast('Transfer failed', 'error');
    setAssignModal(null);
  }

  async function handleAssignToAgent(ticket: TicketRow) {
    if (!selectedAgent) return;
    const { createClient: cc } = await import('@/lib/supabase/client');
    const { data: { user } } = await cc().auth.getUser();
    const actorId = user?.id || '';
    const actorName = currentUser.name || user?.email || 'Head of Support';
    const agentName = agents.find(a => a.id === selectedAgent)?.full_name || 'agent';
    const reassign = !!ticket.assigned_to;
    const ok = await assignTicketToAgent(ticket.id, selectedAgent, actorId || null);
    if (ok) {
      await addTicketHistory(
        ticket.id, actorId, actorName,
        `Ticket ${reassign ? 'reassigned' : 'assigned'} to ${agentName} by ${actorName}`, 'assign',
      );
      addToast(`Ticket ${ticket.ticket_number} ${reassign ? 'reassigned' : 'assigned'} to ${agentName}`);
      loadData(true);
    }
    else addToast('Assignment failed', 'error');
    setAssignModal(null);
    setSelectedAgent('');
  }

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <Icon name="ChevronUpDownIcon" size={13} className="text-muted-foreground ml-0.5" />;
    return sortDir === 'asc'
      ? <Icon name="ChevronUpIcon" size={13} className="text-primary ml-0.5" />
      : <Icon name="ChevronDownIcon" size={13} className="text-primary ml-0.5" />;
  };

  return (
    <div className="space-y-3">
      {/* Toast */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : t.type === 'warning' ? 'bg-amber-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      {/* Live indicator + Export */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {liveIndicator && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              Live update
            </span>
          )}
        </div>
        <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
          <Icon name="ArrowDownTrayIcon" size={14} />
          Export CSV
        </button>
      </div>

      {/* Filters */}
      <div className="card p-3">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-48">
            <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input type="text" placeholder="Search by ticket ID, contact, or subject…" value={search}
              onChange={e => { setSearch(e.target.value); setCurrentPage(1); }}
              className="input-field pl-9 py-2 text-sm" />
          </div>
          {[
            { label: 'Status', value: filterStatus, setter: setFilterStatus, options: STATUS_FILTER_OPTIONS },
            { label: 'Priority', value: filterPriority, setter: setFilterPriority, options: ['All', 'Urgent', 'High', 'Medium', 'Low'] },
            { label: 'Channel', value: filterChannel, setter: setFilterChannel, options: ['All', 'WhatsApp', 'Email', 'App', 'Instagram', 'Phone', 'Website', 'X (Twitter)', 'Social Media'] },
            { label: 'Type', value: filterType, setter: setFilterType, options: ['All', 'Complaint', 'Inquiry', 'Request'] },
          ].map(f => (
            <select key={f.label} value={f.value} onChange={e => { f.setter(e.target.value); setCurrentPage(1); }}
              className="input-field py-2 text-sm w-auto pr-8 cursor-pointer" style={{ minWidth: '120px' }}>
              {f.options.map(o => <option key={o} value={o}>{o === 'All' ? `${f.label}: All` : o}</option>)}
            </select>
          ))}
          {!isHeadCS && !isAgentView && (
            <select value={filterOwner} onChange={e => { setFilterOwner(e.target.value); setCurrentPage(1); }}
              className="input-field py-2 text-sm w-auto pr-8 cursor-pointer" style={{ minWidth: '150px' }}>
              <option value="All">Owner: All Tickets</option>
              <option value="Mine">Assigned to me</option>
              <option value="Others">Other agents' tickets</option>
            </select>
          )}
          {isHeadCS && (
            <select value={filterAssignment} onChange={e => { setFilterAssignment(e.target.value); setCurrentPage(1); }}
              className="input-field py-2 text-sm w-auto pr-8 cursor-pointer" style={{ minWidth: '150px' }}>
              <option value="All">Assignment: All</option>
              <option value="Assigned">Assigned tickets</option>
              <option value="Unassigned">Unassigned tickets</option>
            </select>
          )}
          <span className="text-xs text-muted-foreground ml-auto whitespace-nowrap">{filtered.length} ticket{filtered.length !== 1 ? 's' : ''}</span>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-primary/5 border border-primary/20 rounded-xl">
          <span className="text-sm font-semibold text-primary">{selectedIds.size} selected</span>
          <div className="flex items-center gap-2 ml-2">
            <button onClick={() => { addToast(`${selectedIds.size} ticket(s) assigned to queue`); setSelectedIds(new Set()); }}
              className="btn-secondary text-xs gap-1.5 py-1.5">
              <Icon name="UserIcon" size={13} />Assign to Agent
            </button>
            <button onClick={() => { addToast(`${selectedIds.size} ticket(s) escalated`, 'warning'); setSelectedIds(new Set()); }}
              className="text-xs gap-1.5 btn-ghost border border-amber-200 text-amber-700 hover:bg-amber-50 py-1.5">
              <Icon name="ArrowUpCircleIcon" size={13} />Escalate
            </button>
            <button onClick={() => { addToast(`${selectedIds.size} ticket(s) closed`); setSelectedIds(new Set()); }}
              className="btn-danger text-xs gap-1.5 py-1.5">
              <Icon name="XMarkIcon" size={13} />Close Tickets
            </button>
          </div>
          <button onClick={() => setSelectedIds(new Set())} className="ml-auto btn-ghost p-1.5">
            <Icon name="XMarkIcon" size={15} />
          </button>
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Loading tickets...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px]">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="table-th w-10">
                    <input type="checkbox" checked={selectedIds.size === paginated.length && paginated.length > 0}
                      onChange={toggleSelectAll} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" />
                  </th>
                  <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('ticket_number')}>
                    <span className="flex items-center gap-0.5">Ticket ID <SortIcon field="ticket_number" /></span>
                  </th>
                  <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('contact_name')}>
                    <span className="flex items-center gap-0.5">Contact <SortIcon field="contact_name" /></span>
                  </th>
                  <th className="table-th">Type</th>
                  <th className="table-th">Channel</th>
                  <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('priority')}>
                    <span className="flex items-center gap-0.5">Priority <SortIcon field="priority" /></span>
                  </th>
                  <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('status')}>
                    <span className="flex items-center gap-0.5">Status <SortIcon field="status" /></span>
                  </th>
                  <th className="table-th">Workflow</th>
                  <th className="table-th">Assigned Agent</th>
                  <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('sla_minutes_left')}>
                    <span className="flex items-center gap-0.5">SLA <SortIcon field="sla_minutes_left" /></span>
                  </th>
                  <th className="table-th cursor-pointer hover:text-foreground" onClick={() => toggleSort('created_at')}>
                    <span className="flex items-center gap-0.5">Created <SortIcon field="created_at" /></span>
                  </th>
                  <th className="table-th w-20">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-16 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                          <Icon name="TicketIcon" size={24} className="text-muted-foreground" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">No tickets match your filters</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginated.map(ticket => {
                    const isClosed = normalizeTicketStatus(ticket.status) === 'Closed';
                    const escalatedLocked = isAgentView && normalizeTicketStatus(ticket.status) === 'Escalated';
                    const dimmed = isAgentView && (!isMine(ticket) || escalatedLocked);
                    const breached = isTicketSlaBreached(ticket, nowMs || Date.now());
                    return (
                      <tr key={ticket.id}
                        className={`hover:bg-muted/40 transition-colors group cursor-pointer ${selectedIds.has(ticket.id) ? 'bg-blue-50/60' : breached ? 'bg-red-50/50' : ''} ${escalatedLocked ? 'opacity-40 grayscale pointer-events-none select-none' : dimmed ? 'opacity-45 hover:opacity-80' : ''}`}
                        aria-disabled={escalatedLocked}
                        onClick={() => { if (!escalatedLocked) setDrawerTicket(ticket); }}>
                        <td className="table-td" onClick={e => e.stopPropagation()}>
                          <input type="checkbox" checked={selectedIds.has(ticket.id)} onChange={() => toggleSelect(ticket.id)}
                            className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" />
                        </td>
                        <td className="table-td">
                          <span className="font-mono text-xs font-semibold text-primary">{ticket.ticket_number}</span>
                          {convertedChatTickets.includes(ticket.ticket_number) && (
                            <span className="ml-1 badge bg-purple-100 text-purple-700 text-xs">Chat</span>
                          )}
                        </td>
                        <td className="table-td">
                          <div>
                            <p className="text-sm font-medium text-foreground truncate max-w-[140px]">{ticket.contact_name}</p>
                            <p className="text-xs text-muted-foreground truncate max-w-[140px]">{ticket.company}</p>
                          </div>
                        </td>
                        <td className="table-td">
                          <span className={`badge ${typeBadge[ticket.ticket_type] || 'bg-gray-50 text-gray-600'}`}>{ticket.ticket_type}</span>
                        </td>
                        <td className="table-td">
                          <div className="flex items-center gap-1.5">
                            <Icon name={(channelIcon[ticket.channel] || 'GlobeAltIcon') as Parameters<typeof Icon>[0]['name']} size={14} className="text-muted-foreground flex-shrink-0" />
                            <span className="text-xs text-muted-foreground">{ticket.channel}</span>
                          </div>
                        </td>
                        <td className="table-td">
                          <span className={`badge ${priorityBadge[ticket.priority]} text-xs`}>{ticket.priority}</span>
                        </td>
                        <td className="table-td">
                          <span className={`badge ${statusBadge[ticket.status] || 'bg-gray-100 text-gray-600'} text-xs`}>
                            {/* Normalize legacy statuses */}
                            {ticket.status === 'Resolved' ? 'Closed' : ticket.status === 'Assigned' ? 'In Progress' : ticket.status}
                          </span>
                        </td>
                        {/* Workflow column — shows creator → assigned agent flow */}
                        <td className="table-td">
                          <div className="text-xs space-y-0.5">
                            {ticket.transferred_by_profile && (
                              <div className="flex items-center gap-1">
                                <span className="text-muted-foreground">From:</span>
                                <span className="font-medium text-orange-600 truncate max-w-[80px]">{ticket.transferred_by_profile.full_name}</span>
                              </div>
                            )}
                            {ticket.assigned_by_profile && (
                              <div className="flex items-center gap-1">
                                <span className="text-muted-foreground">By:</span>
                                <span className="font-medium text-blue-600 truncate max-w-[80px]">{ticket.assigned_by_profile.full_name}</span>
                              </div>
                            )}
                            {ticket.assigned_at && (
                              <div className="flex items-center gap-1">
                                <span className="text-muted-foreground">At:</span>
                                <span className="text-foreground truncate max-w-[80px]">{new Date(ticket.assigned_at).toLocaleDateString()}</span>
                              </div>
                            )}
                            {!ticket.transferred_by_profile && !ticket.assigned_by_profile && (
                              <span className="text-muted-foreground">Direct</span>
                            )}
                          </div>
                        </td>
                        <td className="table-td">
                          {!ticket.assigned_to_profile ? (
                            <span className="badge bg-red-50 text-red-600 text-xs">Unassigned</span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                                <span className="text-primary text-xs font-bold leading-none">
                                  {(ticket.assigned_to_profile?.full_name || '').split(' ').map(n => n[0]).join('')}
                                </span>
                              </div>
                              <span className="text-xs text-foreground truncate max-w-[90px]">{ticket.assigned_to_profile.full_name}</span>
                            </div>
                          )}
                        </td>
                        <td className="table-td">
                          <SlaCell
                            minutes={ticketSlaMinutesLeft(ticket, nowMs || Date.now())}
                            status={normalizeTicketStatus(ticket.status)}
                            breached={isTicketSlaBreached(ticket, nowMs || Date.now())}
                            met={isTicketSlaMet(ticket)}
                          />
                        </td>
                        <td className="table-td">
                          <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                            {new Date(ticket.created_at).toLocaleDateString()}
                          </span>
                        </td>
                        <td className="table-td" onClick={e => e.stopPropagation()}>
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => setDrawerTicket(ticket)}
                              className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="View details">
                              <Icon name="EyeIcon" size={14} />
                            </button>
                            {/* Admin / Head of CS: Assign — only if not closed and unassigned */}
                            {canManageTickets && !ticket.assigned_to && !isClosed && (
                              <button onClick={() => { setAssignModal({ ticket, mode: 'assign' }); setSelectedAgent(''); }}
                                className="p-1.5 rounded-md hover:bg-blue-50 text-blue-600 transition-colors" title="Assign to Customer Care Agent">
                                <Icon name="UserPlusIcon" size={14} />
                              </button>
                            )}
                            {/* Admin / Head of CS: Reassign — only if ticket is NOT closed */}
                            {canManageTickets && ticket.assigned_to && !isClosed && (
                              <button onClick={() => { setAssignModal({ ticket, mode: 'assign' }); setSelectedAgent(''); }}
                                className="p-1.5 rounded-md hover:bg-blue-50 text-blue-600 transition-colors" title="Reassign agent">
                                <Icon name="ArrowPathIcon" size={14} />
                              </button>
                            )}
                            {/* Admin / Head of CS: Reopen closed ticket */}
                            {canManageTickets && isClosed && (
                              <button onClick={async (e) => {
                                e.stopPropagation();
                                const { updateTicketStatus: uts, addTicketHistory: ath } = await import('@/lib/supabase/crmService');
                                const { createClient: cc } = await import('@/lib/supabase/client');
                                const { data: { user } } = await cc().auth.getUser();
                                const actorName = currentUser.name || user?.email || 'Head of Support';
                                const ok = await uts(ticket.id, 'Open');
                                if (ok) {
                                  await ath(ticket.id, user?.id || '', actorName, `Ticket reopened by ${actorName}`, 'status');
                                  addToast(`Ticket ${ticket.ticket_number} reopened`);
                                  loadData();
                                } else addToast('Reopen failed', 'error');
                              }}
                                className="p-1.5 rounded-md hover:bg-green-50 text-green-600 transition-colors" title="Reopen ticket">
                                <Icon name="ArrowUturnLeftIcon" size={14} />
                              </button>
                            )}
                            {/* 1Tech Academy Customer Support: can assign to themselves */}
                            {is1TechSupport && !ticket.assigned_to && !isClosed && (
                              <button onClick={async () => {
                                const { data: { user } } = await (await import('@/lib/supabase/client')).createClient().auth.getUser();
                                if (user) {
                                  const ok = await assignTicketToAgent(ticket.id, user.id, user.id);
                                  if (ok) {
                                    await addTicketHistory(ticket.id, user.id, currentUser.name || user.email || 'Agent', `Ticket assigned to ${currentUser.name || 'agent'} (self-assigned)`, 'assign');
                                    addToast(`Ticket ${ticket.ticket_number} assigned to you`); loadData(true);
                                  }
                                  else addToast('Assignment failed', 'error');
                                }
                              }}
                                className="p-1.5 rounded-md hover:bg-green-50 text-green-600 transition-colors" title="Assign to myself">
                                <Icon name="UserPlusIcon" size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/20">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Show</span>
            <select value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setCurrentPage(1); }}
              className="input-field py-1 text-xs w-16 cursor-pointer">
              {[5, 8, 10].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span>per page · {filtered.length} total tickets</span>
          </div>
          <div className="flex items-center gap-1">
            <button disabled={currentPage === 1} onClick={() => setCurrentPage(1)} className="btn-ghost p-1.5 disabled:opacity-40">
              <Icon name="ChevronDoubleLeftIcon" size={14} />
            </button>
            <button disabled={currentPage === 1} onClick={() => setCurrentPage(currentPage - 1)} className="btn-ghost p-1.5 disabled:opacity-40">
              <Icon name="ChevronLeftIcon" size={14} />
            </button>
            <span className="text-xs text-muted-foreground px-2">{currentPage} / {totalPages}</span>
            <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(currentPage + 1)} className="btn-ghost p-1.5 disabled:opacity-40">
              <Icon name="ChevronRightIcon" size={14} />
            </button>
            <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(totalPages)} className="btn-ghost p-1.5 disabled:opacity-40">
              <Icon name="ChevronDoubleRightIcon" size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Ticket detail drawer */}
      {drawerTicket && (
        <TicketDetailDrawer ticket={drawerTicket as any} onClose={() => { setDrawerTicket(null); loadData(true); }} />
      )}

      {/* Assign Modal */}
      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            {assignModal.mode === 'transfer' ? (
              <>
                <h3 className="font-bold text-foreground mb-2">Transfer to Admin</h3>
                <p className="text-sm text-muted-foreground mb-5">
                  Transfer ticket <span className="font-semibold text-foreground">{assignModal.ticket.ticket_number}</span> to Admin queue for assignment?
                </p>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setAssignModal(null)} className="btn-secondary text-sm px-4 py-2">Cancel</button>
                  <button onClick={() => handleTransferToAdmin(assignModal.ticket)}
                    className="bg-orange-600 hover:bg-orange-700 text-white text-sm px-4 py-2 rounded-lg font-medium transition-colors">
                    Transfer to Admin
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="font-bold text-foreground mb-2">Assign to Customer Care Agent</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Assign ticket <span className="font-semibold text-foreground">{assignModal.ticket.ticket_number}</span> to a Customer Care Representative.
                </p>
                <div className="mb-4">
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Select Assigned Agent</label>
                  <select value={selectedAgent} onChange={e => setSelectedAgent(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    <option value="">— Select agent —</option>
                    {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setAssignModal(null)} className="btn-secondary text-sm px-4 py-2">Cancel</button>
                  <button onClick={() => handleAssignToAgent(assignModal.ticket)} disabled={!selectedAgent}
                    className="btn-primary text-sm px-4 py-2 disabled:opacity-50">
                    Assign Agent
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}