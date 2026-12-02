'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { fetchTickets, transferTicketToAdmin, subscribeToTickets, subscribeToSocialPosts, TicketRow, fetchSocialPosts, upsertSocialPost, deleteSocialPost, SocialPostRow, recordApproval, updateSocialPostFields, fetchTeamMembers, publishSocialPost, runScheduledPublishing, createTicketFromSocialConversation } from '@/lib/supabase/crmService';
import PostEditor, { PostEditorValue } from '@/components/social/PostEditor';
import ContentCalendar from '@/components/social/ContentCalendar';
import PostDetailPanel from '@/components/social/PostDetailPanel';
import ConnectionsPanel from '@/components/social/ConnectionsPanel';
import { PLATFORM_COLORS, STATUS_COLORS, SOCIAL_PLATFORMS, POST_STATUSES } from '@/lib/socialLimits';

const platformColors: Record<string, string> = PLATFORM_COLORS;

const statusColors: Record<string, string> = STATUS_COLORS;

const PLATFORMS = SOCIAL_PLATFORMS;
const STATUSES = POST_STATUSES;
const BRANDS = ['1Tech Academy', 'Qwikkie'] as const;

const EMPTY_EDITOR: PostEditorValue = {
  title: '', content: '', brand: '1Tech Academy', platforms: [], hashtags: [], link_url: '',
  image_urls: [], video_url: '', campaign: '', owner_id: '', owner_name: '', deadline: '', scheduled_date: '',
};

function toLocalInput(iso?: string | null): string {
  return iso ? iso.slice(0, 16) : '';
}

function toIso(local: string): string | undefined {
  return local ? new Date(local).toISOString() : undefined;
}

interface Toast { id: number; msg: string; type: 'success' | 'error' | 'info' }

interface ConversationMessage {
  id: string;
  sender: 'customer' | 'agent';
  text: string;
  time: string;
  senderName: string;
}

interface Conversation {
  id: string;
  platform: string;
  user: string;
  msg: string;
  time: string;
  unread: boolean;
  status: 'open' | 'escalated' | 'resolved';
  messages: ConversationMessage[];
}

const INITIAL_CONVERSATIONS: Conversation[] = [];

// Social conversation → ticket creation lives in crmService.createTicketFromSocialConversation

export default function SocialMediaPage() {
  const [posts, setPosts] = useState<SocialPostRow[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [escalatableTickets, setEscalatableTickets] = useState<TicketRow[]>([]);
  const [activeTab, setActiveTab] = useState<'posts' | 'escalate' | 'conversations' | 'connections'>('posts');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterPlatform, setFilterPlatform] = useState('All');
  // Post editor / detail state is declared below (editorOpen, detailId)
  const [deleteTarget, setDeleteTarget] = useState<SocialPostRow | null>(null);
  const [escalateTarget, setEscalateTarget] = useState<TicketRow | null>(null);
  const [escalateNote, setEscalateNote] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [contextApp, setContextApp] = useState<'All' | '1Tech Academy' | 'Qwikkie'>('All');
  const [saving, setSaving] = useState(false);

  // Content calendar state
  const [postView, setPostView] = useState<'calendar' | 'list'>('calendar');
  const [filterCampaign, setFilterCampaign] = useState('All');
  const [filterOwner, setFilterOwner] = useState('All');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorValue, setEditorValue] = useState<PostEditorValue>(EMPTY_EDITOR);
  const [editorTarget, setEditorTarget] = useState<SocialPostRow | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<Array<{ id: string; full_name: string; role: string }>>([]);

  // Conversations state
  const [conversations, setConversations] = useState<Conversation[]>(INITIAL_CONVERSATIONS);
  const [openConvId, setOpenConvId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [escalateConvTarget, setEscalateConvTarget] = useState<Conversation | null>(null);
  const [escalateConvNote, setEscalateConvNote] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const currentUser = crmStore.currentUser;
  const isMarketing = currentUser.role === 'Digital Marketing' || currentUser.role === 'CRM Admin' || currentUser.role === 'Head of Digital Media';
  const isHeadCS = currentUser.role === 'Head of Customer Support';
  const isSocialMediaManager = currentUser.role === 'Social Media Manager';
  const isViewOnly = currentUser.role === 'Customer Support';
  const isAgent = !isViewOnly && (currentUser.role === 'Customer Support' || isSocialMediaManager || isMarketing || isHeadCS || currentUser.role === 'CRM Admin');
  const canCreateContent = isMarketing || isSocialMediaManager;
  const canReview = currentUser.role === 'Head of Digital Media' || currentUser.role === 'CRM Admin';
  const canPublish = canCreateContent;
  const canManageConnections = currentUser.role === 'Head of Digital Media' || currentUser.role === 'CRM Admin';

  const openConversation = conversations.find(c => c.id === openConvId) || null;

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  // Load posts from Supabase
  const loadPosts = useCallback(async () => {
    setPostsLoading(true);
    const data = await fetchSocialPosts();
    setPosts(data);
    setPostsLoading(false);
  }, []);

  const loadTickets = useCallback(async () => {
    const data = await fetchTickets();
    setEscalatableTickets(data.filter(t => t.status !== 'Closed' && t.status !== 'Resolved'));
  }, []);

  useEffect(() => {
    loadPosts();
    loadTickets();
    const unsub = subscribeToTickets(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
      loadTickets();
    });
    // Also subscribe to social posts for real-time updates
    const unsubPosts = subscribeToSocialPosts(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
      loadPosts();
    });
    return () => { unsub(); unsubPosts(); };
  }, [loadPosts, loadTickets]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [openConvId, openConversation?.messages.length]);

  useEffect(() => {
    fetchTeamMembers().then(setMembers);
  }, []);

  // Publish any due scheduled posts while a team member has this page open
  useEffect(() => {
    if (!canPublish) return;
    let cancelled = false;
    async function tick() {
      const n = await runScheduledPublishing();
      if (n > 0 && !cancelled) { addToast(`${n} scheduled post${n > 1 ? 's' : ''} processed`, 'info'); loadPosts(); }
    }
    tick();
    const t = setInterval(tick, 60000);
    return () => { cancelled = true; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPublish]);

  function postToEditor(p: SocialPostRow, duplicate = false): PostEditorValue {
    return {
      title: duplicate ? `${p.title || ''} (copy)`.trim() : p.title || '',
      content: p.content,
      brand: p.brand || '1Tech Academy',
      platforms: p.platforms && p.platforms.length ? p.platforms : [p.platform],
      hashtags: p.hashtags || [],
      link_url: p.link_url || '',
      image_urls: p.image_urls || [],
      video_url: p.video_url || '',
      campaign: p.campaign || '',
      owner_id: p.owner_id || '',
      owner_name: p.owner_name || '',
      deadline: duplicate ? '' : toLocalInput(p.deadline),
      scheduled_date: duplicate ? '' : toLocalInput(p.scheduled_date),
    };
  }

  function openCreate() {
    setEditorTarget(null);
    setEditorValue({ ...EMPTY_EDITOR, owner_id: currentUser.id || '', owner_name: currentUser.name });
    setEditorOpen(true);
  }

  function openEdit(p: SocialPostRow) {
    setEditorTarget(p);
    setEditorValue(postToEditor(p));
    setDetailId(null);
    setEditorOpen(true);
  }

  async function handleDuplicate(p: SocialPostRow) {
    setEditorTarget(null);
    setEditorValue(postToEditor(p, true));
    setDetailId(null);
    setEditorOpen(true);
  }

  async function logDecision(post: SocialPostRow, decision: string, comment?: string) {
    await recordApproval({ postId: post.id, decision, comment, reviewerName: currentUser.name, reviewerRole: currentUser.role });
  }

  async function handleEditorSave(v: PostEditorValue, action: 'draft' | 'review' | 'schedule') {
    setSaving(true);
    try {
      const status = action === 'draft' ? (editorTarget?.status === 'Changes Requested' ? 'Changes Requested' : 'Draft') : action === 'review' ? 'In Review' : 'Scheduled';
      const payload: any = {
        post_number: editorTarget?.post_number || `SM${Date.now().toString().slice(-6)}`,
        platform: v.platforms[0] || editorTarget?.platform || 'Facebook',
        platforms: v.platforms,
        title: v.title,
        content: v.content.trim(),
        hashtags: v.hashtags,
        link_url: v.link_url || null,
        image_urls: v.image_urls,
        video_url: v.video_url || null,
        campaign: v.campaign || null,
        owner_id: v.owner_id || null,
        owner_name: v.owner_name || null,
        deadline: toIso(v.deadline) || null,
        scheduled_date: toIso(v.scheduled_date) || null,
        brand: v.brand,
        status,
        likes: editorTarget?.likes || 0,
        comments: editorTarget?.comments || 0,
        shares: editorTarget?.shares || 0,
        last_error: null,
        platform_results: {},
      };
      if (editorTarget) payload.id = editorTarget.id;
      const saved = await upsertSocialPost(payload);
      if (!saved) { addToast('Could not save the post. Check the fields and try again.', 'error'); return; }

      if (action === 'review') await logDecision(saved, 'Submitted for review');
      if (action === 'schedule') {
        if (!canReview && !(currentUser.role === 'CRM Admin')) {
          // Non-reviewers cannot self-approve: send to review instead
          await updateSocialPostFields(saved.id, { status: 'In Review' });
          await logDecision(saved, 'Submitted for review', 'Scheduling requested');
          addToast('Sent for review. A reviewer must approve before it can be scheduled.', 'info');
        } else {
          await logDecision(saved, 'Approved', 'Approved when scheduling');
          addToast('Post approved and scheduled');
        }
      } else {
        addToast(action === 'review' ? 'Submitted for review' : 'Draft saved');
      }
      crmStore.addActivity({
        type: 'campaign', message: `${v.platforms.join(', ')} post ${editorTarget ? 'updated' : 'created'} (${v.brand})`,
        actor: currentUser.name, time: 'just now', icon: 'ShareIcon', color: 'text-blue-500', bg: 'bg-blue-50',
        brand: v.brand as '1Tech Academy' | 'Qwikkie',
        department: currentUser.role === 'Social Media Manager' ? 'Social Media Manager' : 'Digital Marketing',
      });
      setEditorOpen(false);
      await loadPosts();
    } catch (e: any) {
      addToast(e?.message || 'An error occurred. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitForReview(p: SocialPostRow) {
    setBusy(true);
    const { error } = await updateSocialPostFields(p.id, { status: 'In Review', last_error: null });
    if (error) addToast(error, 'error'); else { await logDecision(p, 'Submitted for review'); addToast('Submitted for review'); }
    await loadPosts();
    setBusy(false);
  }

  async function handleDecision(p: SocialPostRow, decision: 'Approved' | 'Changes Requested', comment: string) {
    setBusy(true);
    const { error } = await updateSocialPostFields(p.id, { status: decision });
    if (error) addToast(error, 'error'); else { await logDecision(p, decision, comment); addToast(decision === 'Approved' ? 'Post approved' : 'Changes requested'); }
    await loadPosts();
    setBusy(false);
  }

  async function handleSchedule(p: SocialPostRow, when: string) {
    if (new Date(when).getTime() <= Date.now()) { addToast('Choose a time in the future, or use Publish now.', 'error'); return; }
    setBusy(true);
    const { error } = await updateSocialPostFields(p.id, { status: 'Scheduled', scheduled_date: new Date(when).toISOString() });
    if (error) addToast(error, 'error'); else addToast('Post scheduled');
    await loadPosts();
    setBusy(false);
  }

  async function handlePublish(p: SocialPostRow, retry: boolean) {
    setBusy(true);
    const res = await publishSocialPost(p.id, retry);
    if (!res.ok) addToast(res.error || 'Publishing failed', 'error');
    else if (res.status === 'Published') addToast('Published to all selected platforms');
    else addToast('Some platforms failed. See the publishing status for details.', 'error');
    await loadPosts();
    setBusy(false);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const ok = await deleteSocialPost(deleteTarget.id);
    if (ok) {
      addToast('Post deleted', 'info');
      setDetailId(null);
      await loadPosts();
    } else {
      addToast('Failed to delete post', 'error');
    }
    setDeleteTarget(null);
  }

  async function handleEscalateToAdmin() {
    if (isViewOnly) return;
    if (!escalateTarget) return;
    const ok = await transferTicketToAdmin(escalateTarget.id, currentUser.id || '', 'Social Media');
    if (ok) {
      addToast(`Ticket ${escalateTarget.ticket_number} escalated to Admin queue`);
      crmStore.addActivity({
        type: 'ticket',
        message: `Ticket #${escalateTarget.ticket_number} transferred to Admin Ticket Queue by ${currentUser.name} (Social Media)`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'ArrowUpCircleIcon',
        color: 'text-red-500',
        bg: 'bg-red-50',
        brand: '1Tech Academy',
        department: 'Social Media Manager',
      });
      loadTickets();
    } else {
      addToast('Escalation failed. Please try again.', 'error');
    }
    setEscalateTarget(null);
    setEscalateNote('');
  }

  function handleOpenConversation(conv: Conversation) {
    setOpenConvId(conv.id);
    setReplyText('');
    // Mark as read
    setConversations(prev => prev.map(c => c.id === conv.id ? { ...c, unread: false } : c));
    // Log activity
    crmStore.addActivity({
      type: 'ticket',
      message: `${currentUser.name} opened conversation with ${conv.user} on ${conv.platform}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'ChatBubbleLeftRightIcon',
      color: 'text-blue-500',
      bg: 'bg-blue-50',
      brand: '1Tech Academy',
      department: currentUser.role === 'Social Media Manager' ? 'Social Media Manager' : 'Support',
    });
  }

  function handleSendReply() {
    if (isViewOnly) return;
    if (!replyText.trim() || !openConvId) return;
    const newMsg: ConversationMessage = {
      id: `m-${Date.now()}`,
      sender: 'agent',
      text: replyText.trim(),
      time: 'just now',
      senderName: currentUser.name,
    };
    setConversations(prev => prev.map(c =>
      c.id === openConvId
        ? { ...c, messages: [...c.messages, newMsg], msg: replyText.trim(), time: 'just now' }
        : c
    ));
    // Log activity
    crmStore.addActivity({
      type: 'ticket',
      message: `${currentUser.name} replied to ${openConversation?.user} on ${openConversation?.platform}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'ChatBubbleLeftEllipsisIcon',
      color: 'text-green-500',
      bg: 'bg-green-50',
      brand: '1Tech Academy',
      department: currentUser.role === 'Social Media Manager' ? 'Social Media Manager' : 'Support',
    });
    addToast('Reply sent successfully');
    setReplyText('');
  }

  async function handleEscalateConversation() {
    if (isViewOnly) return;
    if (!escalateConvTarget) return;
    const target = escalateConvTarget;
    const lastCustomerMsg = [...target.messages].reverse().find(m => m.sender === 'customer')?.text || target.msg;
    const ticket = await createTicketFromSocialConversation({
      contactName: target.user,
      platform: target.platform,
      summary: lastCustomerMsg,
      note: escalateConvNote.trim() || undefined,
      brand: contextApp === 'Qwikkie' ? 'Qwikkie' : '1Tech Academy',
    });
    if (!ticket) {
      addToast('Transfer failed. Please try again.', 'error');
      return;
    }
    setConversations(prev => prev.map(c =>
      c.id === target.id ? { ...c, status: 'escalated' } : c
    ));
    // Log activity
    crmStore.addActivity({
      type: 'ticket',
      message: `Conversation with ${target.user} (${target.platform}) transferred to Head of Customer Care by ${currentUser.name} as ticket ${ticket.ticket_number}${escalateConvNote ? `: ${escalateConvNote}` : ''}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'ArrowUpCircleIcon',
      color: 'text-red-500',
      bg: 'bg-red-50',
      brand: '1Tech Academy',
      department: currentUser.role === 'Social Media Manager' ? 'Social Media Manager' : 'Support',
    });
    addToast(`Conversation transferred to Head of Customer Care's Admin Ticket Queue (${ticket.ticket_number})`);
    setEscalateConvTarget(null);
    setEscalateConvNote('');
    if (openConvId === target.id) setOpenConvId(null);
  }

  // Helper to get brand from post (now from brand column, fallback to content tag for legacy)
  function getPostBrand(post: SocialPostRow): string | null {
    if ((post as any).brand) return (post as any).brand;
    const match = post.content.match(/\[Brand: (1Tech Academy|Qwikkie)\]/);
    return match?.[1] || null;
  }

  function getDisplayContent(content: string): string {
    return content.replace(/\s*\[Brand: (1Tech Academy|Qwikkie)\]/, '').trim();
  }

  const filtered = posts.filter(p => {
    const matchStatus = filterStatus === 'All' || p.status === filterStatus;
    const postPlatforms = p.platforms && p.platforms.length ? p.platforms : [p.platform];
    const matchPlatform = filterPlatform === 'All' || postPlatforms.includes(filterPlatform);
    const brand = getPostBrand(p);
    const matchBrand = contextApp === 'All' || brand === contextApp;
    const matchCampaign = filterCampaign === 'All' || (p.campaign || '') === filterCampaign;
    const matchOwner = filterOwner === 'All' || (p.owner_name || 'Unassigned') === filterOwner;
    return matchStatus && matchPlatform && matchBrand && matchCampaign && matchOwner;
  });

  const campaignOptions = Array.from(new Set(posts.map(p => p.campaign).filter((c): c is string => !!c)));
  const ownerOptions = Array.from(new Set(posts.map(p => p.owner_name || 'Unassigned')));
  const detailPost = posts.find(p => p.id === detailId) || null;
  const reviewQueueCount = posts.filter(p => p.status === 'In Review').length;

  const unreadCount = conversations.filter(c => c.unread).length;

  return (
    <AppLayout currentPath="/social-media">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Social Media Management</h1>
              {liveIndicator && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              {isMarketing ? 'Scheduling, publishing & engagement · Marketing Team' : 'View escalated conversations · Customer Support'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Brand filter */}
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              {(['All', '1Tech Academy', 'Qwikkie'] as const).map(app => (
                <button key={app} onClick={() => setContextApp(app)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${contextApp === app ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>
                  {app}
                </button>
              ))}
            </div>
            {canCreateContent && (
              <button onClick={openCreate} className="btn-primary text-xs gap-1.5">
                <Icon name="PlusIcon" size={15} />
                New post
              </button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Posts', value: posts.length.toString(), icon: 'ShareIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Published', value: posts.filter(p => p.status === 'Published').length.toString(), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Scheduled', value: posts.filter(p => p.status === 'Scheduled').length.toString(), icon: 'ClockIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Awaiting Review', value: reviewQueueCount.toString(), icon: 'ArrowUpCircleIcon', color: 'bg-red-50 border-red-200 text-red-700' },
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

        {/* Tabs */}
        <div className="card border border-border">
          <div className="flex border-b border-border px-4 gap-4">
            {(['posts', 'conversations', 'escalate', 'connections'] as const).filter(tab => {
              // Head of Customer Support cannot access Escalate to Admin
              if (tab === 'escalate' && (isHeadCS || isViewOnly)) return false;
              if (tab === 'connections' && !canCreateContent) return false;
              return true;
            }).map(tab => (
              <button key={tab} onClick={() => { setActiveTab(tab); setOpenConvId(null); }}
                className={`py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === tab ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                {tab === 'posts' ? 'Posts' : tab === 'conversations' ? (
                  <>
                    Conversations
                    {unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-primary text-white text-xs font-bold leading-none">{unreadCount}</span>
                    )}
                  </>
                ) : tab === 'connections' ? 'Connections' : 'Escalate to Admin'}
              </button>
            ))}
          </div>

          {activeTab === 'posts' && (
            <div>
              <div className="p-3 border-b border-border flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
                  {(['calendar', 'list'] as const).map(v => (
                    <button key={v} onClick={() => setPostView(v)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${postView === v ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>
                      {v}
                    </button>
                  ))}
                </div>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} aria-label="Filter by status"
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="All">All Status</option>
                  {STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
                <select value={filterPlatform} onChange={e => setFilterPlatform(e.target.value)} aria-label="Filter by platform"
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="All">All Platforms</option>
                  {PLATFORMS.map(p => <option key={p}>{p}</option>)}
                </select>
                <select value={filterCampaign} onChange={e => setFilterCampaign(e.target.value)} aria-label="Filter by campaign"
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="All">All Campaigns</option>
                  {campaignOptions.map(c => <option key={c}>{c}</option>)}
                </select>
                <select value={filterOwner} onChange={e => setFilterOwner(e.target.value)} aria-label="Filter by owner"
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="All">All Owners</option>
                  {ownerOptions.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
              {postsLoading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading posts…</div>
              ) : postView === 'calendar' ? (
                <ContentCalendar posts={filtered} onOpen={p => setDetailId(p.id)} />
              ) : (
                <div className="divide-y divide-border">
                  {filtered.length === 0 && (
                    <div className="p-8 text-center text-sm text-muted-foreground">No posts found.</div>
                  )}
                  {filtered.map(post => {
                    const brand = getPostBrand(post);
                    const displayContent = getDisplayContent(post.content);
                    const postPlatforms = post.platforms && post.platforms.length ? post.platforms : [post.platform];
                    return (
                      <div key={post.id} className="p-4 hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => setDetailId(post.id)}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              {postPlatforms.map(pl => (
                                <span key={pl} className={`badge ${platformColors[pl] || 'bg-gray-100 text-gray-700'}`}>{pl}</span>
                              ))}
                              <span className={`badge ${statusColors[post.status] || 'bg-gray-100 text-gray-600'}`}>{post.status}</span>
                              {brand && (
                                <span className={`badge ${brand === '1Tech Academy' ? 'bg-yellow-100 text-yellow-700' : 'bg-purple-100 text-purple-700'}`}>{brand}</span>
                              )}
                              {post.campaign && <span className="badge bg-indigo-100 text-indigo-700">{post.campaign}</span>}
                              <span className="text-xs text-muted-foreground">{post.post_number}</span>
                            </div>
                            {post.title && <p className="text-sm font-semibold text-foreground">{post.title}</p>}
                            <p className="text-sm text-foreground line-clamp-2">{displayContent}</p>
                            <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground flex-wrap">
                              <span>Owner: {post.owner_name || 'Unassigned'}</span>
                              {post.deadline && <span>Deadline: {new Date(post.deadline).toISOString().slice(0, 16).replace('T', ' ')} UTC</span>}
                              {post.scheduled_date && <span>{post.status === 'Published' ? 'Scheduled' : 'Publishes'}: {new Date(post.scheduled_date).toISOString().slice(0, 16).replace('T', ' ')} UTC</span>}
                            </div>
                            {post.status === 'Failed' && post.last_error && (
                              <p className="mt-1.5 text-xs text-red-600 line-clamp-2">{post.last_error}</p>
                            )}
                            {post.status === 'Published' && (
                              <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                                <span>❤️ {post.likes}</span>
                                <span>💬 {post.comments}</span>
                                <span>🔁 {post.shares}</span>
                              </div>
                            )}
                          </div>
                          {canCreateContent && (
                            <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                              {post.status !== 'Published' && (
                                <button onClick={() => openEdit(post)} className="p-1.5 rounded hover:bg-muted transition-colors" title="Edit" aria-label="Edit post">
                                  <Icon name="PencilSquareIcon" size={14} className="text-muted-foreground" />
                                </button>
                              )}
                              <button onClick={() => handleDuplicate(post)} className="p-1.5 rounded hover:bg-muted transition-colors" title="Duplicate" aria-label="Duplicate post">
                                <Icon name="DocumentDuplicateIcon" size={14} className="text-muted-foreground" />
                              </button>
                              <button onClick={() => setDeleteTarget(post)} className="p-1.5 rounded hover:bg-red-50 transition-colors" title="Delete" aria-label="Delete post">
                                <Icon name="TrashIcon" size={14} className="text-muted-foreground hover:text-red-600" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'connections' && canCreateContent && (
            <ConnectionsPanel brands={BRANDS} canManage={canManageConnections} />
          )}

          {activeTab === 'conversations' && (
            <div className="flex h-[560px]">
              {/* Conversation list */}
              <div className={`${openConvId ? 'hidden md:flex' : 'flex'} flex-col w-full md:w-72 border-r border-border flex-shrink-0`}>
                <div className="p-3 border-b border-border">
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-blue-50 border border-blue-200">
                    <Icon name="ChatBubbleLeftRightIcon" size={16} className="text-blue-600 flex-shrink-0" />
                    <p className="text-xs text-blue-700 font-medium">{isViewOnly ? 'Unified Social Inbox — view only' : 'Unified Social Inbox — click a chat to respond'}</p>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-border">
                  {conversations.map(conv => (
                    <button
                      key={conv.id}
                      onClick={() => handleOpenConversation(conv)}
                      className={`w-full text-left flex items-start gap-3 p-3 hover:bg-muted/40 transition-colors ${openConvId === conv.id ? 'bg-primary/5 border-l-2 border-primary' : ''} ${conv.unread ? 'bg-primary/3' : ''}`}
                    >
                      <span className={`badge flex-shrink-0 mt-0.5 ${platformColors[conv.platform] || 'bg-gray-100 text-gray-700'}`}>{conv.platform}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground truncate">{conv.user}</span>
                          {conv.unread && <span className="w-2 h-2 rounded-full bg-primary flex-shrink-0" />}
                          {conv.status === 'escalated' && (
                            <span className="px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 text-xs font-semibold flex-shrink-0">Transferred</span>
                          )}
                          {conv.status === 'resolved' && (
                            <span className="px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-semibold flex-shrink-0">Resolved</span>
                          )}
                          <span className="ml-auto text-xs text-muted-foreground flex-shrink-0">{conv.time}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{conv.msg}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Chat panel */}
              {openConvId && openConversation ? (
                <div className="flex-1 flex flex-col min-w-0">
                  {/* Chat header */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border bg-muted/20">
                    <div className="flex items-center gap-2 min-w-0">
                      <button onClick={() => setOpenConvId(null)} className="md:hidden p-1 rounded hover:bg-muted transition-colors">
                        <Icon name="ArrowLeftIcon" size={16} />
                      </button>
                      <span className={`badge flex-shrink-0 ${platformColors[openConversation.platform] || 'bg-gray-100 text-gray-700'}`}>{openConversation.platform}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{openConversation.user}</p>
                        <p className="text-xs text-muted-foreground">{openConversation.messages.length} message{openConversation.messages.length !== 1 ? 's' : ''}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {openConversation.status === 'escalated' && (
                        <span className="px-2 py-1 rounded-full bg-red-100 text-red-700 text-xs font-semibold">Transferred to Head of Customer Care</span>
                      )}
                      {openConversation.status !== 'escalated' && isAgent && (
                        <button
                          onClick={() => setEscalateConvTarget(openConversation)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-medium hover:bg-amber-600 transition-colors"
                          title="Transfer to Head of Customer Care"
                        >
                          <Icon name="ArrowUpCircleIcon" size={13} />
                          Transfer to Head of Customer Care
                        </button>
                      )}
                      <button
                        onClick={() => setOpenConvId(null)}
                        className="hidden md:flex p-1.5 rounded hover:bg-muted transition-colors"
                      >
                        <Icon name="XMarkIcon" size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Messages */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {openConversation.messages.map(msg => (
                      <div key={msg.id} className={`flex ${msg.sender === 'agent' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${msg.sender === 'agent' ? 'bg-primary text-white rounded-br-sm' : 'bg-muted text-foreground rounded-bl-sm'}`}>
                          <p className={`text-xs font-semibold mb-0.5 ${msg.sender === 'agent' ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>{msg.senderName}</p>
                          <p className="text-sm leading-relaxed">{msg.text}</p>
                          <p className={`text-xs mt-1 ${msg.sender === 'agent' ? 'text-primary-foreground/60' : 'text-muted-foreground'}`}>{msg.time}</p>
                        </div>
                      </div>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Reply box */}
                  {isViewOnly ? (
                    <div className="border-t border-border p-4 bg-muted/30">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Icon name="EyeIcon" size={16} />
                        <span>View-only access. Customer Support agents cannot reply to or transfer social media conversations.</span>
                      </div>
                    </div>
                  ) : openConversation.status !== 'escalated' ? (
                    <div className="border-t border-border p-3 bg-background">
                      <div className="flex gap-2 items-end">
                        <textarea
                          value={replyText}
                          onChange={e => setReplyText(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendReply(); } }}
                          placeholder={`Reply to ${openConversation.user}…`}
                          rows={2}
                          className="flex-1 px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                        />
                        <button
                          onClick={handleSendReply}
                          disabled={!replyText.trim()}
                          className="flex-shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Icon name="PaperAirplaneIcon" size={15} />
                          Send
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1.5">Press Enter to send · Shift+Enter for new line</p>
                    </div>
                  ) : (
                    <div className="border-t border-border p-4 bg-red-50/50">
                      <div className="flex items-center gap-2 text-sm text-red-700">
                        <Icon name="ArrowUpCircleIcon" size={16} className="text-red-500" />
                        <span>This conversation has been escalated to the Head of Customer Support and is pending review.</span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 hidden md:flex flex-col items-center justify-center text-center p-8">
                  <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
                    <Icon name="ChatBubbleLeftRightIcon" size={28} className="text-muted-foreground" />
                  </div>
                  <p className="text-sm font-semibold text-foreground mb-1">Select a conversation</p>
                  <p className="text-xs text-muted-foreground">Click on a chat from the list to open it and respond to the customer</p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'escalate' && (
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4 p-4 rounded-lg bg-red-50 border border-red-200">
                <Icon name="ArrowUpCircleIcon" size={20} className="text-red-600" />
                <div>
                  <p className="text-sm font-semibold text-red-800">Escalate to Admin</p>
                  <p className="text-xs text-red-600">Select a ticket you cannot handle and escalate it to the Admin queue</p>
                </div>
              </div>
              <div className="divide-y divide-border border border-border rounded-lg overflow-hidden">
                {escalatableTickets.length === 0 && (
                  <div className="p-6 text-center text-sm text-muted-foreground">No active tickets to escalate</div>
                )}
                {escalatableTickets.slice(0, 10).map(ticket => (
                  <div key={ticket.id} className="flex items-center justify-between gap-3 p-3 hover:bg-muted/30 transition-colors">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-xs font-mono text-primary font-semibold">#{ticket.ticket_number}</span>
                        <span className={`badge text-xs ${ticket.status === 'Escalated' ? 'bg-red-100 text-red-700' : ticket.status === 'Open' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>{ticket.status}</span>
                        {ticket.transferred_by && <span className="badge bg-orange-100 text-orange-700 text-xs">Already Escalated</span>}
                      </div>
                      <p className="text-sm text-foreground truncate">{ticket.subject}</p>
                      <p className="text-xs text-muted-foreground">{ticket.contact_name} · {ticket.channel}</p>
                    </div>
                    {!ticket.transferred_by && (
                      <button
                        onClick={() => setEscalateTarget(ticket)}
                        className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors"
                      >
                        <Icon name="ArrowUpCircleIcon" size={13} />
                        Escalate
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create/Edit Post Editor */}
      {editorOpen && (
        <PostEditor
          initial={editorValue}
          isEdit={!!editorTarget}
          saving={saving}
          members={members}
          brands={BRANDS}
          campaigns={campaignOptions}
          canSchedule={canPublish}
          onCancel={() => setEditorOpen(false)}
          onSave={handleEditorSave}
        />
      )}

      {/* Post detail, approval and publishing panel */}
      {detailPost && (
        <PostDetailPanel
          post={detailPost}
          canReview={canReview}
          canPublish={canPublish}
          canEdit={canCreateContent}
          busy={busy}
          onClose={() => setDetailId(null)}
          onEdit={() => openEdit(detailPost)}
          onDuplicate={() => handleDuplicate(detailPost)}
          onDelete={() => setDeleteTarget(detailPost)}
          onSubmitForReview={() => handleSubmitForReview(detailPost)}
          onDecision={(d, c) => handleDecision(detailPost, d, c)}
          onSchedule={w => handleSchedule(detailPost, w)}
          onPublishNow={() => handlePublish(detailPost, false)}
          onRetry={() => handlePublish(detailPost, true)}
        />
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h3 className="font-bold text-foreground mb-2">Delete Post?</h3>
            <p className="text-sm text-muted-foreground mb-4">This will permanently delete the post. This action cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="btn-secondary text-xs">Cancel</button>
              <button onClick={handleDelete} className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Escalate to Admin Modal */}
      {escalateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">Escalate to Admin</h3>
              <button onClick={() => setEscalateTarget(null)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={16} />
              </button>
            </div>
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 mb-4">
              <p className="text-xs font-semibold text-red-800">Ticket: #{escalateTarget.ticket_number}</p>
              <p className="text-sm text-red-700 mt-0.5">{escalateTarget.subject}</p>
              <p className="text-xs text-red-600 mt-1">{escalateTarget.contact_name} · {escalateTarget.channel}</p>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Escalation Note (optional)</label>
              <textarea rows={3} value={escalateNote} onChange={e => setEscalateNote(e.target.value)}
                placeholder="Explain why you're escalating this to Admin..."
                className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEscalateTarget(null)} className="btn-secondary text-xs">Cancel</button>
              <button onClick={handleEscalateToAdmin} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors">
                <Icon name="ArrowUpCircleIcon" size={13} />
                Escalate to Admin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Conversation to Head of Customer Care Modal */}
      {escalateConvTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">Transfer to Head of Customer Care</h3>
              <button onClick={() => setEscalateConvTarget(null)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={16} />
              </button>
            </div>
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 mb-4">
              <div className="flex items-center gap-2 mb-1">
                <span className={`badge ${platformColors[escalateConvTarget.platform] || 'bg-gray-100 text-gray-700'}`}>{escalateConvTarget.platform}</span>
                <span className="text-xs font-semibold text-amber-800">{escalateConvTarget.user}</span>
              </div>
              <p className="text-sm text-amber-700 mt-0.5 line-clamp-2">{escalateConvTarget.msg}</p>
              <p className="text-xs text-amber-600 mt-1">{escalateConvTarget.messages.length} message{escalateConvTarget.messages.length !== 1 ? 's' : ''} in conversation</p>
            </div>
            <p className="text-xs text-muted-foreground mb-3">This conversation will be transferred to the Head of Customer Care's Admin Ticket Queue (Transferred Inquiries) for review and agent assignment.</p>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Transfer Reason (optional)</label>
              <textarea rows={3} value={escalateConvNote} onChange={e => setEscalateConvNote(e.target.value)}
                placeholder="Describe why this conversation needs Head of Customer Care review..."
                className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEscalateConvTarget(null)} className="btn-secondary text-xs">Cancel</button>
              <button onClick={handleEscalateConversation} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 text-white text-xs font-medium hover:bg-amber-600 transition-colors">
                <Icon name="ArrowUpCircleIcon" size={13} />
                Transfer to Head of Customer Care
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
