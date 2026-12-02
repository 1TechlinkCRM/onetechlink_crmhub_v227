'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import { addTicketNote, fetchTicketNotes, fetchTicketHistory, addTicketHistory, updateTicketStatus, markTicketAttended, TicketRow, fetchTicketAttachments, uploadTicketAttachment, deleteTicketAttachment, TicketAttachment, subscribeToTicketNotes, ticketSlaMinutesLeft, ticketSlaDeadlineMs, isTicketSlaBreached, isTicketSlaMet, normalizeTicketStatus } from '@/lib/supabase/crmService';
import { createClient } from '@/lib/supabase/client';
import { crmStore } from '@/lib/crmStore';

const historyColors: Record<string, string> = {
  system: 'bg-slate-100 text-slate-500',
  assign: 'bg-blue-100 text-blue-600',
  status: 'bg-amber-100 text-amber-600',
  note: 'bg-purple-100 text-purple-600',
  escalate: 'bg-red-100 text-red-600',
};

const historyIcons: Record<string, string> = {
  system: 'CpuChipIcon',
  assign: 'UserIcon',
  status: 'ArrowPathIcon',
  note: 'PencilSquareIcon',
  escalate: 'ArrowUpCircleIcon',
};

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

// Valid status options — "Resolved" and "Assigned" removed; "Closed" is final status
const TICKET_STATUSES = ['Open', 'In Progress', 'Escalated', 'Closed'];

const REPLY_PREFIX = '[Customer Reply] ';

interface NoteItem {
  id: string;
  author_name: string;
  content: string;
  created_at: string;
}

interface HistoryItem {
  id: string;
  actor_name: string;
  action: string;
  history_type: string;
  created_at: string;
}

interface Toast { id: number; msg: string; type: 'success' | 'error' | 'info' }

interface TicketDetailDrawerProps {
  ticket: TicketRow;
  onClose: () => void;
}

export default function TicketDetailDrawer({ ticket, onClose }: TicketDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<'details' | 'history' | 'notes' | 'reply'>('details');
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const [slaNow, setSlaNow] = useState(0);
  // Set locally the moment the agent attends to the ticket, so the SLA flips to Met without waiting for a refetch
  const [attendedAtLocal, setAttendedAtLocal] = useState<string | null>((ticket as any).first_response_at || null);

  // Record the first time the ticket is attended to (idempotent in the database)
  const markAttended = useCallback(() => {
    setAttendedAtLocal(prev => prev || new Date().toISOString());
    markTicketAttended(ticket.id);
  }, [ticket.id]);

  // Live clock so the SLA countdown ticks in real time
  useEffect(() => {
    setSlaNow(Date.now());
    const timer = setInterval(() => setSlaNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [submittingReply, setSubmittingReply] = useState(false);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [selectedStatus, setSelectedStatus] = useState(ticket.status === 'Resolved' ? 'Closed' : ticket.status === 'Assigned' ? 'In Progress' : ticket.status);
  const [submittingNote, setSubmittingNote] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentUser = crmStore.currentUser;
  const isAdmin = currentUser.role === 'CRM Admin';
  const isHeadCS = currentUser.role === 'Head of Customer Support';
  const canManageTickets = isAdmin || isHeadCS;

  // Check if current user is the assigned agent for this ticket.
  // Start from the id held in the store so the check is correct on first render,
  // then confirm with the live auth session.
  const [currentUserId, setCurrentUserId] = useState<string | null>(currentUser.id || null);
  const [identityResolved, setIdentityResolved] = useState<boolean>(!!currentUser.id);
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setCurrentUserId(data.user.id);
      setIdentityResolved(true);
    }).catch(() => setIdentityResolved(true));
  }, []);

  const assignedName = (ticket.assigned_to_profile?.full_name || '').trim().toLowerCase();
  const isAssignedAgent = !!ticket.assigned_to && (
    (!!currentUserId && ticket.assigned_to === currentUserId) ||
    (!!currentUser.id && ticket.assigned_to === currentUser.id) ||
    (!!assignedName && assignedName === (currentUser.name || '').trim().toLowerCase())
  );
  // Actions are enabled for: Head of CS, Admin, or the assigned agent
  // An escalated ticket is locked for the agent until it is reassigned back to them
  const isEscalatedLocked = !canManageTickets && normalizeTicketStatus(selectedStatus || ticket.status) === 'Escalated';
  const canPerformActions = canManageTickets || (isAssignedAgent && !isEscalatedLocked);

  // A transferred/assigned ticket stays "Open" until the assignee opens it,
  // at which point it moves to "In Progress"
  const pickedUpRef = useRef(false);
  useEffect(() => {
    if (pickedUpRef.current) return;
    if (!currentUserId || !ticket.assigned_to || ticket.assigned_to !== currentUserId) return;
    if (ticket.status !== 'Open') return;
    pickedUpRef.current = true;
    (async () => {
      const ok = await updateTicketStatus(ticket.id, 'In Progress');
      if (ok) {
        setSelectedStatus('In Progress');
        markAttended();
        const actorName = currentUser.name || 'Agent';
        await addTicketHistory(ticket.id, currentUserId, actorName, `Ticket opened and picked up by ${actorName}. Status changed to In Progress.`, 'status');
        loadHistory();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId, ticket.id, ticket.assigned_to, ticket.status]);

  // Ticket is closed — disable reassign for regular agents only
  const isClosed = selectedStatus === 'Closed' || ticket.status === 'Closed';

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  const loadNotes = useCallback(async () => {
    const data = await fetchTicketNotes(ticket.id);
    setNotes(data as NoteItem[]);
  }, [ticket.id]);

  const loadHistory = useCallback(async () => {
    const data = await fetchTicketHistory(ticket.id);
    setHistory(data as HistoryItem[]);
  }, [ticket.id]);

  const loadAttachments = useCallback(async () => {
    const data = await fetchTicketAttachments(ticket.id);
    setAttachments(data);
  }, [ticket.id]);

  useEffect(() => {
    loadNotes();
    loadHistory();
    loadAttachments();

    const unsub = subscribeToTicketNotes(ticket.id, () => {
      loadNotes();
      loadHistory();
      loadAttachments();
    });
    return unsub;
  }, [loadNotes, loadHistory, loadAttachments, ticket.id]);

  async function handleFileUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadingFile(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const uploaderId = user?.id || null;
      const uploaderName = currentUser.name || user?.email || 'Agent';

      let successCount = 0;
      let failCount = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 10 * 1024 * 1024) {
          addToast(`${file.name} exceeds 10 MB limit`, 'error');
          failCount++;
          continue;
        }
        const result = await uploadTicketAttachment(ticket.id, uploaderId, uploaderName, file);
        if (result.success) {
          successCount++;
        } else {
          addToast(`Failed to upload ${file.name}: ${result.error}`, 'error');
          failCount++;
        }
      }
      if (successCount > 0) {
        await loadAttachments();
        await addTicketHistory(ticket.id, user?.id || '', uploaderName, `${successCount} attachment${successCount > 1 ? 's' : ''} uploaded`, 'note');
        await loadHistory();
        addToast(`${successCount} file${successCount > 1 ? 's' : ''} uploaded successfully`);
      }
      void failCount;
    } catch {
      addToast('Upload failed. Please try again.', 'error');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleDeleteAttachment(att: TicketAttachment) {
    const ok = await deleteTicketAttachment(att.id, att.storage_path);
    if (ok) {
      await loadAttachments();
      addToast('Attachment removed');
    } else {
      addToast('Failed to remove attachment', 'error');
    }
  }

  function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function getFileIcon(mimeType: string): string {
    if (mimeType.startsWith('image/')) return 'PhotoIcon';
    if (mimeType === 'application/pdf') return 'DocumentTextIcon';
    if (mimeType.startsWith('audio/')) return 'MusicalNoteIcon';
    if (mimeType.startsWith('video/')) return 'FilmIcon';
    return 'DocumentIcon';
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setSubmittingNote(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const authorId = user?.id || null;
      const authorName = currentUser.name || user?.email || 'Agent';
      const ok = await addTicketNote(ticket.id, authorId, authorName, note.trim());
      if (ok) {
        markAttended();
        await addTicketHistory(ticket.id, user?.id || '', authorName, `Internal note added: "${note.trim().slice(0, 60)}${note.length > 60 ? '…' : ''}"`, 'note');
        await loadNotes();
        await loadHistory();
        setNote('');
        addToast('Note added to ticket');

        // Log to activity store
        const { crmStore: store } = await import('@/lib/crmStore');
        const ticketBrand = (ticket as any).brand as '1Tech Academy' | 'Qwikkie' | undefined;
        store.addActivity({
          type: 'ticket',
          message: `Note added to ticket ${ticket.ticket_number} by ${authorName}`,
          actor: authorName,
          time: 'just now',
          icon: 'PencilSquareIcon',
          color: 'text-purple-500',
          bg: 'bg-purple-50',
          brand: ticketBrand || '1Tech Academy',
          department: 'Support',
        });
      } else {
        addToast('Failed to save note', 'error');
      }
    } catch {
      addToast('Failed to save note', 'error');
    } finally {
      setSubmittingNote(false);
    }
  }

  async function handleStatusChange(s: string) {
    // Prevent changing status if ticket is already closed — unless user can manage tickets
    if (isClosed && !canManageTickets) {
      addToast('This ticket is closed. Only Admin or Head of Support can reopen it.', 'error');
      return;
    }
    setSelectedStatus(s);
    const ok = await updateTicketStatus(ticket.id, s);
    if (ok) {
      if (s !== 'Open') markAttended();
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        const actorName = currentUser.name || user?.email || 'Agent';
        const assignedAgent = ticket.assigned_to_profile?.full_name || 'Unassigned';
        const assignedBy = ticket.assigned_by_profile?.full_name || ticket.transferred_by_profile?.full_name || currentUser.name;
        
        let historyMsg = `Status changed to ${s}`;
        if (s === 'Closed') {
          historyMsg = `Ticket closed by ${actorName}. Assigned agent: ${assignedAgent}. Assigned by: ${assignedBy}.`;
        } else if (s === 'In Progress') {
          historyMsg = `Ticket opened and in progress by ${assignedAgent}. Assigned by: ${assignedBy}.`;
        } else if (s === 'Escalated') {
          historyMsg = `Ticket escalated by ${actorName}. Assigned agent: ${assignedAgent}.`;
        }
        
        await addTicketHistory(ticket.id, user?.id || '', actorName, historyMsg, s === 'Escalated' ? 'escalate' : 'status');
        await loadHistory();

        // Log to activity store for real-time activity log visibility
        const { crmStore } = await import('@/lib/crmStore');
        const ticketBrand = (ticket as any).brand as '1Tech Academy' | 'Qwikkie' | undefined;
        if (s === 'Escalated') {
          crmStore.addActivity({
            type: 'ticket',
            message: `Ticket ${ticket.ticket_number} escalated by ${actorName} — assigned agent: ${assignedAgent}`,
            actor: actorName,
            time: 'just now',
            icon: 'ArrowUpCircleIcon',
            color: 'text-red-500',
            bg: 'bg-red-50',
            brand: ticketBrand || '1Tech Academy',
            department: 'Support',
          });
        } else if (s === 'Closed') {
          crmStore.addActivity({
            type: 'ticket',
            message: `Ticket ${ticket.ticket_number} resolved & closed by ${actorName}`,
            actor: actorName,
            time: 'just now',
            icon: 'CheckCircleIcon',
            color: 'text-green-600',
            bg: 'bg-green-50',
            brand: ticketBrand || '1Tech Academy',
            department: 'Support',
          });
        } else if (s === 'Open') {
          crmStore.addActivity({
            type: 'ticket',
            message: `Ticket ${ticket.ticket_number} reopened by ${actorName}`,
            actor: actorName,
            time: 'just now',
            icon: 'ArrowUturnLeftIcon',
            color: 'text-blue-600',
            bg: 'bg-blue-50',
            brand: ticketBrand || '1Tech Academy',
            department: 'Support',
          });
        } else {
          crmStore.addActivity({
            type: 'ticket',
            message: `Ticket ${ticket.ticket_number} status changed to ${s} by ${actorName}`,
            actor: actorName,
            time: 'just now',
            icon: 'ArrowPathIcon',
            color: 'text-amber-600',
            bg: 'bg-amber-50',
            brand: ticketBrand || '1Tech Academy',
            department: 'Support',
          });
        }
      } catch { /* ignore */ }
      addToast(`Status updated to ${s}`);
    } else {
      addToast('Failed to update status', 'error');
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    const text = reply.trim();
    if (!text) return;
    setSubmittingReply(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const authorName = currentUser.name || user?.email || 'Agent';
      const ok = await addTicketNote(ticket.id, user?.id || null, authorName, `${REPLY_PREFIX}${text}`);
      if (ok) {
        markAttended();
        await addTicketHistory(ticket.id, user?.id || '', authorName, `Reply sent to ${ticket.contact_name}: "${text.slice(0, 60)}${text.length > 60 ? '…' : ''}"`, 'note');
        await loadNotes();
        await loadHistory();
        setReply('');
        addToast('Reply saved on ticket');
      } else {
        addToast('Failed to save reply', 'error');
      }
    } catch {
      addToast('Failed to save reply', 'error');
    } finally {
      setSubmittingReply(false);
    }
  }

  const replies = notes.filter(n => (n.content || '').startsWith(REPLY_PREFIX));
  const internalNotes = notes.filter(n => !(n.content || '').startsWith(REPLY_PREFIX));

  const slaTicket = { ...(ticket as any), status: selectedStatus, first_response_at: attendedAtLocal, resolved_at: (ticket as any).resolved_at || (selectedStatus === 'Closed' && slaNow ? new Date(slaNow).toISOString() : null) };
  const slaBreached = isTicketSlaBreached(slaTicket, slaNow || Date.now());
  const slaMet = isTicketSlaMet(slaTicket);
  const slaMinutes = slaBreached ? 0 : ticketSlaMinutesLeft(ticket as any, slaNow || Date.now());
  const slaDeadline = ticket.created_at
    ? new Date(ticketSlaDeadlineMs(ticket as any)).toLocaleString()
    : '—';
  const createdAt = ticket.created_at
    ? new Date(ticket.created_at).toLocaleString()
    : '—';
  const assignedAt = ticket.assigned_at
    ? new Date(ticket.assigned_at).toLocaleString()
    : '—';

  return (
    <>
      {/* Toast */}
      <div className="fixed top-4 right-4 z-[60] space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      {/* Backdrop */}
      <div className="fixed inset-0 bg-foreground/20 z-40" onClick={onClose} />

      {/* Drawer */}
      <div className="fixed right-0 top-0 h-full w-full max-w-lg bg-card border-l border-border shadow-drawer z-50 flex flex-col slide-in-right">
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="font-mono text-sm font-bold text-primary">{ticket.ticket_number}</span>
              <span className={`badge ${priorityBadge[ticket.priority] || 'bg-gray-100 text-gray-600'} text-xs`}>{ticket.priority}</span>
              <span className={`badge ${statusBadge[selectedStatus] || 'bg-gray-100 text-gray-600'} text-xs`}>{selectedStatus}</span>
              {isClosed && (
                <span className="badge bg-slate-200 text-slate-600 text-xs flex items-center gap-1">
                  <Icon name="LockClosedIcon" size={10} />
                  Closed
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-foreground leading-snug max-w-sm">{ticket.subject}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5 flex-shrink-0 mt-0.5">
            <Icon name="XMarkIcon" size={18} />
          </button>
        </div>

        {/* Quick actions */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-border bg-muted/30 flex-shrink-0 flex-wrap">
          <select
            value={selectedStatus}
            onChange={(e) => handleStatusChange(e.target.value)}
            disabled={(isClosed && !canManageTickets) || !canPerformActions}
            className="input-field py-1.5 text-xs w-auto pr-7 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {TICKET_STATUSES.map((s) => (
              <option key={`ds-${s}`} value={s}>{s}</option>
            ))}
          </select>
          {!isClosed && canPerformActions && (
            <button
              onClick={() => handleStatusChange('Escalated')}
              className="btn-ghost text-xs gap-1 border border-amber-200 text-amber-700 hover:bg-amber-50 py-1.5"
            >
              <Icon name="ArrowUpCircleIcon" size={13} />
              Escalate
            </button>
          )}
          {!isClosed && canManageTickets && (
            <button
              onClick={() => handleStatusChange('Closed')}
              className="btn-ghost text-xs gap-1 border border-slate-200 text-slate-700 hover:bg-slate-50 py-1.5"
            >
              <Icon name="CheckCircleIcon" size={13} />
              Resolve & Close
            </button>
          )}
          {isClosed && canManageTickets && (
            <button
              onClick={() => handleStatusChange('Open')}
              className="btn-ghost text-xs gap-1 border border-green-200 text-green-700 hover:bg-green-50 py-1.5"
            >
              <Icon name="ArrowUturnLeftIcon" size={13} />
              Reopen
            </button>
          )}
          {canPerformActions && (
            <button
              onClick={() => { setActiveTab('reply'); }}
              className="btn-primary text-xs gap-1 py-1.5 ml-auto"
            >
              <Icon name="ChatBubbleLeftIcon" size={13} />
              Reply
            </button>
          )}
          {canPerformActions && (
            <button
              onClick={() => { setActiveTab('notes'); }}
              className="btn-ghost text-xs gap-1 border border-border py-1.5"
            >
              <Icon name="PencilSquareIcon" size={13} />
              Add Note
            </button>
          )}
          {!canPerformActions && identityResolved && (
            <div className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200">
              <Icon name="LockClosedIcon" size={13} className="text-amber-600" />
              <span className="text-xs text-amber-700 font-medium">
                {isEscalatedLocked && isAssignedAgent
                  ? 'View only — ticket escalated. Actions resume if it is reassigned to you.'
                  : ticket.assigned_to_profile?.full_name
                  ? `View only — assigned to ${ticket.assigned_to_profile.full_name}`
                  : 'View only — ticket is unassigned'}
              </span>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border flex-shrink-0">
          {(['details', 'reply', 'history', 'notes'] as const).map((tab) => (
            <button
              key={`dtab-${tab}`}
              onClick={() => setActiveTab(tab)}
              className={`px-5 py-2.5 text-xs font-semibold capitalize transition-colors border-b-2 -mb-px ${
                activeTab === tab
                  ? 'border-primary text-primary' :'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab}
              {tab === 'notes' && internalNotes.length > 0 ? ` (${internalNotes.length})` : ''}
              {tab === 'reply' && replies.length > 0 ? ` (${replies.length})` : ''}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'details' && (
            <div className="p-5 space-y-4">
              {/* Contact info */}
              <div className="card p-4 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contact Information</p>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-primary text-sm font-bold">
                      {(ticket.contact_name || '').split(' ').map((n) => n[0]).join('').slice(0, 2)}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{ticket.contact_name}</p>
                    <p className="text-xs text-muted-foreground">{ticket.company || '—'}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  {[
                    { label: 'Channel', value: ticket.channel },
                    { label: 'Type', value: ticket.ticket_type },
                    { label: 'Created', value: createdAt },
                    { label: 'SLA Deadline', value: slaDeadline },
                    { label: 'Source', value: ticket.ticket_source },
                    { label: 'Current Status', value: selectedStatus },
                  ].map((f) => (
                    <div key={`df-${f.label}`}>
                      <p className="text-xs text-muted-foreground">{f.label}</p>
                      <p className="text-xs font-semibold text-foreground mt-0.5">{f.value}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Workflow / Assignment info */}
              <div className="card p-4 space-y-3 border-l-4 border-l-blue-400">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Workflow & Assignment</p>
                <div className="space-y-2">
                  {ticket.transferred_by_profile && (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
                        <Icon name="ArrowRightCircleIcon" size={12} className="text-orange-600" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Transferred by</p>
                        <p className="text-xs font-semibold text-orange-700">{ticket.transferred_by_profile.full_name}</p>
                      </div>
                    </div>
                  )}
                  {ticket.assigned_by_profile && (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                        <Icon name="UserIcon" size={12} className="text-blue-600" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Assigned by</p>
                        <p className="text-xs font-semibold text-blue-700">{ticket.assigned_by_profile.full_name}</p>
                      </div>
                    </div>
                  )}
                  {ticket.assigned_to_profile ? (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                        <Icon name="UserCircleIcon" size={12} className="text-green-600" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Assigned agent</p>
                        <p className="text-xs font-semibold text-green-700">{ticket.assigned_to_profile.full_name}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                        <Icon name="UserIcon" size={12} className="text-red-500" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Assigned agent</p>
                        <p className="text-xs font-semibold text-red-600">Unassigned</p>
                      </div>
                    </div>
                  )}
                  {ticket.assigned_at && (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0">
                        <Icon name="ClockIcon" size={12} className="text-slate-500" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Assigned at</p>
                        <p className="text-xs font-semibold text-foreground">{assignedAt}</p>
                      </div>
                    </div>
                  )}
                </div>
                {/* Reassign disabled notice for closed tickets */}
                {isClosed && !canManageTickets && (
                  <div className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg mt-2">
                    <Icon name="LockClosedIcon" size={13} className="text-slate-500 flex-shrink-0" />
                    <p className="text-xs text-slate-600">Reassignment is disabled — this ticket has been closed.</p>
                  </div>
                )}
              </div>

              {/* SLA status */}
              <div className={`rounded-xl border p-4 ${slaMinutes <= 0 ? 'bg-red-50 border-red-200' : slaMinutes < 120 ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <Icon
                    name={slaMinutes <= 0 ? 'ExclamationCircleIcon' : slaMinutes < 120 ? 'ExclamationTriangleIcon' : 'ShieldCheckIcon'}
                    size={16}
                    className={slaMinutes <= 0 ? 'text-red-600' : slaMinutes < 120 ? 'text-amber-600' : 'text-green-600'}
                  />
                  <span className={`text-xs font-semibold ${slaMet ? 'text-green-700' : slaMinutes <= 0 ? 'text-red-700' : slaMinutes < 120 ? 'text-amber-700' : 'text-green-700'}`}>
                    {slaMet ? 'SLA Met' : slaBreached ? 'SLA Breached' : slaMinutes < 120 ? 'SLA At Risk' : 'Within SLA'}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Deadline (8h grace): {slaDeadline}
                  {!slaBreached && !slaMet && !isClosed && ` · ${Math.floor(slaMinutes / 60)}h ${slaMinutes % 60}m remaining`}
                </p>
              </div>

              {/* Attachments */}
              <div className="card p-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                  Attachments {attachments.length > 0 && `(${attachments.length})`}
                </p>

                {attachments.length > 0 && (
                  <div className="space-y-2 mb-3">
                    {attachments.map((att) => (
                      <div key={att.id} className="flex items-center gap-2 p-2.5 rounded-lg bg-muted/40 border border-border group">
                        <Icon name={getFileIcon(att.mime_type) as Parameters<typeof Icon>[0]['name']} size={16} className="text-primary flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-foreground truncate">{att.file_name}</p>
                          <p className="text-xs text-muted-foreground">{formatFileSize(att.file_size)} · {att.uploader_name}</p>
                        </div>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          {att.public_url && (
                            <a href={att.public_url} target="_blank" rel="noopener noreferrer"
                              className="btn-ghost p-1 text-muted-foreground hover:text-primary" title="Download">
                              <Icon name="ArrowDownTrayIcon" size={13} />
                            </a>
                          )}
                          <button onClick={() => handleDeleteAttachment(att)}
                            className="btn-ghost p-1 text-muted-foreground hover:text-red-600" title="Remove">
                            <Icon name="TrashIcon" size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 border-dashed transition-colors cursor-pointer ${
                    isDragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary hover:bg-muted/30'
                  } ${uploadingFile ? 'opacity-60 pointer-events-none' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => { e.preventDefault(); setIsDragOver(false); handleFileUpload(e.dataTransfer.files); }}
                >
                  {uploadingFile ? (
                    <><Icon name="ArrowPathIcon" size={20} className="text-primary animate-spin" /><span className="text-xs text-muted-foreground">Uploading…</span></>
                  ) : (
                    <>
                      <Icon name="PaperClipIcon" size={20} className="text-muted-foreground" />
                      <span className="text-xs text-muted-foreground text-center">Drop files here or <span className="text-primary font-medium">click to upload</span></span>
                      <span className="text-xs text-muted-foreground/70">Max 10 MB per file</span>
                    </>
                  )}
                </div>
                <input ref={fileInputRef} type="file" multiple className="hidden"
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.mp3,.mp4,.wav,.webm"
                  onChange={(e) => handleFileUpload(e.target.files)} />
              </div>
            </div>
          )}

          {activeTab === 'reply' && (
            <div className="p-5 space-y-4">
              {replies.length === 0 ? (
                <div className="text-center py-4 text-sm text-muted-foreground">No replies to the customer yet</div>
              ) : (
                [...replies].reverse().map(r => (
                  <div key={r.id} className="card p-4 bg-blue-50/50 border-blue-200">
                    <div className="flex items-start gap-2">
                      <Icon name="ChatBubbleLeftIcon" size={14} className="text-blue-600 flex-shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-blue-700">
                          Reply to {ticket.contact_name} · {r.author_name} · {new Date(r.created_at).toLocaleString()}
                        </p>
                        <p className="text-xs text-foreground mt-1 leading-snug whitespace-pre-wrap break-words">{r.content.slice(REPLY_PREFIX.length)}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}

              {canPerformActions ? (
                <form onSubmit={handleSendReply} className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground">Reply to {ticket.contact_name}</label>
                  <textarea
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Write your response to the customer…"
                    rows={5}
                    className="input-field resize-none text-sm"
                  />
                  <p className="text-xs text-muted-foreground">Saved on this ticket only — no email is sent.</p>
                  <button
                    type="submit"
                    disabled={!reply.trim() || submittingReply}
                    className="btn-primary text-xs gap-1.5 w-full py-2"
                  >
                    {submittingReply ? (
                      <><Icon name="ArrowPathIcon" size={13} className="animate-spin" />Saving…</>
                    ) : (
                      <><Icon name="PaperAirplaneIcon" size={13} />Send Reply</>
                    )}
                  </button>
                </form>
              ) : (
                <p className="text-xs text-muted-foreground text-center">Only the assigned agent can reply to this ticket.</p>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="p-5">
              {history.length === 0 ? (
                <div className="text-center py-8 text-sm text-muted-foreground">No history yet</div>
              ) : (
                <div className="relative">
                  <div className="absolute left-3.5 top-0 bottom-0 w-px bg-border" />
                  <div className="space-y-4">
                    {history.map((h) => (
                      <div key={h.id} className="flex gap-3 relative">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 z-10 ${historyColors[h.history_type] || 'bg-slate-100 text-slate-500'}`}>
                          <Icon name={(historyIcons[h.history_type] || 'CpuChipIcon') as Parameters<typeof Icon>[0]['name']} size={13} />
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
              )}
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="p-5 space-y-4">
              {internalNotes.length === 0 ? (
                <div className="text-center py-4 text-sm text-muted-foreground">No notes yet</div>
              ) : (
                internalNotes.map(n => (
                  <div key={n.id} className="card p-4 bg-amber-50/50 border-amber-200">
                    <div className="flex items-start gap-2">
                      <Icon name="PencilSquareIcon" size={14} className="text-amber-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-amber-700">
                          Internal Note · {n.author_name} · {new Date(n.created_at).toLocaleString()}
                        </p>
                        <p className="text-xs text-foreground mt-1 leading-snug">{n.content}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}

              <form onSubmit={handleAddNote} className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground">Add Workflow Note</label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Write a workflow note — describe the action taken, next steps, or updates for the assigned agent…"
                  rows={4}
                  className="input-field resize-none text-sm"
                />
                <button
                  type="submit"
                  disabled={!note.trim() || submittingNote}
                  className="btn-primary text-xs gap-1.5 w-full py-2"
                >
                  {submittingNote ? (
                    <><Icon name="ArrowPathIcon" size={13} className="animate-spin" />Saving…</>
                  ) : (
                    <><Icon name="PencilSquareIcon" size={13} />Add Workflow Note</>
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  );
}