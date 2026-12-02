'use client';
import React, { useState, useCallback } from 'react';
import Icon from '@/components/ui/AppIcon';
import { createClient } from '@/lib/supabase/client';
import { crmStore } from '@/lib/crmStore';

interface Toast { id: number; msg: string; type: 'success' | 'info' | 'error' }

const CHANNELS = ['Email', 'WhatsApp', 'Phone', 'App', 'Website', 'Instagram', 'X (Twitter)'];
const TYPES = ['Complaint', 'Inquiry', 'Request'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

// Customer support agents list
const SUPPORT_AGENTS = [
  { id: 'agent-ngozi', name: 'Ngozi Eze' },
  { id: 'agent-emeka', name: 'Emeka Obi' },
  { id: 'agent-adaora', name: 'Adaora Nwachukwu' },
  { id: 'agent-tunde', name: 'Tunde Bakare' },
  { id: 'agent-chidinma', name: 'Chidinma Eze' },
];

// Valid ticket_source_type enum values in DB
const VALID_SOURCES = ['Social Media', 'Live Chat', 'Email', 'Phone', 'WhatsApp', 'App', 'Website', 'X (Twitter)', 'Instagram'] as const;
type ValidSource = typeof VALID_SOURCES[number];

function toValidSource(channel: string): ValidSource {
  if (VALID_SOURCES.includes(channel as ValidSource)) return channel as ValidSource;
  return 'Email';
}

interface SupportDeskHeaderProps {
  onTicketCreated?: () => void;
  brandView?: '1Tech Academy' | 'Qwikkie';
  canCreateTicket?: boolean;
}

export default function SupportDeskHeader({ onTicketCreated, brandView = '1Tech Academy', canCreateTicket = true }: SupportDeskHeaderProps) {
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    contact: '', company: '', subject: '', type: 'Inquiry', channel: 'Email', priority: 'Medium',
    assignedAgent: '',
    brand: '1Tech Academy' as '1Tech Academy',
  });

  const currentUser = crmStore.currentUser;
  const isHeadCS = currentUser.role === 'Head of Customer Support';
  const isAdmin = currentUser.role === 'CRM Admin';
  // Support users can only assign to themselves; Head of CS and Admin can assign to any agent
  const canAssignToOthers = isHeadCS || isAdmin;

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  function validateForm() {
    const errors: Record<string, string> = {};
    if (!form.contact.trim()) errors.contact = 'Contact name is required';
    if (!form.subject.trim()) errors.subject = 'Subject is required';
    return errors;
  }

  const handleCreate = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setFormErrors({});
    setSaving(true);

    try {
      const supabase = createClient();

      // Generate a unique ticket number using timestamp + random suffix
      const timestamp = Date.now().toString(36).toUpperCase();
      const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
      const ticketNum = `TKT-${timestamp}-${rand}`;

      // SLA deadline: 6 hours from now
      const slaDeadline = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
      const slaMinutesLeft = 360;

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();

      // Check if user has a profile (required for FK constraint on created_by)
      let createdBy: string | null = null;
      if (user?.id) {
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('id')
          .eq('id', user.id)
          .maybeSingle();
        createdBy = profile?.id || null;
      }

      const validSource = toValidSource(form.channel);

      // Determine assigned agent UUID from DB if agent name selected
      let assignedToId: string | null = null;
      let assignedByIdForTicket: string | null = null;

      if (canAssignToOthers && form.assignedAgent) {
        // Head of CS / Admin: can assign to any selected agent
        const { data: agentProfile } = await supabase
          .from('user_profiles')
          .select('id')
          .ilike('full_name', form.assignedAgent)
          .maybeSingle();
        assignedToId = agentProfile?.id || null;
        assignedByIdForTicket = createdBy;
      } else if (!canAssignToOthers && form.assignedAgent === 'self') {
        // Regular support user: can only assign to themselves
        assignedToId = createdBy;
        assignedByIdForTicket = createdBy;
      }

      const ticketPayload: Record<string, unknown> = {
        ticket_number: ticketNum,
        subject: form.subject.trim(),
        contact_name: form.contact.trim(),
        company: form.company.trim() || null,
        ticket_type: form.type,
        channel: validSource,
        priority: form.priority,
        status: assignedToId ? 'In Progress' : 'Open',
        ticket_source: validSource,
        sla_deadline: slaDeadline,
        sla_minutes_left: slaMinutesLeft,
        created_by: createdBy,
        brand: '1Tech Academy',
      };

      if (assignedToId) {
        ticketPayload.assigned_to = assignedToId;
        ticketPayload.assigned_by = assignedByIdForTicket;
        ticketPayload.assigned_at = new Date().toISOString();
      }

      const { data, error } = await supabase
        .from('tickets')
        .insert(ticketPayload)
        .select()
        .single();

      if (error) {
        console.error('Create ticket error:', error.code, error.message, error.details);
        addToast(`Failed to create ticket: ${error.message}`, 'error');
      } else {
        const createdTicketNum = data?.ticket_number || ticketNum;
        const agentMsg = (canAssignToOthers && form.assignedAgent) ? ` · Assigned to ${form.assignedAgent}` : (form.assignedAgent === 'self' ? ' · Assigned to yourself' : '');
        addToast(`Ticket ${createdTicketNum} created and shared with support team${agentMsg}`);
        // Update crmStore activity feed
        crmStore.addActivity({
          type: 'ticket',
          message: `New ticket ${createdTicketNum} created — ${form.subject.trim()}${agentMsg}`,
          actor: crmStore.currentUser.name,
          time: 'just now',
          icon: 'TicketIcon',
          color: 'text-blue-500',
          bg: 'bg-blue-50',
          department: 'Support',
        });

        // Reset form and close modal
        setForm({ contact: '', company: '', subject: '', type: 'Inquiry', channel: 'Email', priority: 'Medium', assignedAgent: '', brand: '1Tech Academy' });
        setShowNewTicket(false);
        onTicketCreated?.();
      }
    } catch (err: unknown) {
      console.error('Unexpected error creating ticket:', err);
      addToast('Failed to create ticket. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  }, [form, onTicketCreated, canAssignToOthers]);

  return (
    <>
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Customer Support Desk</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            All channels · Real-time · Last synced just now
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200">
            <Icon name="ExclamationTriangleIcon" size={14} className="text-red-600" />
            <span className="text-xs font-semibold text-red-700">5 SLA at risk</span>
          </div>
          {canCreateTicket && (
            <button onClick={() => { setShowNewTicket(true); setFormErrors({}); }} className="btn-primary text-xs gap-1.5">
              <Icon name="PlusIcon" size={15} />
              New Ticket
            </button>
          )}
        </div>
      </div>

      {/* New Ticket Modal */}
      {showNewTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">Create New Ticket</h2>
              <button onClick={() => setShowNewTicket(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              {/* Brand — fixed to 1Tech Academy only */}
              <div className="flex items-center gap-2 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                <Icon name="BuildingOfficeIcon" size={15} className="text-purple-600 flex-shrink-0" />
                <p className="text-xs text-purple-700 font-medium">Brand: <span className="font-bold">1Tech Academy</span></p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Contact Name *</label>
                  <input
                    value={form.contact}
                    onChange={e => setForm(f => ({ ...f, contact: e.target.value }))}
                    placeholder="e.g. Oluwaseun Adeyemi"
                    className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.contact ? 'border-red-400' : 'border-border'}`}
                  />
                  {formErrors.contact && <p className="text-xs text-red-600 mt-1">{formErrors.contact}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Company / Account</label>
                  <input
                    value={form.company}
                    onChange={e => setForm(f => ({ ...f, company: e.target.value }))}
                    placeholder="e.g. 1Tech Academy Student"
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Subject / Issue *</label>
                <input
                  value={form.subject}
                  onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
                  placeholder="Brief description of the issue"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.subject ? 'border-red-400' : 'border-border'}`}
                />
                {formErrors.subject && <p className="text-xs text-red-600 mt-1">{formErrors.subject}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Type</label>
                  <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Channel</label>
                  <select value={form.channel} onChange={e => setForm(f => ({ ...f, channel: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {CHANNELS.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Priority</label>
                  <select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Assigned Agent</label>
                  {canAssignToOthers ? (
                    // Head of CS / Admin: can assign to any agent
                    <select value={form.assignedAgent} onChange={e => setForm(f => ({ ...f, assignedAgent: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                      <option value="">— Unassigned —</option>
                      {SUPPORT_AGENTS.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
                    </select>
                  ) : (
                    // Regular support user: can only assign to self
                    <select value={form.assignedAgent} onChange={e => setForm(f => ({ ...f, assignedAgent: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                      <option value="">— Unassigned —</option>
                      <option value="self">Assign to myself</option>
                    </select>
                  )}
                </div>
              </div>

              {/* Auto-share notice */}
              <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <Icon name="InformationCircleIcon" size={15} className="text-blue-600 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-blue-700">
                  This ticket will be automatically visible to all customer-support team members.
                  {canAssignToOthers && form.assignedAgent && ` It will be assigned to ${form.assignedAgent}.`}
                  {!canAssignToOthers && form.assignedAgent === 'self' && ' It will be assigned to you.'}
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewTicket(false)} className="btn-secondary text-sm px-4 py-2">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary text-sm px-4 py-2 gap-1.5">
                  {saving ? (
                    <><Icon name="ArrowPathIcon" size={14} className="animate-spin" />Creating…</>
                  ) : (
                    <><Icon name="PlusIcon" size={14} />Create Ticket</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}