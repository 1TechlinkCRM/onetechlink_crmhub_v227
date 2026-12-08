'use client';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

// ─── TICKETS ─────────────────────────────────────────────────────────────────

export interface TicketRow {
  id: string;
  ticket_number: string;
  subject: string;
  contact_name: string;
  company?: string;
  ticket_type: string;
  channel: string;
  priority: string;
  status: string;
  ticket_source: string;
  transferred_by?: string;
  transferred_to_admin_at?: string;
  assigned_to?: string;
  assigned_by?: string;
  assigned_at?: string;
  first_response_at?: string | null;
  resolved_at?: string | null;
  sla_deadline?: string;
  sla_minutes_left: number;
  brand?: string;
  csat_score?: number | null;
  created_by?: string;
  created_at: string;
  updated_at: string;
  // joined
  transferred_by_profile?: { full_name: string; role: string } | null;
  assigned_to_profile?: { full_name: string; role: string } | null;
  assigned_by_profile?: { full_name: string; role: string } | null;
}

export function ticketRecencyTime(t: { assigned_at?: string | null; created_at: string }): number {
  // Newest created ticket first: ordering is driven by creation time only
  return t.created_at ? new Date(t.created_at).getTime() || 0 : 0;
}

// Newest activity first: a freshly assigned ticket jumps to the top regardless of when it was created
export function sortTicketsByRecency<T extends { assigned_at?: string | null; created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => ticketRecencyTime(b) - ticketRecencyTime(a));
}

// Single source of truth for ticket status groupings so every view tallies.
// Legacy "Resolved" counts as Closed and legacy "Assigned" counts as In Progress.
export function normalizeTicketStatus(status?: string | null): 'Open' | 'In Progress' | 'Escalated' | 'Closed' | string {
  if (status === 'Resolved') return 'Closed';
  if (status === 'Assigned') return 'In Progress';
  return status || 'Open';
}

export function isClosedTicketStatus(status?: string | null): boolean {
  return normalizeTicketStatus(status) === 'Closed';
}

// Every ticket has an 8-hour SLA grace period counted from the time it was created.
export const SLA_GRACE_MS = 8 * 60 * 60 * 1000;

export function ticketSlaDeadlineMs(t: { created_at: string }): number {
  const created = t.created_at ? new Date(t.created_at).getTime() : Date.now();
  return created + SLA_GRACE_MS;
}

// Whole minutes remaining until the SLA deadline (negative once breached).
export function ticketSlaMinutesLeft(t: { created_at: string }, nowMs: number = Date.now()): number {
  return Math.floor((ticketSlaDeadlineMs(t) - nowMs) / 60000);
}

// A ticket's SLA is Met as soon as it is attended to (first response / resolution) within the 8-hour window.
// It is Breached only if it is attended to after the deadline, or is still unattended past the deadline.
export function ticketSlaAttendedAtMs(
  t: { created_at: string; status?: string | null; first_response_at?: string | null; resolved_at?: string | null; updated_at?: string | null; assigned_to?: string | null },
): number | null {
  const candidates: number[] = [];
  if (t.first_response_at) candidates.push(new Date(t.first_response_at).getTime());
  if (normalizeTicketStatus(t.status) === 'Closed') {
    candidates.push(new Date((t.resolved_at || t.updated_at || t.created_at) as string).getTime());
  }
  const valid = candidates.filter(n => !Number.isNaN(n));
  return valid.length ? Math.min(...valid) : null;
}

// True once the ticket has been attended to (before or after the deadline).
export function isTicketSlaAttended(
  t: { created_at: string; status?: string | null; first_response_at?: string | null; resolved_at?: string | null; updated_at?: string | null },
): boolean {
  return ticketSlaAttendedAtMs(t) !== null;
}

// A ticket is breached only when it was attended to after the deadline, or is still unattended past it.
export function isTicketSlaBreached(
  t: { created_at: string; status?: string | null; first_response_at?: string | null; resolved_at?: string | null; updated_at?: string | null },
  nowMs: number = Date.now(),
): boolean {
  const deadline = ticketSlaDeadlineMs(t);
  const attendedAt = ticketSlaAttendedAtMs(t);
  if (attendedAt !== null) return attendedAt > deadline;
  return nowMs > deadline;
}

// A ticket's SLA is "Met" as soon as it has been attended to within the 8-hour window.
export function isTicketSlaMet(
  t: { created_at: string; status?: string | null; first_response_at?: string | null; resolved_at?: string | null; updated_at?: string | null },
): boolean {
  const attendedAt = ticketSlaAttendedAtMs(t);
  return attendedAt !== null && attendedAt <= ticketSlaDeadlineMs(t);
}

export function countTicketsByStatus(rows: Array<{ status?: string | null }>) {
  const counts = { Open: 0, 'In Progress': 0, Escalated: 0, Closed: 0 };
  rows.forEach(t => {
    const s = normalizeTicketStatus(t.status);
    if (s === 'Open' || s === 'In Progress' || s === 'Escalated' || s === 'Closed') counts[s] += 1;
  });
  return counts;
}

export async function fetchTickets(filters?: {
  status?: string;
  priority?: string;
  assignedTo?: string;
  transferredByMarketing?: boolean;
  unassigned?: boolean;
  brand?: string;
}) {
  const supabase = createClient();
  let query = supabase
    .from('tickets')
    .select(`
      *,
      transferred_by_profile:user_profiles!transferred_by(full_name, role),
      assigned_to_profile:user_profiles!assigned_to(full_name, role),
      assigned_by_profile:user_profiles!assigned_by(full_name, role)
    `)
    .order('created_at', { ascending: false });

  if (filters?.status && filters.status !== 'All') {
    query = query.eq('status', filters.status);
  }
  if (filters?.priority && filters.priority !== 'All') {
    query = query.eq('priority', filters.priority);
  }
  if (filters?.assignedTo) {
    query = query.eq('assigned_to', filters.assignedTo);
  }
  if (filters?.transferredByMarketing) {
    query = query.not('transferred_by', 'is', null);
  }
  if (filters?.unassigned) {
    query = query.is('assigned_to', null).not('transferred_by', 'is', null);
  }
  if (filters?.brand) {
    query = query.eq('brand', filters.brand);
  }

  const { data, error } = await query;
  if (error) {
    console.error('fetchTickets error:', error.message);
    // Fallback: fetch tickets without joins if join fails
    let fallbackQuery = supabase
      .from('tickets')
      .select('*')
      .order('created_at', { ascending: false });
    if (filters?.brand) {
      fallbackQuery = fallbackQuery.eq('brand', filters.brand);
    }
    const { data: fallbackData, error: fallbackError } = await fallbackQuery;
    if (fallbackError) { console.error('fetchTickets fallback error:', fallbackError.message); return []; }
    let fallbackRows = (fallbackData || []) as any[];
    if (filters?.status && filters.status !== 'All') fallbackRows = fallbackRows.filter(t => t.status === filters.status);
    if (filters?.priority && filters.priority !== 'All') fallbackRows = fallbackRows.filter(t => t.priority === filters.priority);
    if (filters?.assignedTo) fallbackRows = fallbackRows.filter(t => t.assigned_to === filters.assignedTo);
    if (filters?.transferredByMarketing) fallbackRows = fallbackRows.filter(t => !!t.transferred_by || !!t.transferred_to_admin_at);
    if (filters?.unassigned) fallbackRows = fallbackRows.filter(t => !t.assigned_to && (!!t.transferred_by || !!t.transferred_to_admin_at));
    return sortTicketsByRecency(fallbackRows.map((t: any) => ({
      ...t,
      transferred_by_profile: null,
      assigned_to_profile: null,
      assigned_by_profile: null,
    }))) as TicketRow[];
  }
  return sortTicketsByRecency((data || []) as TicketRow[]);
}

export async function updateTicketStatus(ticketId: string, status: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from('tickets')
    .update({ status })
    .eq('id', ticketId);
  if (error) console.error('updateTicketStatus error:', error.message);
  return !error;
}

// Stamp the first-attended time (only once) so the SLA flips to "Met" immediately when a ticket is attended to.
export async function markTicketAttended(ticketId: string): Promise<boolean> {
  const supabase = createClient();
  const { error } = await supabase
    .from('tickets')
    .update({ first_response_at: new Date().toISOString() })
    .eq('id', ticketId)
    .is('first_response_at', null);
  if (error) console.error('markTicketAttended error:', error.message);
  return !error;
}

export async function transferTicketToAdmin(ticketId: string, transferredById: string, source?: string) {
  const supabase = createClient();
  const updatePayload: Record<string, unknown> = {
    transferred_by: transferredById,
    transferred_to_admin_at: new Date().toISOString(),
    status: 'Open',
  };
  if (source) {
    updatePayload.ticket_source = source;
  }
  const { error } = await supabase
    .from('tickets')
    .update(updatePayload)
    .eq('id', ticketId);
  if (error) console.error('transferTicketToAdmin error:', error.message);
  return !error;
}

function generateTicketNumber() {
  const timestamp = Date.now().toString(36).toUpperCase();
  const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return `TKT-${timestamp}-${rand}`;
}

const TICKET_CHANNELS = ['Social Media', 'Live Chat', 'Email', 'Phone', 'WhatsApp', 'App', 'Website', 'X (Twitter)', 'Instagram'];

// Creates a real ticket from a Social Media conversation and places it
// unassigned in the Head of Customer Support's Admin Ticket Queue
// (Transferred Inquiries).
export async function createTicketFromSocialConversation(params: {
  contactName: string;
  platform: string;
  summary: string;
  note?: string;
  brand?: string;
}) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let profileId: string | null = null;
  if (user?.id) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle();
    profileId = profile?.id || null;
  }
  const ticketNumber = generateTicketNumber();
  const channel = TICKET_CHANNELS.includes(params.platform) ? params.platform : 'Social Media';
  const subject = `[${params.platform}] ${params.summary}`.slice(0, 180);
  const { data, error } = await supabase
    .from('tickets')
    .insert({
      ticket_number: ticketNumber,
      subject: params.note ? `${subject} — ${params.note}`.slice(0, 250) : subject,
      contact_name: params.contactName,
      ticket_type: 'Inquiry',
      channel,
      priority: 'Medium',
      status: 'Open',
      ticket_source: 'Social Media',
      transferred_by: profileId,
      transferred_to_admin_at: new Date().toISOString(),
      sla_deadline: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      sla_minutes_left: 480,
      created_by: profileId,
      brand: params.brand || '1Tech Academy',
    })
    .select()
    .single();
  if (error) {
    console.error('createTicketFromSocialConversation error:', error.message);
    return null;
  }
  if (profileId) {
    await supabase.from('ticket_history').insert({
      ticket_id: data.id,
      actor_id: profileId,
      actor_name: 'Social Media',
      action: `Conversation with ${params.contactName} (${params.platform}) transferred to Head of Customer Care${params.note ? `: ${params.note}` : ''}`,
      history_type: 'escalate',
    });
  }
  return data as TicketRow;
}

// Creates a real ticket from a Live Chat session and assigns it to the
// chat's agent so it appears in that agent's Support Desk.
export async function createTicketFromChat(params: {
  sessionId: string;
  visitor: string;
  channel: string;
  agentName: string;
  brand?: string;
}) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let profileId: string | null = null;
  if (user?.id) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle();
    profileId = profile?.id || null;
  }
  let agentId: string | null = null;
  if (params.agentName && params.agentName.trim() && params.agentName.trim() !== 'Unassigned') {
    const name = params.agentName.trim();
    const { data: matches } = await supabase
      .from('user_profiles')
      .select('id, full_name, role, is_active')
      .ilike('full_name', name)
      .eq('is_active', true);
    const rows = (matches || []) as Array<{ id: string; full_name: string; role: string }>;
    const preferred =
      rows.find(r => r.role === 'Customer Support') ||
      rows.find(r => r.role === 'Head of Customer Support') ||
      rows[0];
    agentId = preferred?.id || null;
  }
  // Fall back to the person converting the chat so the ticket is never orphaned
  if (!agentId) agentId = profileId;

  const ticketNumber = generateTicketNumber();
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    ticket_number: ticketNumber,
    subject: `Live chat ${params.sessionId} — ${params.visitor}`,
    contact_name: params.visitor,
    ticket_type: 'Inquiry',
    channel: 'Live Chat',
    priority: 'Medium',
    status: agentId ? 'In Progress' : 'Open',
    ticket_source: 'Live Chat',
    sla_deadline: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
    sla_minutes_left: 480,
    created_by: profileId,
    brand: params.brand || '1Tech Academy',
  };
  if (agentId) {
    payload.assigned_to = agentId;
    payload.assigned_by = profileId;
    payload.assigned_at = now;
  }
  const { data, error } = await supabase.from('tickets').insert(payload).select().single();
  if (error) {
    console.error('createTicketFromChat error:', error.message);
    return null;
  }
  if (profileId) {
    await supabase.from('ticket_history').insert({
      ticket_id: data.id,
      actor_id: profileId,
      actor_name: 'Live Chat',
      action: `Live chat ${params.sessionId} with ${params.visitor} converted to ticket${agentId ? ' and assigned to the chat agent' : ''}`,
      history_type: 'assign',
    });
  }
  return data as TicketRow;
}

export async function assignTicketToAgent(
  ticketId: string,
  assignedTo: string,
  assignedBy: string | null
) {
  const supabase = createClient();
  // Only reset to "Open" when the ticket moves to a different agent (or was unassigned);
  // re-saving the same agent must not wipe an In Progress / Escalated status.
  const { data: existing } = await supabase
    .from('tickets')
    .select('assigned_to, status')
    .eq('id', ticketId)
    .maybeSingle();
  const sameAgent = !!existing?.assigned_to && existing.assigned_to === assignedTo;
  const update: Record<string, unknown> = {
    assigned_to: assignedTo || null,
    assigned_by: assignedBy || null,
    assigned_at: new Date().toISOString(),
  };
  // An escalated ticket reassigned (including back to the agent who escalated it) must leave the Escalated state.
  if (!sameAgent || isClosedTicketStatus(existing?.status) || existing?.status === 'Escalated') {
    update.status = 'Open';
  }
  const { error } = await supabase
    .from('tickets')
    .update(update)
    .eq('id', ticketId);
  if (error) console.error('assignTicketToAgent error:', error.message);
  return !error;
}

export async function addTicketNote(
  ticketId: string,
  authorId: string | null,
  authorName: string,
  content: string
) {
  const supabase = createClient();
  const { error } = await supabase.from('ticket_notes').insert({
    ticket_id: ticketId,
    author_id: authorId || null,
    author_name: authorName,
    content,
    is_internal: true,
  });
  if (error) console.error('addTicketNote error:', error.message);
  return !error;
}

export async function fetchTicketNotes(ticketId: string) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('ticket_notes')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: false });
  if (error) { console.error('fetchTicketNotes error:', error.message); return []; }
  return data;
}

export async function fetchTicketHistory(ticketId: string) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('ticket_history')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true });
  if (error) { console.error('fetchTicketHistory error:', error.message); return []; }
  return data;
}

// IDs of tickets that were escalated by Customer Support agents (from the ticket history log).
export async function fetchEscalatedByCustomerSupportTicketIds(): Promise<Set<string>> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('ticket_history')
    .select('ticket_id, action')
    .eq('history_type', 'escalate')
    .like('action', 'Ticket escalated by%');
  if (error) { console.error('fetchEscalatedByCustomerSupportTicketIds error:', error.message); return new Set(); }
  return new Set((data || []).map((r: { ticket_id: string }) => r.ticket_id));
}

// IDs of tickets that have been reassigned at least once (from the ticket history log).
export async function fetchReassignedTicketIds(): Promise<Set<string>> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('ticket_history')
    .select('ticket_id, action')
    .eq('history_type', 'assign')
    .like('action', 'Ticket reassigned to%');
  if (error) { console.error('fetchReassignedTicketIds error:', error.message); return new Set(); }
  return new Set((data || []).map((r: { ticket_id: string }) => r.ticket_id));
}

// IDs of tickets externally escalated beyond Customer Care (IT, System Admin, etc.), from the ticket history log.
export async function fetchExternallyEscalatedTicketIds(): Promise<Set<string>> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('ticket_history')
    .select('ticket_id, action')
    .eq('history_type', 'escalate')
    .like('action', 'Ticket externally escalated to%');
  if (error) { console.error('fetchExternallyEscalatedTicketIds error:', error.message); return new Set(); }
  return new Set((data || []).map((r: { ticket_id: string }) => r.ticket_id));
}

export async function addTicketHistory(
  ticketId: string,
  actorId: string,
  actorName: string,
  action: string,
  historyType: string
) {
  const supabase = createClient();
  await supabase.from('ticket_history').insert({
    ticket_id: ticketId,
    actor_id: actorId,
    actor_name: actorName,
    action,
    history_type: historyType,
  });
}

// ─── SOCIAL POSTS ─────────────────────────────────────────────────────────────

export interface SocialPostRow {
  id: string;
  post_number: string;
  platform: string;
  content: string;
  title?: string;
  status: string;
  scheduled_date?: string;
  published_at?: string;
  post_url?: string;
  post_id_on_platform?: string;
  likes: number;
  comments: number;
  shares: number;
  created_by?: string;
  created_at: string;
  updated_at: string;
  brand?: string;
  platforms?: string[];
  hashtags?: string[];
  link_url?: string | null;
  image_urls?: string[];
  video_url?: string | null;
  campaign?: string | null;
  owner_id?: string | null;
  owner_name?: string | null;
  deadline?: string | null;
  platform_results?: Record<string, { status: 'published' | 'failed'; error?: string; retryable?: boolean; postUrl?: string; platformPostId?: string; at?: string }>;
  last_error?: string | null;
  retry_count?: number;
}

export interface SocialApprovalRow {
  id: string;
  post_id: string;
  decision: string;
  comment: string | null;
  reviewer_id: string | null;
  reviewer_name: string;
  reviewer_role: string;
  created_at: string;
}

export async function fetchPostApprovals(postId: string): Promise<SocialApprovalRow[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('social_post_approvals')
    .select('*')
    .eq('post_id', postId)
    .order('created_at', { ascending: false });
  if (error) { console.error('fetchPostApprovals error:', error.message); return []; }
  return (data || []) as SocialApprovalRow[];
}

export async function recordApproval(params: { postId: string; decision: string; comment?: string; reviewerName: string; reviewerRole: string }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('social_post_approvals').insert({
    post_id: params.postId,
    decision: params.decision,
    comment: params.comment || null,
    reviewer_id: user?.id || null,
    reviewer_name: params.reviewerName,
    reviewer_role: params.reviewerRole,
  });
  if (error) { console.error('recordApproval error:', error.message); return false; }
  return true;
}

export async function updateSocialPostFields(id: string, fields: Partial<SocialPostRow>) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('social_posts')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) { console.error('updateSocialPostFields error:', error.message); return { data: null, error: error.message }; }
  return { data: data as SocialPostRow, error: null };
}

export async function fetchTeamMembers(): Promise<Array<{ id: string; full_name: string; role: string }>> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('user_profiles')
    .select('id, full_name, role')
    .in('role', ['Head of Digital Media', 'Digital Marketing', 'Social Media Manager', 'CRM Admin'])
    .eq('is_active', true);
  if (error) { console.error('fetchTeamMembers error:', error.message); return []; }
  return (data || []) as Array<{ id: string; full_name: string; role: string }>;
}

async function authHeader(): Promise<Record<string, string>> {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ? { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
}

export async function publishSocialPost(postId: string, retry = false): Promise<{ ok: boolean; status?: string; error?: string; results?: SocialPostRow['platform_results'] }> {
  try {
    const res = await fetch('/api/social/publish', { method: 'POST', headers: await authHeader(), body: JSON.stringify({ postId, retry }) });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: json?.error || `Request failed (${res.status})` };
    return { ok: true, status: json.status, results: json.results };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Network error while publishing' };
  }
}

export async function runScheduledPublishing(): Promise<number> {
  try {
    const res = await fetch('/api/social/process-scheduled', { method: 'POST', headers: await authHeader(), body: '{}' });
    if (!res.ok) return 0;
    const json = await res.json();
    return (json?.processed || []).length;
  } catch {
    return 0;
  }
}

export interface SocialConnectionInfo { platform: string; brand: string; accountLabel: string; accountId: string | null; isConnected: boolean; expiresAt: string | null }

export async function fetchSocialConnections(): Promise<SocialConnectionInfo[]> {
  try {
    const res = await fetch('/api/social/connections', { headers: await authHeader() });
    if (!res.ok) return [];
    const json = await res.json();
    return json.connections || [];
  } catch {
    return [];
  }
}

export async function saveSocialConnection(payload: { platform: string; brand: string; accountLabel?: string; accountId?: string; accessToken?: string; refreshToken?: string; extra?: Record<string, unknown> }): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/social/connections', { method: 'POST', headers: await authHeader(), body: JSON.stringify(payload) });
    const json = await res.json();
    return res.ok ? { ok: true } : { ok: false, error: json?.error || 'Failed to save connection' };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Network error' };
  }
}

export async function removeSocialConnection(platform: string, brand: string): Promise<boolean> {
  try {
    const res = await fetch('/api/social/connections', { method: 'DELETE', headers: await authHeader(), body: JSON.stringify({ platform, brand }) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchSocialPosts(filters?: { status?: string; platform?: string }) {
  const supabase = createClient();
  let query = supabase
    .from('social_posts')
    .select('*')
    .order('created_at', { ascending: false });

  if (filters?.status && filters.status !== 'All') {
    query = query.eq('status', filters.status);
  }
  if (filters?.platform && filters.platform !== 'All') {
    query = query.eq('platform', filters.platform);
  }

  const { data, error } = await query;
  if (error) { console.error('fetchSocialPosts error:', error.message); return []; }
  return data as SocialPostRow[];
}

export async function upsertSocialPost(post: Partial<SocialPostRow> & { post_number: string }) {
  const supabase = createClient();

  // For new posts (no id), attach the current user's id as created_by
  let postData: Partial<SocialPostRow> & { post_number: string } = { ...post };
  if (!postData.created_by) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      postData = { ...postData, created_by: user.id };
    }
  }

  const { data, error } = await supabase
    .from('social_posts')
    .upsert(postData, { onConflict: 'post_number' })
    .select()
    .single();
  if (error) { console.error('upsertSocialPost error:', error.message); return null; }
  return data as SocialPostRow;
}

export async function deleteSocialPost(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from('social_posts').delete().eq('id', id);
  if (error) console.error('deleteSocialPost error:', error.message);
  return !error;
}

export async function fetchSocialHandles() {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('social_handles')
    .select('*')
    .eq('is_connected', true)
    .order('platform');
  if (error) { console.error('fetchSocialHandles error:', error.message); return []; }
  return data;
}

// ─── CAMPAIGNS ────────────────────────────────────────────────────────────────

export interface CampaignRow {
  id: string;
  campaign_number: string;
  name: string;
  campaign_type: string;
  status: string;
  recipients: number;
  open_rate: number;
  click_rate: number;
  sent_date?: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
  brand?: string;
  body?: string;
  audience_tags?: string[];
}

export async function fetchCampaigns(filters?: { status?: string; type?: string }) {
  const supabase = createClient();
  let query = supabase
    .from('campaigns')
    .select('*')
    .order('created_at', { ascending: false });

  if (filters?.status && filters.status !== 'All') {
    query = query.eq('status', filters.status);
  }
  if (filters?.type && filters.type !== 'All') {
    query = query.eq('campaign_type', filters.type);
  }

  const { data, error } = await query;
  if (error) { console.error('fetchCampaigns error:', error.message); return []; }
  return data as CampaignRow[];
}

export async function upsertCampaign(campaign: Partial<CampaignRow> & { campaign_number: string }) {
  const supabase = createClient();

  // Get the current session to retrieve the JWT access token
  const { data: { session } } = await supabase.auth.getSession();

  // For new campaigns (no id), attach the current user's id as created_by
  let campaignData: Partial<CampaignRow> & { campaign_number: string } = { ...campaign };
  if (!campaignData.created_by && session?.user) {
    campaignData = { ...campaignData, created_by: session.user.id };
  }

  // Build the query; if we have a JWT, pass it explicitly via the Authorization header
  let query = session?.access_token
    ? createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { global: { headers: { Authorization: `Bearer ${session.access_token}` } } }
      )
    : supabase;

  const { data, error } = await query
    .from('campaigns')
    .upsert(campaignData, { onConflict: 'campaign_number' })
    .select()
    .single();
  if (error) { console.error('upsertCampaign error:', error.message); return null; }
  return data as CampaignRow;
}

export async function deleteCampaign(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from('campaigns').delete().eq('id', id);
  if (error) console.error('deleteCampaign error:', error.message);
  return !error;
}

// ─── VENDORS ──────────────────────────────────────────────────────────────────

export interface VendorRow {
  id: string;
  vendor_number: string;
  business_name: string;
  contact_name: string;
  email?: string;
  phone?: string;
  business_contact?: string;
  address?: string;
  stage: string;
  sla_status: string;
  added_date?: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export async function fetchVendors(filters?: { stage?: string; search?: string }) {
  const supabase = createClient();
  let query = supabase
    .from('vendors')
    .select('*')
    .order('created_at', { ascending: false });

  if (filters?.stage && filters.stage !== 'All') {
    query = query.eq('stage', filters.stage);
  }
  if (filters?.search) {
    query = query.or(
      `business_name.ilike.%${filters.search}%,contact_name.ilike.%${filters.search}%`
    );
  }

  const { data, error } = await query;
  if (error) { console.error('fetchVendors error:', error.message); return []; }
  return data as VendorRow[];
}

export async function upsertVendor(vendor: Partial<VendorRow> & { vendor_number: string }) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('vendors')
    .upsert(vendor, { onConflict: 'vendor_number' })
    .select()
    .single();
  if (error) { console.error('upsertVendor error:', error.message); return null; }
  return data as VendorRow;
}

export async function deleteVendor(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from('vendors').delete().eq('id', id);
  if (error) console.error('deleteVendor error:', error.message);
  return !error;
}

// ─── USER PROFILES ────────────────────────────────────────────────────────────

export async function fetchUserProfiles(role?: string) {
  const supabase = createClient();

  const runQuery = async () => {
    let query = supabase.from('user_profiles').select('*').eq('is_active', true);
    if (role) query = query.eq('role', role);
    return query;
  };

  let { data, error } = await runQuery();

  // Handle JWT clock skew: refresh session and retry once
  if (error && (error.message?.includes('JWT') || error.message?.includes('issued at future') || error.code === 'PGRST301')) {
    await supabase.auth.refreshSession();
    const retry = await runQuery();
    data = retry.data;
    error = retry.error;
  }

  if (error) { console.error('fetchUserProfiles error:', error.message); return []; }
  return data;
}

// ─── CHAT SESSIONS ────────────────────────────────────────────────────────────

export interface ChatSessionRow {
  id: string;
  session_id: string;
  visitor: string;
  channel: string;
  status: string;
  agent: string;
  start_time: string;
  duration: string;
  messages: number;
  converted_to_ticket: boolean;
  ticket_id?: string | null;
  brand: string;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export async function fetchChatSessions(brand?: string) {
  const supabase = createClient();
  let query = supabase
    .from('chat_sessions')
    .select('*')
    .order('created_at', { ascending: false });

  if (brand) {
    query = query.eq('brand', brand);
  }

  const { data, error } = await query;
  if (error) { console.error('fetchChatSessions error:', error.message); return []; }
  return data as ChatSessionRow[];
}

export async function insertChatSession(session: Omit<ChatSessionRow, 'id' | 'created_at' | 'updated_at'>) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from('chat_sessions')
    .insert({ ...session, created_by: user?.id || null })
    .select()
    .single();
  if (error) { console.error('insertChatSession error:', error.message); return null; }
  return data as ChatSessionRow;
}

export async function updateChatSession(sessionId: string, updates: Partial<ChatSessionRow>) {
  const supabase = createClient();
  const { error } = await supabase
    .from('chat_sessions')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('session_id', sessionId);
  if (error) { console.error('updateChatSession error:', error.message); return false; }
  return true;
}

export function subscribeToChatSessions(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `chat_sessions_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_sessions' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

// ─── SOCIAL ANALYTICS, ENGAGEMENT & REPORTS ─────────────────────────────────

export interface SocialPostMetricRow {
  id: string;
  post_id: string;
  platform: string;
  brand: string;
  snapshot_date: string;
  reach: number | null;
  impressions: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  link_clicks: number | null;
  video_views: number | null;
}

export interface SocialFollowerSnapshotRow {
  id: string;
  brand: string;
  platform: string;
  snapshot_date: string;
  followers: number;
}

export interface SocialEngagementItemRow {
  id: string;
  brand: string;
  platform: string;
  item_type: 'comment' | 'message';
  post_id: string | null;
  external_id: string | null;
  author_name: string;
  author_handle: string | null;
  body: string;
  platform_url: string | null;
  status: 'New' | 'In Progress' | 'Resolved';
  received_at: string;
  handled_by_name: string | null;
  handled_at: string | null;
}

export async function fetchSocialPostMetrics(): Promise<SocialPostMetricRow[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('social_post_metrics')
    .select('*')
    .order('snapshot_date', { ascending: false });
  if (error) { console.error('fetchSocialPostMetrics error:', error.message); return []; }
  return (data || []) as SocialPostMetricRow[];
}

export async function fetchFollowerSnapshots(): Promise<SocialFollowerSnapshotRow[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('social_follower_snapshots')
    .select('*')
    .order('snapshot_date', { ascending: true });
  if (error) { console.error('fetchFollowerSnapshots error:', error.message); return []; }
  return (data || []) as SocialFollowerSnapshotRow[];
}

export async function fetchEngagementItems(): Promise<SocialEngagementItemRow[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('social_engagement_items')
    .select('*')
    .order('received_at', { ascending: false });
  if (error) { console.error('fetchEngagementItems error:', error.message); return []; }
  return (data || []) as SocialEngagementItemRow[];
}

export async function updateEngagementItemStatus(id: string, status: SocialEngagementItemRow['status'], handlerName: string): Promise<boolean> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('social_engagement_items')
    .update({
      status,
      handled_by: user?.id ?? null,
      handled_by_name: handlerName,
      handled_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) { console.error('updateEngagementItemStatus error:', error.message); return false; }
  return true;
}

// Engagement rate (by reach) = (likes + comments + shares + saves + link clicks) / reach x 100.
// Falls back to impressions when reach is not reported. Returns null when neither is available.
export const ENGAGEMENT_RATE_FORMULA =
  'Engagement rate = (likes + comments + shares + saves + link clicks) ÷ reach × 100. If a platform does not report reach, impressions are used instead. Metrics a platform does not provide are left out of the sum and shown as "n/a".';

export function sumInteractions(m: Pick<SocialPostMetricRow, 'likes' | 'comments' | 'shares' | 'saves' | 'link_clicks'>): number {
  return (m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) + (m.saves ?? 0) + (m.link_clicks ?? 0);
}

export function calcEngagementRate(m: Pick<SocialPostMetricRow, 'likes' | 'comments' | 'shares' | 'saves' | 'link_clicks' | 'reach' | 'impressions'>): number | null {
  const denominator = m.reach && m.reach > 0 ? m.reach : m.impressions && m.impressions > 0 ? m.impressions : 0;
  if (!denominator) return null;
  return (sumInteractions(m) / denominator) * 100;
}

export function latestMetricsByPostPlatform(rows: SocialPostMetricRow[]): SocialPostMetricRow[] {
  const map = new Map<string, SocialPostMetricRow>();
  for (const r of rows) {
    const key = `${r.post_id}|${r.platform}`;
    const existing = map.get(key);
    if (!existing || r.snapshot_date > existing.snapshot_date) map.set(key, r);
  }
  return Array.from(map.values());
}

// ─── EXPORT HELPERS ───────────────────────────────────────────────────────────

export function exportToCSV(rows: Record<string, unknown>[], filename: string) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csvContent = [
    headers.join(','),
    ...rows.map(row =>
      headers.map(h => {
        const val = row[h];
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
  link.download = `${filename}_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ─── AGENT ACTIVITY LOG (central, trigger-generated) ─────────────────────────

export interface AgentActivityRow {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  activity_type: string;
  description: string;
  ticket_id: string | null;
  ticket_number: string | null;
  customer_name: string | null;
  from_status: string | null;
  to_status: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export async function fetchAgentActivity(
  limit = 1000,
  options?: { excludeSessionEvents?: boolean },
): Promise<AgentActivityRow[]> {
  const supabase = createClient();
  let query = supabase
    .from('agent_activity_log')
    .select('*');
  if (options?.excludeSessionEvents) {
    query = query.not('activity_type', 'in', '(login,logout)');
  }
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.error('fetchAgentActivity error:', error.message);
    return [];
  }
  return (data || []) as AgentActivityRow[];
}

interface TimedTicket {
  created_at: string;
  assigned_at?: string | null;
  first_response_at?: string | null;
  resolved_at?: string | null;
  updated_at?: string | null;
  status?: string | null;
}

function parseTs(v?: string | null): number {
  if (!v) return NaN;
  const ms = new Date(v).getTime();
  return isFinite(ms) && ms > 0 ? ms : NaN;
}

// Clock always starts at ticket creation (stable; does not change on reassignment)
function ticketClockStart(t: TimedTicket): number {
  return parseTs(t.created_at);
}

// Minutes from creation to first human response; null if not responded yet / invalid
export function ticketFirstResponseMins(t: TimedTicket): number | null {
  const start = ticketClockStart(t);
  const resp = parseTs(t.first_response_at);
  if (isNaN(start) || isNaN(resp)) return null;
  const diff = (resp - start) / 60000;
  return diff >= 0 && isFinite(diff) ? diff : null;
}

// Minutes from creation to resolved_at; null if not resolved yet / invalid
export function ticketResolutionMins(t: TimedTicket): number | null {
  if (!isClosedTicketStatus(t.status)) return null;
  const start = ticketClockStart(t);
  const end = parseTs(t.resolved_at);
  if (isNaN(start) || isNaN(end)) return null;
  const diff = (end - start) / 60000;
  return diff >= 0 && isFinite(diff) ? diff : null;
}

export function averageMins(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && isFinite(v));
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

// ─── Nigeria (WAT, UTC+1, no DST) reporting windows ──────────────────────────
export type MetricPeriod = 'today' | '7d' | '14d' | '30d';
const WAT_OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// UTC ms of 00:00 WAT for the day containing `nowMs`
export function watStartOfDay(nowMs: number): number {
  return Math.floor((nowMs + WAT_OFFSET_MS) / DAY_MS) * DAY_MS - WAT_OFFSET_MS;
}

// Window [start, end] in UTC ms. Today = 00:00–23:59:59.999 WAT; Nd = last N WAT calendar days incl. today
export function watPeriodBounds(period: MetricPeriod, nowMs: number = Date.now()): { start: number; end: number } {
  const todayStart = watStartOfDay(nowMs);
  const days = period === 'today' ? 1 : period === '7d' ? 7 : period === '14d' ? 14 : 30;
  return { start: todayStart - (days - 1) * DAY_MS, end: todayStart + DAY_MS - 1 };
}

// Averages for a period. Both metrics use tickets CREATED in the window, so the figures
// reflect the tickets of that period only (a 14-day view is a subset of the 30-day view).
// Response: valid first human response. Resolution: resolved tickets with valid resolved_at.
// Invalid/unresolved records are excluded.
export function computeTicketTimeMetrics(
  rows: Array<TimedTicket>,
  period: MetricPeriod,
  nowMs: number = Date.now(),
): { avgResponseMins: number | null; avgResolutionMins: number | null; responseCount: number; resolutionCount: number } {
  const { start, end } = watPeriodBounds(period, nowMs);
  const responseVals: number[] = [];
  const resolutionVals: number[] = [];
  rows.forEach(t => {
    const created = parseTs(t.created_at);
    if (isNaN(created) || created < start || created > end) return;
    const resp = ticketFirstResponseMins(t);
    if (resp !== null) responseVals.push(resp);
    const res = ticketResolutionMins(t);
    if (res !== null) resolutionVals.push(res);
  });
  return {
    avgResponseMins: averageMins(responseVals),
    avgResolutionMins: averageMins(resolutionVals),
    responseCount: responseVals.length,
    resolutionCount: resolutionVals.length,
  };
}

// Average first-response time (minutes) for responses made in the last 24 hours (rolling window).
export function computeLast24hResponse(
  rows: Array<TimedTicket>,
  nowMs: number = Date.now(),
): { avgResponseMins: number | null; responseCount: number } {
  const since = nowMs - DAY_MS;
  const vals: number[] = [];
  rows.forEach(t => {
    const respAt = parseTs(t.first_response_at);
    if (isNaN(respAt) || respAt < since || respAt > nowMs) return;
    const mins = ticketFirstResponseMins(t);
    if (mins !== null) vals.push(mins);
  });
  return { avgResponseMins: averageMins(vals), responseCount: vals.length };
}

// Durations are always shown in hours and minutes (never days, never capped).
// Format: "26h 15m" / "5h" / "45m". Hours keep counting past 24 (no "1d 2h").
export function formatHoursFromMinutes(mins: number | null | undefined): string {
  if (mins === null || mins === undefined || !isFinite(mins)) return '—';
  const totalMins = Math.max(0, Math.round(mins));
  if (totalMins < 60) return `${totalMins}m`;
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

// One shared definition of ticket counts, used by every screen so figures always tally.
// open = Open status only; inProgress/escalated/closed per normalizeTicketStatus;
// active = everything that is not Closed (Open + In Progress + Escalated).
export interface TicketStats {
  total: number;
  open: number;
  inProgress: number;
  escalated: number;
  closed: number;
  active: number;
  assigned: number;
  unassigned: number;
  transferred: number;
}

export function computeTicketStats(
  rows: Array<{ status?: string | null; assigned_to?: string | null; transferred_by?: string | null; transferred_to_admin_at?: string | null }>,
): TicketStats {
  const c = countTicketsByStatus(rows);
  let total = rows.length;
  const assigned = rows.filter(t => !!t.assigned_to).length;
  return {
    total,
    open: c.Open,
    inProgress: c['In Progress'],
    escalated: c.Escalated,
    closed: c.Closed,
    active: total - c.Closed,
    assigned,
    unassigned: total - assigned,
    transferred: rows.filter(t => !!t.transferred_by || !!t.transferred_to_admin_at).length,
  };
}

// Average first-response / resolution time across a set of tickets, in minutes.
export function averageResponseAndResolution(rows: TimedTicket[]): { firstResponse: number | null; resolution: number | null } {
  return {
    firstResponse: averageMins(rows.map(t => ticketFirstResponseMins(t))),
    resolution: averageMins(rows.map(t => ticketResolutionMins(t))),
  };
}

// ─── SYSTEM-WIDE ACTIVITY COUNTING (single shared definition) ────────────────
// One "activity" = one record created on the CRM in any module
// (ticket, campaign, social post, contact, vendor, project, survey).
// The Management Centre total and the Agent Performance per-user summary both use this.

export type ActivityModule = 'tickets' | 'campaigns' | 'socialPosts' | 'contacts' | 'vendors' | 'projects' | 'surveys';

export const ACTIVITY_MODULES: { key: ActivityModule; label: string }[] = [
  { key: 'tickets', label: 'Tickets' },
  { key: 'campaigns', label: 'Campaigns' },
  { key: 'socialPosts', label: 'Social Posts' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'vendors', label: 'Vendors' },
  { key: 'projects', label: 'Projects' },
  { key: 'surveys', label: 'Surveys' },
];

export type ActivitySources = Record<ActivityModule, any[]>;

export function countSystemActivities(src: Partial<ActivitySources>): { total: number; byModule: Record<ActivityModule, number> } {
  const byModule = {} as Record<ActivityModule, number>;
  let total = 0;
  for (const m of ACTIVITY_MODULES) {
    const n = src[m.key]?.length ?? 0;
    byModule[m.key] = n;
    total += n;
  }
  return { total, byModule };
}

export interface UserActivitySummary {
  userId: string;
  name: string;
  email: string;
  role: string;
  department: string;
  isActive: boolean;
  byModule: Record<ActivityModule, number>;
  total: number;
  logEntries: number;
  resolvedTickets: number;
  lastActivityAt: string | null;
}

function emptyModuleCounts(): Record<ActivityModule, number> {
  return { tickets: 0, campaigns: 0, socialPosts: 0, contacts: 0, vendors: 0, projects: 0, surveys: 0 };
}

// Customer Care / Customer Support / Support are the same department. Group them under one label.
export function normalizeDepartment(department?: string | null, role?: string | null): string {
  const d = (department || '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  const r = (role || '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  const isSupportName = (s: string) =>
    /^(customer )?(care|support|service)( representative| rep| team| department)?$/.test(s) ||
    s === 'customer care representative' ||
    s === 'customer support representative';
  if (d && isSupportName(d)) return 'Support';
  if (!d && (r.includes('customer care') || r.includes('customer support') || r === 'head of support')) return 'Support';
  return (department || '').trim() || '—';
}

// Builds one row per registered user showing what that user did on the CRM.
// A record is credited to the user who created it (created_by). Tickets with no creator
// fall back to the assigned agent. Projects with no creator fall back to the assignee name.
// Records that cannot be tied to any registered user are returned under `unattributed`
// so that  sum(users) + unattributed  always equals the system total.
// `logRows` are the user's real entries in agent_activity_log (excluding login/logout). They are
// counted per actor in `logEntries` so each user's figures can be checked against their activity log.
export function computeUserActivitySummaries(
  profiles: Array<{ id: string; full_name?: string | null; email?: string | null; role?: string | null; department?: string | null; is_active?: boolean | null }>,
  src: Partial<ActivitySources>,
  logRows: Array<{ actor_id?: string | null; created_at?: string | null }> = [],
): { users: UserActivitySummary[]; unattributed: Record<ActivityModule, number>; unattributedTotal: number } {
  const map = new Map<string, UserActivitySummary>();
  const nameIndex = new Map<string, string>();
  for (const p of profiles) {
    map.set(p.id, {
      userId: p.id,
      name: p.full_name || p.email || 'Unnamed user',
      email: p.email || '',
      role: p.role || '—',
      department: normalizeDepartment(p.department, p.role),
      isActive: p.is_active !== false,
      byModule: emptyModuleCounts(),
      total: 0,
      logEntries: 0,
      resolvedTickets: 0,
      lastActivityAt: null,
    });
    if (p.full_name) nameIndex.set(p.full_name.trim().toLowerCase(), p.id);
  }

  for (const l of logRows) {
    const u = l?.actor_id ? map.get(l.actor_id) : undefined;
    if (!u) continue;
    u.logEntries += 1;
    if (l.created_at && (!u.lastActivityAt || l.created_at > u.lastActivityAt)) u.lastActivityAt = l.created_at;
  }

  const unattributed = emptyModuleCounts();
  let unattributedTotal = 0;

  const credit = (module: ActivityModule, userId: string | null, row: any) => {
    const u = userId ? map.get(userId) : undefined;
    if (!u) {
      unattributed[module] += 1;
      unattributedTotal += 1;
      return;
    }
    u.byModule[module] += 1;
    u.total += 1;
    const ts: string | undefined = row?.updated_at || row?.created_at;
    if (ts && (!u.lastActivityAt || ts > u.lastActivityAt)) u.lastActivityAt = ts;
  };

  for (const m of ACTIVITY_MODULES) {
    for (const row of src[m.key] ?? []) {
      let owner: string | null = row?.created_by ?? null;
      if (!owner && m.key === 'tickets') owner = row?.assigned_to ?? null;
      if (!owner && m.key === 'projects' && typeof row?.assigned_to === 'string') {
        owner = nameIndex.get(row.assigned_to.trim().toLowerCase()) ?? null;
      }
      credit(m.key, owner, row);
      if (m.key === 'tickets' && owner && map.get(owner)) {
        const s = String(row?.status || '').toLowerCase();
        if (s === 'resolved' || s === 'closed') map.get(owner)!.resolvedTickets += 1;
      }
    }
  }

  return {
    users: Array.from(map.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    unattributed,
    unattributedTotal,
  };
}

// ─── USER PRESENCE (Online / Busy / Offline) ─────────────────────────────────

export type PresenceStatus = 'Online' | 'Busy' | 'Offline';

export interface UserPresenceRow {
  user_id: string;
  status: PresenceStatus;
  updated_at: string;
}

export async function fetchUserPresence(): Promise<UserPresenceRow[]> {
  const supabase = createClient();
  const { data, error } = await supabase.from('user_presence').select('*');
  if (error) {
    console.error('fetchUserPresence error:', error.message);
    return [];
  }
  return (data || []) as UserPresenceRow[];
}

export async function setUserPresence(
  userId: string,
  status: PresenceStatus,
  _source: 'manual' | 'auto' = 'auto'
): Promise<boolean> {
  const supabase = createClient();
  // RLS only allows a user to write their own presence row, so confirm there is an
  // active session and that it belongs to the user being updated before writing.
  const { data: sessionData } = await supabase.auth.getSession();
  const authUid = sessionData?.session?.user?.id;
  if (!authUid || authUid !== userId) {
    return false;
  }
  const { error } = await supabase
    .from('user_presence')
    .upsert({ user_id: authUid, status, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) {
    console.error('setUserPresence error:', error.message);
    return false;
  }
  return true;
}

export function subscribeToUserPresence(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `user_presence_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_presence' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

export async function logAgentSession(event: 'login' | 'logout') {
  try {
    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();
    const authUser = userData?.user;
    if (!authUser) return;

    const { error } = await supabase.rpc('log_agent_session', { p_event: event });
    if (error) console.error('logAgentSession error:', error.message);

    // Safety net: make sure the User Log has the event even if the RPC failed or is outdated.
    const actionType = event === 'login' ? 'logged_in' : 'logged_out';
    const since = new Date(Date.now() - 20000).toISOString();
    const { data: existing } = await supabase
      .from('account_activity_log')
      .select('id')
      .eq('actor_id', authUser.id)
      .eq('action_type', actionType)
      .gte('created_at', since)
      .limit(1);
    if (existing && existing.length > 0) return;

    const { data: profile } = await supabase
      .from('user_profiles')
      .select('full_name, email, role')
      .eq('id', authUser.id)
      .maybeSingle();
    const name = profile?.full_name || profile?.email || authUser.email || 'User';
    const email = profile?.email || authUser.email || '';
    const { error: insertError } = await supabase.from('account_activity_log').insert({
      actor_id: authUser.id,
      actor_name: name,
      actor_role: profile?.role || '',
      performed_by_name: name,
      performed_by_email: email,
      action_type: actionType,
      target_user_id: authUser.id,
      target_user_name: name,
      target_user_email: email,
      details: { message: event === 'login' ? 'User logged in' : 'User logged out' },
    });
    if (insertError) console.error('logAgentSession fallback insert error:', insertError.message);
  } catch (e) {
    console.error('logAgentSession failed:', (e as Error)?.message);
  }
}

export function subscribeToAgentActivity(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `agent_activity_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'agent_activity_log' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

// ─── REAL-TIME SUBSCRIPTIONS ──────────────────────────────────────────────────

export function subscribeToTickets(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `tickets_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, callback)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_notes' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

// Single channel covering tickets, notes, history and the agent activity log.
// Bursts of events are coalesced into ONE callback so dashboards refetch once.
export function subscribeToTicketActivity(callback: () => void, debounceMs = 400) {
  const supabase = createClient();
  const channelName = `ticket_activity_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; callback(); }, debounceMs);
  };
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, fire)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_notes' }, fire)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_history' }, fire)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'agent_activity_log' }, fire)
    .subscribe();
  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}

export function subscribeToTicketNotes(ticketId: string, callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `ticket_notes_${ticketId}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_notes', filter: `ticket_id=eq.${ticketId}` }, callback)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_history', filter: `ticket_id=eq.${ticketId}` }, callback)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_attachments', filter: `ticket_id=eq.${ticketId}` }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

export function subscribeToSocialPosts(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `social_posts_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'social_posts' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

export function subscribeToCampaigns(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `campaigns_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'campaigns' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

export function subscribeToVendors(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `vendors_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vendors' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

export function subscribeToProjects(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `projects_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

export function subscribeToSurveys(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `surveys_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'surveys' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

// ─── TICKET ATTACHMENTS ───────────────────────────────────────────────────────

export interface TicketAttachment {
  id: string;
  ticket_id: string;
  uploader_id: string | null;
  uploader_name: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  storage_path: string;
  created_at: string;
  public_url?: string;
}

export async function fetchTicketAttachments(ticketId: string): Promise<TicketAttachment[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('ticket_attachments')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: false });
  if (error) return [];
  // Generate signed URLs for each attachment
  const withUrls = await Promise.all(
    (data || []).map(async (att) => {
      const { data: urlData } = await supabase.storage
        .from('ticket-attachments')
        .createSignedUrl(att.storage_path, 3600);
      return { ...att, public_url: urlData?.signedUrl || '' };
    })
  );
  return withUrls;
}

export async function uploadTicketAttachment(
  ticketId: string,
  uploaderId: string | null,
  uploaderName: string,
  file: File
): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient();
  const ext = file.name.split('.').pop() || 'bin';
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${ticketId}/${Date.now()}_${safeName}`;

  // Upload to storage
  const { error: storageError } = await supabase.storage
    .from('ticket-attachments')
    .upload(storagePath, file, { upsert: false, contentType: file.type });

  if (storageError) {
    return { success: false, error: storageError.message };
  }

  // Save metadata to DB
  const { error: dbError } = await supabase.from('ticket_attachments').insert({
    ticket_id: ticketId,
    uploader_id: uploaderId || null,
    uploader_name: uploaderName,
    file_name: file.name,
    file_size: file.size,
    mime_type: file.type || `application/octet-stream`,
    storage_path: storagePath,
  });

  if (dbError) {
    // Clean up storage if DB insert fails
    await supabase.storage.from('ticket-attachments').remove([storagePath]);
    return { success: false, error: dbError.message };
  }

  return { success: true };
}

export async function deleteTicketAttachment(
  attachmentId: string,
  storagePath: string
): Promise<boolean> {
  const supabase = createClient();
  await supabase.storage.from('ticket-attachments').remove([storagePath]);
  const { error } = await supabase
    .from('ticket_attachments')
    .delete()
    .eq('id', attachmentId);
  return !error;
}

// ─── CONTACTS ─────────────────────────────────────────────────────────────────

export interface ContactRow {
  id: string;
  contact_number: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  contact_type: string;
  status: string;
  source: string | null;
  app_context: string | null;
  notes: string | null;
  brand: string;
  created_by: string | null;
  added_by_role: string | null;
  converted_by: string | null;
  converted_by_name: string | null;
  converted_at: string | null;
  contacted_by: string | null;
  contacted_by_name: string | null;
  contacted_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function fetchContacts(filters?: { brand?: string; contact_type?: string }) {
  const supabase = createClient();
  let query = supabase
    .from('contacts')
    .select('*')
    .order('created_at', { ascending: false });

  if (filters?.brand) {
    query = query.eq('brand', filters.brand);
  }
  if (filters?.contact_type) {
    query = query.eq('contact_type', filters.contact_type);
  }

  const { data, error } = await query;
  if (error) { console.error('fetchContacts error:', error.message); return []; }
  return data as ContactRow[];
}

export async function upsertContact(contact: Partial<ContactRow> & { full_name: string; email: string }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const contactData: any = { ...contact };
  if (!contactData.created_by && user) {
    contactData.created_by = user.id;
  }
  if (!contactData.contact_number) {
    contactData.contact_number = `CT${Date.now()}`;
  }

  const { data, error } = await supabase
    .from('contacts')
    .upsert(contactData, { onConflict: 'contact_number' })
    .select()
    .single();
  if (error) { console.error('upsertContact error:', error.message); return null; }
  return data as ContactRow;
}

export async function deleteContact(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from('contacts').delete().eq('id', id);
  if (error) console.error('deleteContact error:', error.message);
  return !error;
}

export function subscribeToContacts(callback: (payload: unknown) => void) {
  const supabase = createClient();
  const channelName = `contacts_realtime_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'contacts' }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}