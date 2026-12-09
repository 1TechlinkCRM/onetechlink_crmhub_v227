'use client';
import React, { useState, useCallback, useEffect } from 'react';
import Icon from '@/components/ui/AppIcon';
import { createClient } from '@/lib/supabase/client';
import { crmStore, userFixedBrand, BRAND_SUPPORT_ROLES } from '@/lib/crmStore';
import { fetchContacts, ContactRow } from '@/lib/supabase/crmService';

interface Toast { id: number; msg: string; type: 'success' | 'info' | 'error' }

const CHANNELS = ['Email', 'WhatsApp', 'Phone', 'App', 'Website', 'Instagram', 'X (Twitter)'];
const TYPES = ['Complaint', 'Inquiry', 'Request'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const SUPPORT_BRANDS = ['1Tech Academy', 'Qwikkie'] as const;
type SupportBrand = typeof SUPPORT_BRANDS[number];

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

interface AgentOption {
  id: string;
  full_name: string;
}

export default function SupportDeskHeader({ onTicketCreated, brandView = '1Tech Academy', canCreateTicket = true }: SupportDeskHeaderProps) {
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [brandContacts, setBrandContacts] = useState<ContactRow[]>([]);
  const [brandAgents, setBrandAgents] = useState<AgentOption[]>([]);
  const [form, setForm] = useState({
    contactId: '',
    company: '', subject: '', type: 'Inquiry', channel: 'Email', priority: 'Medium',
    assignedAgent: '',
    brand: brandView as SupportBrand,
  });

  const currentUser = crmStore.currentUser;
  const isHeadCS = currentUser.role === 'Head of Customer Support';
  const isAdmin = currentUser.role === 'CRM Admin' || currentUser.role === 'System Admin';
  // Brand-locked agents always create tickets for their own brand — no dropdown
  const fixedBrand = userFixedBrand(currentUser.role);
  const canChooseBrand = (isHeadCS || isAdmin) && !fixedBrand;
  const activeBrand: SupportBrand = (fixedBrand as SupportBrand) || form.brand;
  // Support users can only assign to themselves; Head of CS and Admin can assign to any agent
  const canAssignToOthers = isHeadCS || isAdmin;

  // Load the selected brand's contacts + active agents whenever the brand changes
  useEffect(() => {
    if (!showNewTicket) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const [contactsRes, agentsRes] = await Promise.all([
        fetchContacts({ brand: activeBrand }),
        supabase
          .from('user_profiles')
          .select('id, full_name')
          .in('role', ['Customer Support', 'Customer Support 1Tech Academy', 'Customer Support Qwikkie', 'Head of Customer Support'])
          .eq('brand', activeBrand)
          .eq('is_active', true)
          .order('full_name'),
      ]);
      if (cancelled) return;
      setBrandContacts(contactsRes || []);
      setBrandAgents((agentsRes.data as AgentOption[]) || []);
    })();
    return () => { cancelled = true; };
  }, [showNewTicket, activeBrand]);

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  function handleBrandChange(next: SupportBrand) {
    // Changing brand clears prior contact / agent selections and reloads dropdowns
    setForm(f => ({ ...f, brand: next, contactId: '', assignedAgent: '' }));
  }

  function validateForm() {
    const errors: Record<string, string> = {};
    if (!form.contactId) errors.contact = 'Please select a contact for this brand';
    if (!form.subject.trim()) errors.subject = 'Subject is required';
    if (!canChooseBrand && !activeBrand) errors.brand = 'Brand is required';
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

      // ── Backend validation: brand / contact / agent consistency ──
      // Re-fetch the chosen contact and confirm it really belongs to the
      // selected brand (RLS also scopes this query to the caller's brand).
      const selectedContact = brandContacts.find(c => c.id === form.contactId);
      const { data: contactCheck } = await supabase
        .from('contacts')
        .select('id, full_name, brand')
        .eq('id', form.contactId)
        .maybeSingle();
      if (!contactCheck || contactCheck.brand !== activeBrand) {
        setFormErrors({ contact: 'Selected contact does not belong to this brand' });
        setSaving(false);
        return;
      }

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

      // Determine assigned agent UUID — verified against the selected brand
      let assignedToId: string | null = null;
      let assignedByIdForTicket: string | null = null;
      let assignedAgentName = '';

      if (canAssignToOthers && form.assignedAgent) {
        const agentOption = brandAgents.find(a => a.id === form.assignedAgent);
        const { data: agentProfile } = await supabase
          .from('user_profiles')
          .select('id, full_name, brand')
          .eq('id', form.assignedAgent)
          .eq('brand', activeBrand)
          .eq('is_active', true)
          .maybeSingle();
        if (!agentProfile) {
          setFormErrors({ assignedAgent: 'Selected agent is not an active agent of this brand' });
          setSaving(false);
          return;
        }
        assignedToId = agentProfile.id;
        assignedAgentName = agentOption?.full_name || agentProfile.full_name;
        assignedByIdForTicket = createdBy;
      } else if (!canAssignToOthers && form.assignedAgent === 'self') {
        // Regular support user: can only assign to themselves
        assignedToId = createdBy;
        assignedAgentName = currentUser.name;
        assignedByIdForTicket = createdBy;
      }

      const ticketPayload: Record<string, unknown> = {
        ticket_number: ticketNum,
        subject: form.subject.trim(),
        contact_name: (contactCheck.full_name as string) || selectedContact?.full_name || '',
        company: form.company.trim() || null,
        ticket_type: form.type,
        channel: validSource,
        priority: form.priority,
        status: assignedToId ? 'In Progress' : 'Open',
        ticket_source: validSource,
        sla_deadline: slaDeadline,
        sla_minutes_left: slaMinutesLeft,
        created_by: createdBy,
        brand: activeBrand,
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
        const agentMsg = assignedToId ? ` · Assigned to ${assignedAgentName}` : '';
        addToast(`Ticket ${createdTicketNum} created and shared with support team${agentMsg}`);
        // Update crmStore activity feed
        crmStore.addActivity({
          type: 'ticket',
          message: `New ticket ${createdTicketNum} created for ${activeBrand} — ${form.subject.trim()}${agentMsg}`,
          actor: crmStore.currentUser.name,
          time: 'just now',
          icon: 'TicketIcon',
          color: 'text-blue-500',
          bg: 'bg-blue-50',
          department: 'Support',
          brand: activeBrand,
        });

        // Reset form and close modal
        setForm({ contactId: '', company: '', subject: '', type: 'Inquiry', channel: 'Email', priority: 'Medium', assignedAgent: '', brand: brandView });
        setShowNewTicket(false);
        onTicketCreated?.();
      }
    } catch (err: unknown) {
      console.error('Unexpected error creating ticket:', err);
      addToast('Failed to create ticket. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  }, [form, onTicketCreated, canAssignToOthers, activeBrand, brandAgents, brandContacts, currentUser.name, brandView]);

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
              {/* Brand — mandatory dropdown for Head of CS / Admin; fixed for brand-locked agents */}
              {canChooseBrand ? (
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand *</label>
                  <select
                    value={form.brand}
                    onChange={e => handleBrandChange(e.target.value as SupportBrand)}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    {SUPPORT_BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              ) : (
                <div className="flex items-center gap-2 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                  <Icon name="BuildingOfficeIcon" size={15} className="text-purple-600 flex-shrink-0" />
                  <p className="text-xs text-purple-700 font-medium">Brand: <span className="font-bold">{activeBrand}</span></p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Contact *</label>
                <select
                  value={form.contactId}
                  onChange={e => setForm(f => ({ ...f, contactId: e.target.value }))}
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.contact ? 'border-red-400' : 'border-border'}`}
                >
                  <option value="">— Select a {activeBrand} contact —</option>
                  {brandContacts.map(c => (
                    <option key={c.id} value={c.id}>{c.full_name}{c.email ? ` (${c.email})` : ''}</option>
                  ))}
                </select>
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
                    // Head of CS / Admin: only active agents of the selected brand
                    <select value={form.assignedAgent} onChange={e => setForm(f => ({ ...f, assignedAgent: e.target.value }))}
                      className={`w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.assignedAgent ? 'border-red-400' : ''}`}>
                      <option value="">— Unassigned —</option>
                      {brandAgents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                    </select>
                  ) : (
                    // Regular support user: can only assign to self
                    <select value={form.assignedAgent} onChange={e => setForm(f => ({ ...f, assignedAgent: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                      <option value="">— Unassigned —</option>
                      <option value="self">Assign to myself</option>
                    </select>
                  )}
                  {formErrors.assignedAgent && <p className="text-xs text-red-600 mt-1">{formErrors.assignedAgent}</p>}
                </div>
              </div>

              {/* Auto-share notice */}
              <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <Icon name="InformationCircleIcon" size={15} className="text-blue-600 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-blue-700">
                  This {activeBrand} ticket will be automatically visible to the {activeBrand} customer-support team.
                  {canAssignToOthers && form.assignedAgent && ` It will be assigned to ${brandAgents.find(a => a.id === form.assignedAgent)?.full_name || 'the selected agent'}.`}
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
