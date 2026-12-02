'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { fetchTickets, fetchUserProfiles, assignTicketToAgent, fetchTicketHistory, fetchTicketNotes, subscribeToTickets, exportToCSV, TicketRow, addTicketHistory, addTicketNote, fetchEscalatedByCustomerSupportTicketIds, fetchExternallyEscalatedTicketIds, updateTicketStatus } from '@/lib/supabase/crmService';
import { createClient } from '../../lib/supabase/client';
import { crmStore } from '@/lib/crmStore';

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

const PAGE_SIZE = 8;

interface Toast { id: number; msg: string; type: 'success' | 'error' | 'info' }

function getPageNumbers(current: number, total: number): (number | '...')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | '...')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('...');
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 1) pages.push('...');
  pages.push(total);
  return pages;
}

interface PaginationProps {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (p: number) => void;
}

function PaginationControls({ page, totalPages, totalItems, onPageChange }: PaginationProps) {
  if (totalItems === 0) return null;
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, totalItems);
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-border">
      <p className="text-xs text-muted-foreground">
        Showing <span className="font-semibold text-foreground">{from}–{to}</span> of{' '}
        <span className="font-semibold text-foreground">{totalItems}</span> tickets
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-border bg-background text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Previous
        </button>
        {getPageNumbers(page, totalPages).map((p, idx) =>
          p === '...' ? (
            <span key={`ellipsis-${idx}`} className="px-1.5 text-xs text-muted-foreground">…</span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              aria-current={p === page ? 'page' : undefined}
              className={`min-w-[32px] px-2 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                p === page
                  ? 'bg-primary text-white border-primary' :'border-border bg-background text-foreground hover:bg-muted'
              }`}
            >
              {p}
            </button>
          )
        )}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-border bg-background text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export default function AdminTicketQueuePage() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [escalatedTickets, setEscalatedTickets] = useState<TicketRow[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState<TicketRow | null>(null);
  const [ticketHistory, setTicketHistory] = useState<any[]>([]);
  const [ticketNotes, setTicketNotes] = useState<any[]>([]);
  const [selectedAgent, setSelectedAgent] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [brandView, setBrandView] = useState<'1Tech Academy' | 'Qwikkie'>('1Tech Academy');
  const [transferTarget, setTransferTarget] = useState<TicketRow | null>(null);
  const [transferAgent, setTransferAgent] = useState('');
  const [activeTab, setActiveTab] = useState<'transferred' | 'escalated'>('transferred');
  const [allTransferredTickets, setAllTransferredTickets] = useState<TicketRow[]>([]);
  const [transferredPage, setTransferredPage] = useState(1);
  const [escalatedPage, setEscalatedPage] = useState(1);
  const [respondText, setRespondText] = useState('');
  const [responding, setResponding] = useState(false);
  const [escalatedFromCSIds, setEscalatedFromCSIds] = useState<Set<string>>(new Set());
  const [allTicketsState, setAllTicketsState] = useState<TicketRow[]>([]);
  const [escalatedFilter, setEscalatedFilter] = useState('All');
  const [externalIds, setExternalIds] = useState<Set<string>>(new Set());
  const [externalDept, setExternalDept] = useState('IT');
  const [externalSaving, setExternalSaving] = useState(false);
    const isHeadCS = crmStore.currentUser.role === 'Head of Customer Support';

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setCurrentUserId(data.user.id);
    });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [allTickets, agentsData, escalatedIds, externalTicketIds] = await Promise.all([
      fetchTickets({}),
      fetchUserProfiles('Customer Support'),
      fetchEscalatedByCustomerSupportTicketIds(),
      fetchExternallyEscalatedTicketIds(),
    ]);
    setAllTicketsState(allTickets);
    setEscalatedFromCSIds(escalatedIds);
    setExternalIds(externalTicketIds);
    // Transferred inquiries: anything transferred to the admin queue (Marketing / Social Media / Support)
    const transferred = allTickets.filter(
      t => !!t.transferred_by || !!t.transferred_to_admin_at || t.ticket_source === 'Social Media'
    );
    // Unassigned tickets shown in Transferred Inquiries tab
    setTickets(transferred.filter(t => !t.assigned_to));
    setAllTransferredTickets(transferred);
    // Escalated tickets: all tickets with status Escalated (from any agent)
    setEscalatedTickets(allTickets.filter(t => t.status === 'Escalated'));
    setAgents(agentsData);
    setLoading(false);
  }, []);

  const loadEscalated = useCallback(async () => {
    // Escalated list is refreshed as part of loadData
  }, []);

  useEffect(() => { loadData(); loadEscalated(); }, [loadData, loadEscalated]);

  useEffect(() => {
    const unsub = subscribeToTickets(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
      loadData();
      loadEscalated();
    });
    return unsub;
  }, [loadData, loadEscalated]);

  async function openTicketDetail(ticket: TicketRow) {
    setSelectedTicket(ticket);
    setSelectedAgent(ticket.assigned_to || '');
    setRespondText('');
    const [history, notes] = await Promise.all([
      fetchTicketHistory(ticket.id),
      fetchTicketNotes(ticket.id),
    ]);
    setTicketHistory(history);
    setTicketNotes(notes);
  }

  async function handleRespond(e: React.FormEvent) {
    e.preventDefault();
    const text = respondText.trim();
    if (!selectedTicket || !text) return;
    setResponding(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const authorName = crmStore.currentUser.name || user?.email || 'Head of Customer Support';
      const ok = await addTicketNote(selectedTicket.id, user?.id || null, authorName, text);
      if (ok) {
        await addTicketHistory(
          selectedTicket.id,
          user?.id || '',
          authorName,
          `Response added by ${authorName}: "${text.slice(0, 60)}${text.length > 60 ? '…' : ''}"`,
          'note'
        );
        const [history, notes] = await Promise.all([
          fetchTicketHistory(selectedTicket.id),
          fetchTicketNotes(selectedTicket.id),
        ]);
        setTicketHistory(history);
        setTicketNotes(notes);
        setRespondText('');
        addToast('Response sent');
      } else {
        addToast('Failed to send response', 'error');
      }
    } catch {
      addToast('Failed to send response', 'error');
    } finally {
      setResponding(false);
    }
  }

  async function handleExternalEscalate() {
    if (!selectedTicket) return;
    setExternalSaving(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const actorName = crmStore.currentUser.name || user?.email || 'Head of Customer Support';
      await updateTicketStatus(selectedTicket.id, 'Escalated');
      await addTicketHistory(
        selectedTicket.id,
        user?.id || '',
        actorName,
        `Ticket externally escalated to ${externalDept} by ${actorName}`,
        'escalate'
      );
      crmStore.addActivity({
        type: 'ticket',
        message: `Ticket ${selectedTicket.ticket_number} externally escalated to ${externalDept} by ${actorName}`,
        actor: actorName,
        time: 'just now',
        icon: 'ArrowUpCircleIcon',
        color: 'text-amber-600',
        bg: 'bg-amber-50',
        brand: (selectedTicket.brand as '1Tech Academy' | 'Qwikkie') || '1Tech Academy',
        department: 'Support',
      });
      addToast(`Ticket ${selectedTicket.ticket_number} externally escalated to ${externalDept}`);
      setSelectedTicket(null);
      loadData();
    } catch {
      addToast('External escalation failed', 'error');
    } finally {
      setExternalSaving(false);
    }
  }

  async function handleAssign() {
    if (!selectedTicket || !selectedAgent) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const actorName = crmStore.currentUser.name || user?.email || 'Head of Customer Support';
    const agentProfile = agents.find(a => a.id === selectedAgent);
    const agentName = agentProfile?.full_name || 'Agent';

    const ok = await assignTicketToAgent(selectedTicket.id, selectedAgent, currentUserId);
    if (ok) {
      // Log to ticket history
      await addTicketHistory(
        selectedTicket.id,
        user?.id || '',
        actorName,
        `Ticket assigned to ${agentName} by ${actorName} (Admin Ticket Queue)`,
        'assign'
      );

      // Log to activity store for real-time activity log
      crmStore.addActivity({
        type: 'ticket',
        message: `Ticket ${selectedTicket.ticket_number} assigned to ${agentName} by ${actorName}`,
        actor: actorName,
        time: 'just now',
        icon: 'UserPlusIcon',
        color: 'text-blue-600',
        bg: 'bg-blue-50',
        brand: (selectedTicket.brand as '1Tech Academy' | 'Qwikkie') || '1Tech Academy',
        department: 'Support',
      });

      addToast(`Ticket ${selectedTicket.ticket_number} assigned to ${agentName}`);
      setSelectedTicket(null);
      loadData();
    } else {
      addToast('Assignment failed', 'error');
    }
  }

  async function handleTransfer() {
    if (!transferTarget || !transferAgent) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const actorName = crmStore.currentUser.name || user?.email || 'Head of Customer Support';
    const agentProfile = agents.find(a => a.id === transferAgent);
    const agentName = agentProfile?.full_name || 'Agent';

    const ok = await assignTicketToAgent(transferTarget.id, transferAgent, currentUserId);
    if (ok) {
      await addTicketHistory(
        transferTarget.id,
        user?.id || '',
        actorName,
        `Ticket reassigned to ${agentName} by ${actorName}`,
        'assign'
      );

      crmStore.addActivity({
        type: 'ticket',
        message: `Ticket ${transferTarget.ticket_number} reassigned to ${agentName} by ${actorName}`,
        actor: actorName,
        time: 'just now',
        icon: 'ArrowPathIcon',
        color: 'text-purple-600',
        bg: 'bg-purple-50',
        brand: (transferTarget.brand as '1Tech Academy' | 'Qwikkie') || '1Tech Academy',
        department: 'Support',
      });

      addToast(`Ticket ${transferTarget.ticket_number} transferred to ${agentName}`);
      setTransferTarget(null);
      setTransferAgent('');
      loadData();
    } else {
      addToast('Transfer failed', 'error');
    }
  }

  function handleExport() {
    const exportRows = allTransferredTickets
      .filter(t => {
        if (filterStatus === 'All') return true;
        if (filterStatus === 'Unassigned') return !t.assigned_to;
        if (filterStatus === 'Assigned') return !!t.assigned_to;
        if (filterStatus === 'Externally Escalated') return externalIds.has(t.id);
        return true;
      })
      .filter(t => !t.brand || t.brand === brandView);
    const rows = exportRows.map(t => ({
      'Ticket ID': t.ticket_number,
      Subject: t.subject,
      Contact: t.contact_name,
      Status: t.status,
      Priority: t.priority,
      Source: t.ticket_source,
      'Transferred By': t.transferred_by_profile?.full_name || '—',
      'Transferred At': t.transferred_to_admin_at ? new Date(t.transferred_to_admin_at).toLocaleString() : '—',
      'Assigned To': t.assigned_to_profile?.full_name || 'Unassigned',
      'Assigned By': t.assigned_by_profile?.full_name || '—',
    }));
    exportToCSV(rows, 'admin_ticket_queue');
    addToast('Export downloaded');
  }

  const filtered = allTransferredTickets
    .filter(t => {
      if (filterStatus === 'All') return true;
      if (filterStatus === 'Unassigned') return !t.assigned_to;
      if (filterStatus === 'Assigned') return !!t.assigned_to;
      if (filterStatus === 'Externally Escalated') return externalIds.has(t.id);
      return true;
    })
    .filter(t => !t.brand || t.brand === brandView);

  const filteredEscalated = allTicketsState
    .filter(t => !t.brand || t.brand === brandView)
    .filter(t => escalatedFromCSIds.has(t.id) || (t.status === 'Escalated' && !(!!t.transferred_by || !!t.transferred_to_admin_at || t.ticket_source === 'Social Media')))
    .filter(t => t.status === 'Escalated' || !!t.assigned_to)
    .filter(t => {
      if (escalatedFilter === 'All') return true;
      if (escalatedFilter === 'Unassigned') return t.status === 'Escalated';
      // Reassigned: escalated, then assigned to an agent by the Head
      if (escalatedFilter === 'Reassigned') return t.status !== 'Escalated' && !!t.assigned_to;
      return true;
    });

  // ── Clear queue breakdown for the Head of Customer Support ──
  // Transferred Tickets: transferred from the Social Media Manager (Assigned / Unassigned)
  const isFromSocialMedia = (t: TicketRow) => !!t.transferred_by || !!t.transferred_to_admin_at || t.ticket_source === 'Social Media';
  const brandMatch = (t: TicketRow) => !t.brand || t.brand === brandView;
  const transferredAll = allTransferredTickets.filter(brandMatch);
  const transferredAssignedCount = transferredAll.filter(t => !!t.assigned_to).length;
  const transferredUnassignedCount = transferredAll.filter(t => !t.assigned_to).length;

  // Escalated Tickets: escalated by Customer Support agents (not transferred from Social Media)
  // Unassigned = still escalated and awaiting the Head's decision; Reassigned = escalated, then reassigned by the Head.
  const escalatedFromCS = allTicketsState
    .filter(brandMatch)
    .filter(t => escalatedFromCSIds.has(t.id) || (t.status === 'Escalated' && !isFromSocialMedia(t)));
  const escalatedUnassignedCount = escalatedFromCS.filter(t => t.status === 'Escalated').length;
  const escalatedReassignedCount = escalatedFromCS.filter(t => t.status !== 'Escalated' && !!t.assigned_to).length;
  const escalatedTotalCount = escalatedUnassignedCount + escalatedReassignedCount;

  // Pagination (8 per page). Page is clamped so it stays valid as records are added, removed or filtered in real time.
  const transferredTotalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentTransferredPage = Math.min(transferredPage, transferredTotalPages);
  const paginatedTransferred = filtered.slice(
    (currentTransferredPage - 1) * PAGE_SIZE,
    currentTransferredPage * PAGE_SIZE
  );
  const escalatedTotalPages = Math.max(1, Math.ceil(filteredEscalated.length / PAGE_SIZE));
  const currentEscalatedPage = Math.min(escalatedPage, escalatedTotalPages);
  const paginatedEscalated = filteredEscalated.slice(
    (currentEscalatedPage - 1) * PAGE_SIZE,
    currentEscalatedPage * PAGE_SIZE
  );

  // Return to the first page whenever the filter or brand view changes
  useEffect(() => {
    setTransferredPage(1);
    setEscalatedPage(1);
  }, [filterStatus, brandView]);

  const historyColors: Record<string, string> = {
    system: 'bg-slate-100 text-slate-500',
    assign: 'bg-blue-100 text-blue-600',
    status: 'bg-amber-100 text-amber-600',
    note: 'bg-purple-100 text-purple-600',
    escalate: 'bg-red-100 text-red-600',
  };

  return (
    <AppLayout currentPath="/admin-ticket-queue">
      <>
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Brand Toggle */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Brand View:</span>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {(['1Tech Academy', 'Qwikkie'] as const).map(brand => (
              <button
                key={brand}
                onClick={() => { setBrandView(brand); setFilterStatus('All'); setEscalatedFilter('All'); setTransferredPage(1); setEscalatedPage(1); setSelectedTicket(null); }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  brandView === brand
                    ? brand === '1Tech Academy' ? 'bg-purple-600 text-white' : 'bg-orange-500 text-white' :'text-muted-foreground hover:text-foreground'
                }`}
              >
                {brand}
              </button>
            ))}
          </div>
        </div>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Admin Ticket Queue</h1>
              {liveIndicator && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Inquiries transferred from Marketing and Social Media — assign to Customer Care agents</p>
          </div>
          <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
            <Icon name="ArrowDownTrayIcon" size={15} />
            Export CSV
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[
            {
              title: 'Transferred Tickets',
              subtitle: 'Transferred from the Social Media Manager',
              total: transferredAll.length,
              icon: 'InboxArrowDownIcon',
              color: 'bg-blue-50 border-blue-200 text-blue-700',
              parts: [
                { label: 'Assigned', value: transferredAssignedCount, color: 'bg-green-50 border-green-200 text-green-700' },
                { label: 'Unassigned', value: transferredUnassignedCount, color: 'bg-red-50 border-red-200 text-red-700' },
              ],
            },
            {
              title: 'Escalated Tickets',
              subtitle: 'Escalated from Customer Support',
              total: escalatedTotalCount,
              icon: 'ArrowUpCircleIcon',
              color: 'bg-amber-50 border-amber-200 text-amber-700',
              parts: [
                { label: 'Reassigned', value: escalatedReassignedCount, color: 'bg-green-50 border-green-200 text-green-700' },
                { label: 'Unassigned', value: escalatedUnassignedCount, color: 'bg-red-50 border-red-200 text-red-700' },
              ],
            },
          ].map(group => (
            <div key={group.title} className={`card border ${group.color} p-4`}>
              <div className="flex items-center gap-3 mb-3">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${group.color}`}>
                  <Icon name={group.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-foreground">{group.title}</p>
                  <p className="text-xs text-muted-foreground">{group.subtitle}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground font-medium">Total</p>
                  <p className="text-2xl font-bold text-foreground">{group.total}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {group.parts.map(p => (
                  <div key={p.label} className={`rounded-lg border px-3 py-2 ${p.color}`}>
                    <p className="text-xs font-medium">{p.label}</p>
                    <p className="text-xl font-bold text-foreground">{p.value}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Tabs + Table */}
        <div className="card border border-border">
          {/* Tab Headers */}
          <div className="flex border-b border-border">
            <button
              onClick={() => { setActiveTab('transferred'); setFilterStatus('All'); setEscalatedFilter('All'); setTransferredPage(1); setEscalatedPage(1); setSelectedTicket(null); }}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-semibold border-b-2 -mb-px transition-colors ${
                activeTab === 'transferred' ?'border-primary text-primary' :'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name="InboxArrowDownIcon" size={15} />
              Transferred Tickets
              <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${activeTab === 'transferred' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                {transferredAll.length}
              </span>
            </button>
            <button
              onClick={() => { setActiveTab('escalated'); setFilterStatus('All'); setEscalatedFilter('All'); setTransferredPage(1); setEscalatedPage(1); setSelectedTicket(null); }}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-semibold border-b-2 -mb-px transition-colors ${
                activeTab === 'escalated' ?'border-red-500 text-red-600' :'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name="ArrowUpCircleIcon" size={15} />
              Escalated Tickets
              {escalatedTotalCount > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${activeTab === 'escalated' ? 'bg-red-100 text-red-700' : 'bg-red-50 text-red-600'}`}>
                  {escalatedTotalCount}
                </span>
              )}
              {filteredEscalated.length > 0 && (
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              )}
            </button>
          </div>

          {/* Transferred Inquiries Tab */}
          {activeTab === 'transferred' && (
            <>
              <div className="p-4 border-b border-border flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-sm font-semibold text-foreground">Transferred Tickets from Social Media Manager ({transferredAll.length})</span>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="badge bg-green-100 text-green-700">Assigned: {transferredAssignedCount}</span>
                    <span className="badge bg-red-100 text-red-700">Unassigned: {transferredUnassignedCount}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                    className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                    <option value="All">All Status</option>
                    <option value="Assigned">Assigned</option>
                    <option value="Unassigned">Unassigned</option>
                    <option value="Externally Escalated">Externally Escalated</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading tickets...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ticket</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contact</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Priority</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Transferred By</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Transferred At</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assigned To</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filtered.length === 0 && (
                        <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">No transferred tickets found</td></tr>
                      )}
                      {paginatedTransferred.map(t => (
                        <tr key={t.id} className={`hover:bg-muted/30 transition-colors ${t.ticket_source === 'Social Media' ? 'bg-purple-50/30' : ''}`}>
                          <td className="px-4 py-3">
                            <div className="font-mono text-xs font-semibold text-primary">{t.ticket_number}</div>
                            <div className="text-xs text-muted-foreground truncate max-w-[160px]">{t.subject}</div>
                            {t.ticket_source === 'Social Media' && (
                              <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-700">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3"><path d="M13 4.5a2.5 2.5 0 1 1 .702 1.737L6.97 9.604a2.518 2.518 0 0 1 0 .792l6.733 3.367a2.5 2.5 0 1 1-.671 1.341l-6.733-3.367a2.5 2.5 0 1 1 0-3.474l6.733-3.366A2.52 2.52 0 0 1 13 4.5Z" /></svg>
                                Social Media
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-sm font-medium text-foreground">{t.contact_name}</div>
                            <div className="text-xs text-muted-foreground">{t.company}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`badge ${priorityBadge[t.priority]} text-xs`}>{t.priority}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`badge ${statusBadge[t.status]} text-xs`}>{t.status}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <div className="w-5 h-5 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
                                <span className="text-orange-700 text-xs font-bold leading-none">
                                  {t.transferred_by_profile?.full_name?.split(' ').map(n => n[0]).join('') || 'M'}
                                </span>
                              </div>
                              <span className="text-xs text-foreground">{t.transferred_by_profile?.full_name || 'Marketing'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {t.transferred_to_admin_at ? new Date(t.transferred_to_admin_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                          </td>
                          <td className="px-4 py-3">
                            {t.assigned_to_profile ? (
                              <div className="flex items-center gap-1.5">
                                <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                                  <span className="text-primary text-xs font-bold leading-none">
                                    {t.assigned_to_profile.full_name.split(' ').map(n => n[0]).join('')}
                                  </span>
                                </div>
                                <span className="text-xs text-foreground">{t.assigned_to_profile.full_name}</span>
                              </div>
                            ) : (
                              <span className="badge bg-red-50 text-red-600 text-xs">Unassigned</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => openTicketDetail(t)}
                              className="btn-secondary text-xs gap-1 py-1.5 px-2.5">
                              <Icon name="UserPlusIcon" size={13} />
                              {t.assigned_to ? 'Reassign' : 'Assign'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!loading && (
                <PaginationControls
                  page={currentTransferredPage}
                  totalPages={transferredTotalPages}
                  totalItems={filtered.length}
                  onPageChange={setTransferredPage}
                />
              )}
            </>
          )}

          {/* Escalated Tab */}
          {activeTab === 'escalated' && (
            <>
              <div className="p-4 border-b border-border flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">Escalated Tickets from Customer Support ({escalatedTotalCount})</span>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="badge bg-green-100 text-green-700">Reassigned: {escalatedReassignedCount}</span>
                    <span className="badge bg-red-100 text-red-700">Unassigned: {escalatedUnassignedCount}</span>
                  </div>
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                    Live
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">Tickets escalated by Customer Support agents for review or further action</p>
                <select value={escalatedFilter} onChange={e => { setEscalatedFilter(e.target.value); setEscalatedPage(1); }}
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="All">All Status</option>
                  <option value="Reassigned">Reassigned</option>
                  <option value="Unassigned">Unassigned</option>
                </select>
              </div>

              {loading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading escalated tickets...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-red-50/40">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ticket</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contact</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Priority</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assigned Agent</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Source</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Created</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredEscalated.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-12 text-center">
                            <div className="flex flex-col items-center gap-3">
                              <div className="w-12 h-12 rounded-full bg-green-50 border border-green-200 flex items-center justify-center">
                                <Icon name="CheckCircleIcon" size={24} className="text-green-500" />
                              </div>
                              <p className="text-sm font-semibold text-foreground">No escalated tickets</p>
                              <p className="text-xs text-muted-foreground">All tickets are within normal handling — no escalations at this time</p>
                            </div>
                          </td>
                        </tr>
                      )}
                      {paginatedEscalated.map(t => (
                        <tr key={t.id} className="hover:bg-red-50/20 transition-colors bg-red-50/10">
                          <td className="px-4 py-3">
                            <div className="font-mono text-xs font-semibold text-primary">{t.ticket_number}</div>
                            <div className="text-xs text-muted-foreground truncate max-w-[160px]">{t.subject}</div>
                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-xs font-medium bg-red-100 text-red-700">
                              <Icon name="ArrowUpCircleIcon" size={10} />
                              {t.status === 'Escalated' ? 'Escalated · Unassigned' : 'Escalated · Reassigned'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-sm font-medium text-foreground">{t.contact_name}</div>
                            <div className="text-xs text-muted-foreground">{t.company}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`badge ${priorityBadge[t.priority]} text-xs`}>{t.priority}</span>
                          </td>
                          <td className="px-4 py-3">
                            {t.assigned_to_profile ? (
                              <div className="flex items-center gap-1.5">
                                <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                                  <span className="text-primary text-xs font-bold leading-none">
                                    {t.assigned_to_profile.full_name.split(' ').map(n => n[0]).join('')}
                                  </span>
                                </div>
                                <span className="text-xs text-foreground">{t.assigned_to_profile.full_name}</span>
                              </div>
                            ) : (
                              <span className="badge bg-slate-50 text-slate-500 text-xs">Unassigned</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {t.ticket_source === 'Social Media' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-700">
                                <Icon name="ShareIcon" size={10} />
                                Social Media
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">{t.ticket_source || 'Direct'}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {new Date(t.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => openTicketDetail(t)}
                              className="btn-secondary text-xs gap-1 py-1.5 px-2.5 border-red-200 text-red-700 hover:bg-red-50">
                              <Icon name="EyeIcon" size={13} />
                              Review
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!loading && (
                <PaginationControls
                  page={currentEscalatedPage}
                  totalPages={escalatedTotalPages}
                  totalItems={filteredEscalated.length}
                  onPageChange={setEscalatedPage}
                />
              )}
            </>
          )}
        </div>
      </div>

      {/* Ticket Detail + Assignment Panel */}
      {selectedTicket && (
        <>
          <div className="fixed inset-0 bg-foreground/20 z-40" onClick={() => setSelectedTicket(null)} />
          <div className="fixed right-0 top-0 h-full w-full max-w-lg bg-card border-l border-border shadow-xl z-50 flex flex-col">
            {/* Header */}
            <div className="flex items-start justify-between px-5 py-4 border-b border-border flex-shrink-0">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-sm font-bold text-primary">{selectedTicket.ticket_number}</span>
                  <span className={`badge ${priorityBadge[selectedTicket.priority]} text-xs`}>{selectedTicket.priority}</span>
                  <span className={`badge ${statusBadge[selectedTicket.status]} text-xs`}>{selectedTicket.status}</span>
                </div>
                <p className="text-sm font-semibold text-foreground leading-snug max-w-sm">{selectedTicket.subject}</p>
              </div>
              <button onClick={() => setSelectedTicket(null)} className="btn-ghost p-1.5 flex-shrink-0">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Escalation chain */}
              <div className="card p-4 space-y-3 bg-orange-50 border border-orange-200">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-orange-700 uppercase tracking-wider">Workflow Triangle</p>
                  {selectedTicket.ticket_source === 'Social Media' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-700">
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3"><path d="M13 4.5a2.5 2.5 0 1 1 .702 1.737L6.97 9.604a2.518 2.518 0 0 1 0 .792l6.733 3.367a2.5 2.5 0 1 1-.671 1.341l-6.733-3.367a2.5 2.5 0 1 1 0-3.474l6.733-3.366A2.52 2.52 0 0 1 13 4.5Z" /></svg>
                      Social Media
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <div className="w-6 h-6 rounded-full bg-orange-200 flex items-center justify-center">
                      <Icon name="ShareIcon" size={11} className="text-orange-700" />
                    </div>
                    <span className="font-medium text-orange-700">{selectedTicket.transferred_by_profile?.full_name || 'Marketing'}</span>
                  </div>
                  <Icon name="ArrowRightIcon" size={12} className="text-muted-foreground" />
                  <div className="flex items-center gap-1.5">
                    <div className="w-6 h-6 rounded-full bg-blue-200 flex items-center justify-center">
                      <Icon name="ShieldCheckIcon" size={11} className="text-blue-700" />
                    </div>
                    <span className="font-medium text-blue-700">Admin Queue</span>
                  </div>
                  <Icon name="ArrowRightIcon" size={12} className="text-muted-foreground" />
                  <div className="flex items-center gap-1.5">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${selectedTicket.assigned_to_profile ? 'bg-green-200' : 'bg-gray-200'}`}>
                      <Icon name="UserIcon" size={11} className={selectedTicket.assigned_to_profile ? 'text-green-700' : 'text-gray-500'} />
                    </div>
                    <span className={`font-medium ${selectedTicket.assigned_to_profile ? 'text-green-700' : 'text-gray-500'}`}>
                      {selectedTicket.assigned_to_profile?.full_name || 'Unassigned'}
                    </span>
                  </div>
                </div>
                {selectedTicket.transferred_to_admin_at && (
                  <p className="text-xs text-orange-600">
                    Transferred: {new Date(selectedTicket.transferred_to_admin_at).toLocaleString()}
                  </p>
                )}
              </div>

              {/* Assign agent */}
              <div className="card p-4 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assign to Customer Care Agent</p>
                <select value={selectedAgent} onChange={e => setSelectedAgent(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                  <option value="">— Select agent —</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
                <button onClick={handleAssign} disabled={!selectedAgent}
                  className="w-full btn-primary text-sm gap-1.5 disabled:opacity-50">
                  <Icon name="UserPlusIcon" size={15} />
                  {selectedTicket.assigned_to ? 'Reassign Agent' : 'Assign Agent'}
                </button>

                {/* Externally Escalated: tickets that go beyond Customer Care */}
                <div className="border-t border-border pt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider">Externally Escalated</p>
                    {externalIds.has(selectedTicket.id) && (
                      <span className="badge bg-amber-100 text-amber-700 text-xs">Already externally escalated</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    For tickets that go beyond Customer Care (e.g. IT, System Admin).
                  </p>
                  <select value={externalDept} onChange={e => setExternalDept(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    <option value="IT">IT</option>
                    <option value="System Admin">System Admin</option>
                    <option value="Other Department">Other Department</option>
                  </select>
                  <button onClick={handleExternalEscalate} disabled={externalSaving}
                    className="w-full btn-secondary text-sm gap-1.5 disabled:opacity-50">
                    <Icon name="ArrowUpCircleIcon" size={15} />
                    {externalSaving ? 'Escalating…' : 'Mark as Externally Escalated'}
                  </button>
                </div>
              </div>

              {/* Ticket History */}
              {ticketHistory.length > 0 && (
                <div className="card p-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Ticket History</p>
                  <div className="relative">
                    <div className="absolute left-3.5 top-0 bottom-0 w-px bg-border" />
                    <div className="space-y-3">
                      {ticketHistory.map((h: any) => (
                        <div key={h.id} className="flex gap-3 relative">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 z-10 ${historyColors[h.history_type] || 'bg-gray-100 text-gray-500'}`}>
                            <Icon name="ClockIcon" size={12} />
                          </div>
                          <div className="flex-1 min-w-0 pt-0.5">
                            <p className="text-xs text-foreground leading-snug">{h.action}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs font-medium text-muted-foreground">{h.actor_name}</span>
                              <span className="w-1 h-1 rounded-full bg-border inline-block" />
                              <span className="text-xs text-muted-foreground">{new Date(h.created_at).toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Internal Notes */}
              {(ticketNotes.length > 0 || isHeadCS) && (
                <div className="card p-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Internal Notes</p>
                  <div className="space-y-3">
                    {ticketNotes.length === 0 && (
                      <p className="text-xs text-muted-foreground">No notes on this ticket yet.</p>
                    )}
                    {ticketNotes.map((n: any) => (
                      <div key={n.id} className="p-3 rounded-lg bg-purple-50 border border-purple-100">
                        <p className="text-xs text-foreground leading-snug whitespace-pre-wrap">{n.content}</p>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="text-xs font-medium text-purple-700">{n.author_name}</span>
                          <span className="w-1 h-1 rounded-full bg-border inline-block" />
                          <span className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {isHeadCS && (
                    <form onSubmit={handleRespond} className="mt-4 space-y-2 border-t border-border pt-3">
                      <label className="text-xs font-semibold text-muted-foreground">Respond to this note</label>
                      <textarea
                        value={respondText}
                        onChange={e => setRespondText(e.target.value)}
                        rows={3}
                        placeholder="Write your response to the person who escalated or transferred this ticket…"
                        className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                      />
                      <button
                        type="submit"
                        disabled={!respondText.trim() || responding}
                        className="w-full btn-primary text-xs gap-1.5 py-2 disabled:opacity-50"
                      >
                        <Icon name="PaperAirplaneIcon" size={13} />
                        {responding ? 'Sending…' : 'Send Response'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
      </>
    </AppLayout>
  );
}
