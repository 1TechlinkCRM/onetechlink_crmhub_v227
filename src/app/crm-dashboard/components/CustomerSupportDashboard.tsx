'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, AreaChart, Area,
} from 'recharts';
import Icon from '@/components/ui/AppIcon';
import { crmStore, userFixedBrand, BRAND_SUPPORT_ROLES } from '@/lib/crmStore';
import { fetchTickets, subscribeToTickets, TicketRow, countTicketsByStatus, normalizeTicketStatus, computeLast24hResponse, formatHoursFromMinutes, isTicketSlaBreached } from '@/lib/supabase/crmService';
import { createClient } from '@/lib/supabase/client';

interface Note {
  id: string;
  ticketId: string;
  customer: string;
  content: string;
  createdAt: string;
  author: string;
}

const statusColors: Record<string, string> = {
  Open: 'bg-blue-100 text-blue-700',
  Closed: 'bg-gray-100 text-gray-600',
  'In Progress': 'bg-amber-100 text-amber-700',
  Escalated: 'bg-red-100 text-red-700',
  Assigned: 'bg-purple-100 text-purple-700',
  Resolved: 'bg-green-100 text-green-700',
};

const priorityColors: Record<string, string> = {
  Low: 'bg-gray-100 text-gray-600',
  Medium: 'bg-blue-100 text-blue-700',
  High: 'bg-amber-100 text-amber-700',
  Urgent: 'bg-red-100 text-red-700',
};

export default function CustomerSupportDashboard() {
  const [dateStr, setDateStr] = useState('');
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(true);
  const [newNote, setNewNote] = useState({ ticketId: '', customer: '', content: '' });
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [activeStatusFilter, setActiveStatusFilter] = useState<string>('All');
  // Brand-locked support agents are auto-scoped server-side; no toggle is shown.
  const fixedBrand = userFixedBrand(currentUser.role);
  const isBrandLocked = BRAND_SUPPORT_ROLES.includes(currentUser.role as any);
  const [contextApp, setContextApp] = useState<'All' | '1Tech Academy' | 'Qwikkie'>((fixedBrand as '1Tech Academy' | 'Qwikkie' | undefined) ?? 'All');
  const [toastMsg, setToastMsg] = useState('');
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);

  function showToast(msg: string) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await createClient().auth.getUser();
      if (active && data.user) setMyUserId(data.user.id);
    })();
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  // Load tickets from DB — filtered by the brand toggle at the top so the
  // summary cards and ticket list always tally with the selected brand
  const loadTickets = useCallback(async (silent = false) => {
    if (!silent) setLoadingTickets(true);
    // Locked brand always wins — even if toggle state somehow drifted
    const effective = fixedBrand ?? (contextApp === 'All' ? undefined : contextApp);
    const data = await fetchTickets(effective ? { brand: effective } : undefined);
    setTickets(data);
    if (!silent) setLoadingTickets(false);
  }, [contextApp, fixedBrand]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  // Real-time subscription for tickets
  useEffect(() => {
    const unsub = subscribeToTickets(() => {
      loadTickets(true);
    });
    return unsub;
  }, [loadTickets]);

  // Load all ticket notes from DB (across all tickets visible to this user)
  const loadNotes = useCallback(async () => {
    setLoadingNotes(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('ticket_notes')
        .select('*, tickets!inner(ticket_number, contact_name, brand)')
        .order('created_at', { ascending: false })
        .limit(20);

      if (!error && data && data.length > 0) {
        setNotes(data.map((n: any) => ({
          id: n.id,
          ticketId: n.tickets?.ticket_number || n.ticket_id,
          customer: n.tickets?.contact_name || 'Unknown',
          content: n.content,
          createdAt: new Date(n.created_at).toLocaleString('en-GB'),
          author: n.author_name || 'Agent',
        })));
      }
    } catch {
      // keep existing notes on error
    } finally {
      setLoadingNotes(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  // Real-time subscription for ticket notes
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`dashboard_notes_realtime_${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_notes' }, () => {
        loadNotes();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadNotes]);

  const myName = (currentUser.name || '').trim().toLowerCase();
  const myTickets = tickets.filter(t => {
    if (!t.assigned_to) return false;
    if (myUserId && t.assigned_to === myUserId) return true;
    return !!myName && (t.assigned_to_profile?.full_name || '').trim().toLowerCase() === myName;
  });
  const statusCounts = countTicketsByStatus(myTickets);
  const last24 = computeLast24hResponse(myTickets as any[]);
  const breachedTickets = myTickets.filter(t => isTicketSlaBreached(t, nowMs || Date.now()));

  const openCount = statusCounts.Open + statusCounts['In Progress'];
  const resolvedCount = statusCounts.Closed;
  const escalatedCount = statusCounts.Escalated;
  const closedNotEscalated = myTickets.filter(t => normalizeTicketStatus(t.status) === 'Closed').length;
  // Proxy CSAT: share of closed tickets resolved without being left in escalation
  const csat = resolvedCount > 0 ? Math.round((closedNotEscalated / resolvedCount) * 100) : 0;

  const statusChartData = [
    { name: 'Open', value: statusCounts.Open, color: '#3b82f6' },
    { name: 'In Progress', value: statusCounts['In Progress'], color: '#f59e0b' },
    { name: 'Escalated', value: statusCounts.Escalated, color: '#ef4444' },
    { name: 'Closed', value: statusCounts.Closed, color: '#10b981' },
  ];

  const priorityChartData = useMemo(() => (['Urgent', 'High', 'Medium', 'Low'] as const).map(p => ({
    name: p,
    count: myTickets.filter(t => t.priority === p && normalizeTicketStatus(t.status) !== 'Closed').length,
  })), [myTickets]);

  const trendData = useMemo(() => {
    const days: { label: string; key: string; created: number; resolved: number }[] = [];
    const base = nowMs || 0;
    if (!base) return days;
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base - i * 86400000);
      days.push({
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
        created: 0,
        resolved: 0,
      });
    }
    myTickets.forEach(t => {
      const c = new Date(t.created_at).toISOString().slice(0, 10);
      const cd = days.find(d => d.key === c);
      if (cd) cd.created += 1;
      if (normalizeTicketStatus(t.status) === 'Closed') {
        const r = new Date((t.resolved_at || t.updated_at) as string).toISOString().slice(0, 10);
        const rd = days.find(d => d.key === r);
        if (rd) rd.resolved += 1;
      }
    });
    return days;
  }, [myTickets, nowMs]);

  const recentTickets = [...myTickets]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5);

  async function addNote() {
    if (!newNote.content.trim() || !newNote.ticketId.trim()) {
      setNoteError('Ticket ID and note content are required.');
      return;
    }
    setNoteError('');
    setSavingNote(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      // Find matching ticket in DB
      const matchingTicket = tickets.find(t => t.ticket_number === newNote.ticketId || t.id === newNote.ticketId);
      if (matchingTicket) {
        const { error } = await supabase.from('ticket_notes').insert({
          ticket_id: matchingTicket.id,
          author_id: user?.id || null,
          author_name: currentUser.name || user?.email || 'Agent',
          content: newNote.content.trim(),
          is_internal: true,
        });
        if (error) {
          setNoteError('Failed to save note. Please try again.');
          setSavingNote(false);
          return;
        }
        // Reload notes from DB so all users see it
        await loadNotes();
      } else {
        setNoteError('Ticket not found. Please check the Ticket ID.');
        setSavingNote(false);
        return;
      }

      setNewNote({ ticketId: '', customer: '', content: '' });
      setShowNoteForm(false);
      showToast('Internal note saved successfully');
      crmStore.addActivity({
        type: 'ticket',
        message: `Internal note added on #${newNote.ticketId}`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'PencilSquareIcon',
        color: 'text-amber-600',
        bg: 'bg-amber-50',
      });
    } catch {
      setNoteError('Failed to save note. Please try again.');
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <div className="space-y-6 fade-in">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-4 right-4 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600">
          {toastMsg}
        </div>
      )}

      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            Welcome back, {currentUser.name} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {dateStr || 'Thursday, 21 August 2026'} · Customer Support Dashboard
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Brand toggle — Head of Support / legacy roles only; brand-locked agents see a fixed badge */}
          {!isBrandLocked && (
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              {(['All', '1Tech Academy', 'Qwikkie'] as const).map(app => (
                <button
                  key={app}
                  onClick={() => { setContextApp(app); setActiveStatusFilter('All'); }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${contextApp === app ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {app}
                </button>
              ))}
            </div>
          )}
          {isBrandLocked && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-50 border border-purple-200">
              <Icon name="BuildingOfficeIcon" size={14} className="text-purple-600" />
              <span className="text-xs font-semibold text-purple-700">{fixedBrand}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200">
            <Icon name="ShieldCheckIcon" size={14} className="text-blue-600" />
            <span className="text-xs font-medium text-blue-700">Support Agent</span>
          </div>
        </div>
      </div>

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Open Complaints', value: String(openCount), sub: `${statusCounts.Open} new · ${statusCounts['In Progress']} in progress`, icon: 'InboxIcon', bg: 'bg-blue-50', color: 'text-blue-600', ring: 'border-blue-200' },
          { label: 'Resolved Complaints', value: String(resolvedCount), sub: `${escalatedCount} escalated`, icon: 'CheckCircleIcon', bg: 'bg-emerald-50', color: 'text-emerald-600', ring: 'border-emerald-200' },
          { label: 'Avg Response Time', value: formatHoursFromMinutes(last24.avgResponseMins), sub: `Last 24h · ${last24.responseCount} response${last24.responseCount === 1 ? '' : 's'}`, icon: 'BoltIcon', bg: 'bg-sky-50', color: 'text-sky-600', ring: 'border-sky-200' },
          { label: 'Customer Satisfaction', value: `${csat}%`, sub: csat >= 80 ? 'Good' : csat >= 60 ? 'Fair' : 'Needs attention', icon: 'FaceSmileIcon', bg: 'bg-amber-50', color: 'text-amber-600', ring: 'border-amber-200' },
        ].map(card => (
          <div key={card.label} className={`rounded-xl border ${card.ring} ${card.bg} p-4`}>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-muted-foreground">{card.label}</p>
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                <Icon name={card.icon as Parameters<typeof Icon>[0]['name']} size={16} className={card.color} />
              </div>
            </div>
            <p className={`text-3xl font-bold mt-2 ${card.color}`}>{loadingTickets ? '…' : card.value}</p>
            <p className="text-xs text-muted-foreground mt-1">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Secondary stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center">
              <Icon name="TicketIcon" size={20} className="text-slate-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800">My Assigned Tickets</p>
              <p className="text-xs text-slate-600">Total assigned to you</p>
            </div>
          </div>
          <span className="text-2xl font-bold text-slate-700">{loadingTickets ? '…' : myTickets.length}</span>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center">
              <Icon name="ExclamationCircleIcon" size={20} className="text-red-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-red-800">SLA Breached</p>
              <p className="text-xs text-red-700">Past the 8-hour deadline</p>
            </div>
          </div>
          <span className="text-2xl font-bold text-red-700">{loadingTickets ? '…' : breachedTickets.length}</span>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-card rounded-xl border border-border p-5">
          <h2 className="text-sm font-semibold text-foreground">Tickets by Status</h2>
          <p className="text-xs text-muted-foreground mb-2">{contextApp === 'All' ? 'All brands' : contextApp}</p>
          {myTickets.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No tickets yet</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie data={statusChartData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={2}>
                    {statusChartData.map(s => <Cell key={s.name} fill={s.color} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 mt-1">
                {statusChartData.map(s => (
                  <span key={s.name} className="flex items-center gap-1 text-xs text-muted-foreground">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />{s.name} ({s.value})
                  </span>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="bg-card rounded-xl border border-border p-5">
          <h2 className="text-sm font-semibold text-foreground">Active Tickets by Priority</h2>
          <p className="text-xs text-muted-foreground mb-2">Excludes closed tickets</p>
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={priorityChartData} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
              <Bar dataKey="count" name="Tickets" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-card rounded-xl border border-border p-5">
          <h2 className="text-sm font-semibold text-foreground">Last 7 Days</h2>
          <p className="text-xs text-muted-foreground mb-2">Received vs resolved</p>
          <ResponsiveContainer width="100%" height={210}>
            <AreaChart data={trendData} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip />
              <Area type="monotone" dataKey="created" name="Received" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.15} />
              <Area type="monotone" dataKey="resolved" name="Resolved" stroke="#10b981" fill="#10b981" fillOpacity={0.15} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Latest tickets — compact, links to full records */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Latest Tickets</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Most recently created first{loadingTickets && ' · Loading…'}</p>
          </div>
          <Link href="/customer-support-desk" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
            View detailed records
            <Icon name="ArrowRightIcon" size={12} />
          </Link>
        </div>
        <div className="divide-y divide-border">
          {recentTickets.map((ticket) => (
            <div key={ticket.id} className="px-5 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-xs font-mono text-primary font-semibold">#{ticket.ticket_number}</span>
                <span className="text-sm text-foreground truncate">{ticket.subject}</span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {isTicketSlaBreached(ticket, nowMs || Date.now()) && (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700 border border-red-200">SLA Breached</span>
                )}
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColors[ticket.status] || 'bg-gray-100 text-gray-600'}`}>
                  {ticket.status}
                </span>
              </div>
            </div>
          ))}
          {!loadingTickets && recentTickets.length === 0 && (
            <div className="px-5 py-8 text-center text-sm text-muted-foreground">No tickets for this selection</div>
          )}
        </div>
      </div>

      {/* Internal Notes — fully functional, persisted to DB */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Internal Notes</h2>
              <span className="badge bg-amber-100 text-amber-700 text-xs">Internal Only</span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Private notes — not visible to customers · Visible to Admin & Support Agents</p>
          </div>
          <button
            onClick={() => { setShowNoteForm(!showNoteForm); setNoteError(''); }}
            className="btn-primary text-xs gap-1.5"
          >
            <Icon name="PlusIcon" size={14} />
            Add Note
          </button>
        </div>

        {showNoteForm && (
          <div className="px-5 py-4 border-b border-border bg-amber-50/40">
            <div className="flex items-center gap-2 mb-3">
              <Icon name="LockClosedIcon" size={14} className="text-amber-600" />
              <span className="text-xs font-semibold text-amber-700">Internal Note — Not visible to customers</span>
            </div>
            {noteError && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{noteError}</div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Ticket ID *</label>
                <input
                  type="text"
                  placeholder="e.g. TKT-0847"
                  value={newNote.ticketId}
                  onChange={e => setNewNote(p => ({ ...p, ticketId: e.target.value }))}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">Customer Name</label>
                <input
                  type="text"
                  placeholder="Customer name"
                  value={newNote.customer}
                  onChange={e => setNewNote(p => ({ ...p, customer: e.target.value }))}
                  className="input-field text-sm"
                />
              </div>
            </div>
            <div className="mb-3">
              <label className="block text-xs font-semibold text-foreground mb-1">Note *</label>
              <textarea
                rows={3}
                placeholder="Write your internal note here..."
                value={newNote.content}
                onChange={e => setNewNote(p => ({ ...p, content: e.target.value }))}
                className="input-field text-sm resize-none"
              />
            </div>
            <div className="flex gap-2">
              <button onClick={addNote} disabled={savingNote} className="btn-primary text-xs">
                {savingNote ? 'Saving…' : 'Save Note'}
              </button>
              <button onClick={() => { setShowNoteForm(false); setNoteError(''); }} className="btn-secondary text-xs">Cancel</button>
            </div>
          </div>
        )}

        <div className="divide-y divide-border">
          {loadingNotes && (
            <div className="px-5 py-8 text-center text-sm text-muted-foreground">Loading notes…</div>
          )}
          {!loadingNotes && notes.slice(0, 5).map((note) => (
            <div key={note.id} className="px-5 py-4">
              <div className="flex items-center gap-2 mb-1.5">
                <Icon name="LockClosedIcon" size={12} className="text-amber-500" />
                <span className="text-xs font-mono text-primary font-semibold">#{note.ticketId}</span>
                <span className="text-xs text-muted-foreground">·</span>
                <span className="text-xs font-medium text-foreground">{note.customer}</span>
                <span className="badge bg-amber-100 text-amber-700 text-xs ml-1">Internal</span>
                <span className="ml-auto text-xs text-muted-foreground">{note.createdAt}</span>
              </div>
              <p className="text-sm text-foreground leading-relaxed">{note.content}</p>
              <p className="text-xs text-muted-foreground mt-1.5">— {note.author}</p>
            </div>
          ))}
          {!loadingNotes && notes.length === 0 && (
            <div className="px-5 py-8 text-center text-sm text-muted-foreground">No internal notes yet</div>
          )}
        </div>
      </div>
    </div>
  );
}
